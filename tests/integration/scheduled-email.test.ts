import { randomUUID } from "node:crypto";
import { expect, test, afterAll, beforeAll, vi } from "vitest";
import { GET } from "@/app/api/internal/email/route";
import { POST } from "@/app/api/auth/[...all]/route";
import { database, transaction } from "@/server/database/connection";
import { queueMail } from "@/server/email/outbox";
import { isolatedTestDatabase } from "../support/test-database";

const origin = new URL("https://email-schedule.example.test");
const secret = "d".repeat(64);
const sendMail = vi.hoisted(() => vi.fn());
vi.mock("@/server/email/transport", () => ({
  smtpTransport: () => ({ sendMail, close: () => undefined }),
}));
vi.mock("@/server/database/environment", () => ({
  foundationConfig: () => ({
    vercel: true, registrationEnabled: false, AUTH_MAIL_KEY: "e".repeat(64),
    database: isolatedTestDatabase(process.env.TEST_DATABASE_URL),
    origin, smtp: new URL("smtps://smtp.resend.com:465"), AUTH_FROM_EMAIL: "accounts@mail.example.com",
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
