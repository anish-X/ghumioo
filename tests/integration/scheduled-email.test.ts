import { randomUUID } from "node:crypto";
import { expect, test, afterAll, beforeAll, vi } from "vitest";
import { GET } from "@/app/api/internal/email/route";
import { POST } from "@/app/api/auth/[...all]/route";
import { database, transaction } from "@/server/database/connection";
import { drainMail, queueMail } from "@/server/email/outbox";
import { isolatedTestDatabase } from "../support/test-database";

const origin = new URL("https://email-schedule.example.test");
const secret = "d".repeat(64);
const sendMail = vi.hoisted(() => vi.fn());
vi.mock("@/server/email/transport", () => ({
  smtpTransport: () => ({ sendMail, close: () => undefined }),
}));
vi.mock("next/headers", async (importOriginal) => ({
  ...await importOriginal<typeof import("next/headers")>(),
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock("@/server/database/environment", () => ({
  foundationConfig: () => ({
    vercel: true, registrationEnabled: process.env.AUTH_REGISTRATION_ENABLED === "true",
    BETTER_AUTH_SECRET: "a".repeat(64), AUTH_MAIL_KEY: "e".repeat(64),
    database: isolatedTestDatabase(process.env.TEST_DATABASE_URL),
    origin, smtp: new URL("smtps://smtp.resend.com:465"), AUTH_FROM_EMAIL: "accounts@mail.example.com",
    productionMail: process.env.GHUMIOO_PRODUCTION_EMAIL_ENABLED === "true"
      ? { recipients: new Set(["recipient@example.test"]), dailyLimit: 1, monthlyLimit: 2 }
      : null,
  }),
}));

function runJob(authorization?: string, host = origin.host) {
  return GET(new Request(new URL("/api/internal/email", origin), {
    headers: { host, ...(authorization && { authorization }) },
  }));
}

const source = randomUUID();
const terminalSource = randomUUID();

beforeAll(() => {
  isolatedTestDatabase(process.env.TEST_DATABASE_URL);
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("CRON_SECRET", secret);
});

afterAll(async () => {
  if (process.env.CRON_SECRET === secret) {
    await database().query("DELETE FROM transactional_email WHERE source_id IN ($1,$2)", [source, terminalSource]);
    await database().end();
  }
  vi.unstubAllEnvs();
});

test("requires a bearer secret and the canonical host and keeps all registration endpoints closed", async () => {
  expect((await runJob()).status).toBe(401);
  expect((await runJob(`Bearer ${"f".repeat(64)}`)).status).toBe(401);
  expect((await runJob(`Bearer ${secret}`, "alias.example.test")).status).toBe(404);
  expect(sendMail).not.toHaveBeenCalled();
  for (const path of ["sign-up/email", "send-verification-email", "complete-registration"]) {
    const response = await POST(new Request(new URL(`/api/auth/${path}`, origin), {
      method: "POST", headers: { host: origin.host, origin: origin.origin, "content-type": "application/json" }, body: "{}",
    }), { params: Promise.resolve({ all: path.split("/") }) });
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ code: "REGISTRATION_CLOSED" });
  }
});

test("pilot signup distinguishes an allowlist rejection from an invalid Nepal mobile number", async () => {
  vi.stubEnv("GHUMIOO_PRODUCTION_EMAIL_ENABLED", "true");
  vi.stubEnv("AUTH_REGISTRATION_ENABLED", "true");
  const pool = database();
  const mode = "production-email:v1:mode";
  const email = `missing-${randomUUID()}@example.test`;
  const signup = (phone: string) => POST(new Request(new URL("/api/auth/sign-up/email", origin), {
    method: "POST",
    headers: { host: origin.host, origin: origin.origin, "content-type": "application/json" },
    body: JSON.stringify({ email, name: "Pilot regression", phone, phoneCountry: "NP" }),
  }), { params: Promise.resolve({ all: ["sign-up", "email"] }) });

  try {
    await pool.query(`INSERT INTO "rateLimit" (id, key, count, "lastRequest") VALUES ($1, $1, 1, 0)`, [mode]);
    for (const phone of ["9820000042", "+977 9800000042"]) {
      const denied = await signup(phone);
      expect(denied.status).toBe(403);
      expect(await denied.json()).toEqual({
        code: "REGISTRATION_CLOSED",
        message: "Account registration is currently unavailable for this request.",
      });
    }
    const landline = await signup("014221234");
    expect(landline.status).toBe(400);
    expect(await landline.json()).toMatchObject({ code: "INVALID_PHONE" });
    expect(await pool.query("SELECT 1 FROM auth_challenge WHERE destination = $1", [email]))
      .toMatchObject({ rowCount: 0 });
    expect(sendMail).not.toHaveBeenCalled();
  } finally {
    await pool.query(`DELETE FROM "rateLimit" WHERE id = $1`, [mode]);
    vi.stubEnv("GHUMIOO_PRODUCTION_EMAIL_ENABLED", undefined);
    vi.stubEnv("AUTH_REGISTRATION_ENABLED", undefined);
  }
});

test("retries temporary failures with the same provider key, erases final payloads and bounds interrupted claims", async () => {
  await transaction(async (client) => {
    const mail = { to: "recipient@example.test", link: new URL("/verify-email/confirm", origin).href };
    const expires = new Date(Date.now() + 60_000);
    await queueMail(client, "verify", mail, expires, source);
    await queueMail(client, "verify", mail, expires, terminalSource);
    await client.query("UPDATE transactional_email SET attempts = 6 WHERE source_id = $1", [terminalSource]);
  });
  const lookup = async (id: string) => (await database().query(
    "SELECT state, attempts, payload FROM transactional_email WHERE source_id = $1", [id],
  )).rows[0];
  sendMail.mockRejectedValueOnce(Object.assign(new Error("Private provider detail"), { responseCode: 450 }));
  const bearer = `Bearer ${secret}`;
  const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
  const first = await runJob(bearer);
  const warnings = warning.mock.calls.slice();
  warning.mockRestore();
  expect(warnings).toEqual([["Transactional email dispatch failed.", {
    id: expect.any(String), kind: "verify", attempts: 1, terminal: false, smtpStatus: 450,
  }]]);
  expect(first.headers.get("cache-control")).toBe("private, no-store");
  expect(await first.json()).toMatchObject({ ok: true, claimed: 1 });
  expect(await lookup(source)).toMatchObject({ state: "queued", attempts: 1 });
  expect(await lookup(terminalSource)).toEqual({ state: "failed", attempts: 6, payload: null });
  expect(await (await runJob(bearer)).json()).toMatchObject({ ok: true, claimed: 0 });
  await database().query("UPDATE transactional_email SET available_at = now() WHERE source_id = $1", [source]);
  sendMail.mockResolvedValueOnce({ accepted: ["recipient@example.test"] });
  const concurrent = await Promise.all([runJob(bearer), runJob(bearer)]);
  const summaries = await Promise.all(concurrent.map(response => response.json()));
  expect(summaries.map(summary => summary.claimed).sort()).toEqual([0, 1]);
  expect(await lookup(source)).toEqual({ state: "accepted", attempts: 2, payload: null });
  expect(sendMail).toHaveBeenCalledTimes(2);
  const firstHeaders = sendMail.mock.calls[0]?.[0]?.headers;
  expect(firstHeaders).toEqual({ "Resend-Idempotency-Key": expect.any(String) });
  expect(sendMail.mock.calls[1]?.[0]?.headers).toEqual(firstHeaders);
});

test("production schedule starts closed and shares atomic pilot, daily and monthly budgets across workers", async () => {
  vi.stubEnv("VERCEL_TARGET_ENV", "production");
  expect((await runJob(`Bearer ${secret}`)).status).toBe(404);
  vi.stubEnv("GHUMIOO_PRODUCTION_EMAIL_ENABLED", "true");
  sendMail.mockReset();
  const first = randomUUID();
  const second = randomUUID();
  const unapproved = randomUUID();
  const ids = [first, second, unapproved];
  const pool = database();
  const mode = "production-email:v1:mode";
  const setMode = (count: number) => pool.query(`INSERT INTO "rateLimit" (id, key, count, "lastRequest")
    VALUES ($1, $1, $2, 0) ON CONFLICT (id) DO UPDATE SET count = EXCLUDED.count`, [mode, count]);
  const lookup = async (id: string) => (await pool.query(
    "SELECT state, attempts, payload FROM transactional_email WHERE source_id = $1", [id],
  )).rows[0];
  const ready = (id: string) => pool.query("UPDATE transactional_email SET available_at = now() WHERE source_id = $1", [id]);
  const bearer = `Bearer ${secret}`;
  const warnings = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    await setMode(0);
    expect((await runJob()).status).toBe(401);
    expect((await runJob(bearer, "foreign.example.test")).status).toBe(404);
    expect(await (await runJob(bearer)).json()).toMatchObject({ ok: true, claimed: 0, paused: true });

    await setMode(1);
    await transaction(async (client) => {
      for (const source of ids) {
        await queueMail(client, "verify", {
          to: source === unapproved ? "outside@example.test" : "recipient@example.test",
          link: new URL("/verify-email/confirm", origin).href,
        }, new Date(Date.now() + 60_000), source);
      }
    });
    await drainMail(unapproved);
    expect(await lookup(unapproved)).toMatchObject({ state: "cancelled", payload: null });
    expect(sendMail).not.toHaveBeenCalled();

    sendMail.mockRejectedValueOnce(Object.assign(new Error("private SMTP error"), { code: "ETIMEDOUT" }));
    await Promise.all([drainMail(first), drainMail(second)]);
    expect(sendMail).toHaveBeenCalledTimes(1);
    const retry = (await lookup(first)).attempts === 1 ? first : second;
    const held = retry === first ? second : first;
    expect(await lookup(held)).toMatchObject({ state: "queued", attempts: 0 });
    expect(warnings).toHaveBeenCalledWith("Production email dispatch skipped.", { kind: "verify", reason: "daily_limit" });

    await pool.query(`UPDATE "rateLimit" SET "lastRequest" = -1 WHERE id = 'production-email:v1:daily'`);
    await ready(retry);
    sendMail.mockResolvedValueOnce({ accepted: ["recipient@example.test"] });
    await drainMail(retry);
    expect(sendMail.mock.calls[1]?.[0]?.headers).toEqual(sendMail.mock.calls[0]?.[0]?.headers);
    expect(await lookup(retry)).toMatchObject({ state: "accepted", attempts: 2, payload: null });

    await ready(held);
    await drainMail(held);
    expect(sendMail).toHaveBeenCalledTimes(2);
    expect(warnings).toHaveBeenCalledWith("Production email dispatch skipped.", { kind: "verify", reason: "monthly_limit" });
    expect((await pool.query(`SELECT count FROM "rateLimit" WHERE id = 'production-email:v1:pilot'`)).rows[0]).toEqual({ count: 2 });

    await pool.query(`UPDATE "rateLimit" SET "lastRequest" = -1
      WHERE id IN ('production-email:v1:daily', 'production-email:v1:monthly')`);
    await pool.query(`UPDATE "rateLimit" SET count = 6 WHERE id = 'production-email:v1:pilot'`);
    await ready(held);
    await drainMail(held);
    expect(warnings).toHaveBeenCalledWith("Production email dispatch skipped.", { kind: "verify", reason: "pilot_limit" });
    expect(sendMail).toHaveBeenCalledTimes(2);

    await setMode(2);
    await ready(held);
    sendMail.mockResolvedValueOnce({ accepted: ["recipient@example.test"] });
    await drainMail(held);
    expect(await lookup(held)).toMatchObject({ state: "accepted", attempts: 1, payload: null });
  } finally {
    warnings.mockRestore();
    await pool.query("DELETE FROM transactional_email WHERE source_id = ANY($1::uuid[])", [ids]);
    await pool.query(`DELETE FROM "rateLimit" WHERE id LIKE 'production-email:v1:%'`);
    vi.stubEnv("VERCEL_TARGET_ENV", undefined);
    vi.stubEnv("GHUMIOO_PRODUCTION_EMAIL_ENABLED", undefined);
  }
});
