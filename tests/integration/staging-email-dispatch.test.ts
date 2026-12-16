import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import { POST as authPost } from "@/app/api/auth/[...all]/route";
import { GET, POST } from "@/app/api/internal/email/route";
import { accountAvailability } from "@/server/auth/availability";
import { completeRegistration, startRegistration, updatePendingRegistrationPhone } from "@/server/auth/lifecycle";
import { database, transaction } from "@/server/database/connection";
import { queueMail } from "@/server/email/outbox";
import { isolatedTestDatabase } from "../support/test-database";

const fixture = vi.hoisted(() => ({
  origin: "https://staging.ghumioo.com",
  sender: "accounts@notify.ghumioo.com",
  recipient: "dispatch@example.test",
  replyTo: "replies@example.test",
  bearer: "8".repeat(64),
  start: Date.now() - 1000,
  total: 1,
  invocationLimit: 10,
  registrationEnabled: false,
  allowVerify: false,
  lifetimeTotal: 50,
  canaryActive: true,
  transport: vi.fn(),
}));
const prefix = () => fixture.origin === "https://ghumioo.com" ? "production-email-canary:v1:" : "staging-email-canary:v1:";
const sources: string[] = [];
const users: string[] = [];
let owner: Pool;

vi.mock("@/server/database/environment", () => ({
  foundationConfig: () => ({
    staging: fixture.origin === "https://staging.ghumioo.com",
    vercel: true,
    local: false,
    demo: false,
    emailCanaryRequired: true,
    registrationEnabled: fixture.registrationEnabled,
    database: isolatedTestDatabase(process.env.TEST_DATABASE_URL),
    origin: new URL(fixture.origin),
    AUTH_FROM_EMAIL: "accounts@notify.ghumioo.com",
    AUTH_MAIL_KEY: "e".repeat(64),
    BETTER_AUTH_SECRET: "a".repeat(64),
    AUTH_VERIFICATION_MINUTES: 60,
    AUTH_TRUSTED_IP_HEADER: "x-vercel-forwarded-for",
    emailCanary: fixture.canaryActive ? {
      smtp: new URL("smtps://resend:local-fixture@smtp.resend.com:465"),
      dispatchHash: createHash("sha256").update(fixture.bearer).digest("hex"),
      policy: {
        recipients: new Set([fixture.recipient]),
        sender: fixture.sender,
        replyTo: fixture.replyTo,
        start: fixture.start,
        end: fixture.start + 60_000,
        total: fixture.total,
        lifetimeTotal: fixture.lifetimeTotal,
        allowVerify: fixture.allowVerify,
        emailChange: false,
        postChange: false,
        origin: fixture.origin,
        prefix: prefix(),
        invocationLimit: fixture.invocationLimit,
      },
    } : null,
  }),
}));
vi.mock("@/server/email/transport", () => ({ smtpTransport: () => ({ sendMail: fixture.transport, close: vi.fn() }) }));

function dispatch(secret = fixture.bearer, nonce: string = randomUUID(), origin = fixture.origin) {
  return POST(new Request(`${fixture.origin}/api/internal/email`, { method: "POST", headers: {
    host: new URL(fixture.origin).host, origin, authorization: `Bearer ${secret}`, "x-ghumioo-invocation": nonce,
  } }));
}

beforeAll(() => {
  const runtime = isolatedTestDatabase(process.env.TEST_DATABASE_URL);
  const maintenance = isolatedTestDatabase(process.env.TEST_MIGRATION_DATABASE_URL);
  owner = new Pool({ connectionString: maintenance.href });
  vi.stubEnv("VERCEL_REGION", "sin1");
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("CRON_SECRET", undefined);
  vi.stubEnv("DATABASE_URL", runtime.href);
});
afterEach(async () => {
  await database().query("DELETE FROM transactional_email WHERE source_id = ANY($1::uuid[]) OR kind = 'password_changed'", [sources]);
  await database().query("DELETE FROM auth_challenge WHERE id = ANY($1::uuid[])", [sources.splice(0)]);
  await database().query(`DELETE FROM "rateLimit" WHERE key LIKE $1`, [`${prefix()}%`]);
  await owner.query(`DELETE FROM "user" WHERE id = ANY($1::text[])`, [users.splice(0)]);
  fixture.transport.mockClear();
});
afterAll(async () => {
  await database().end();
  await owner.end();
  vi.unstubAllEnvs();
});

test("non-sending protected staging keeps account availability ready with registration, reset mail and internal dispatch closed", async () => {
  fixture.origin = "https://staging.ghumioo.com";
  fixture.registrationEnabled = false;
  fixture.canaryActive = false;
  vi.stubEnv("VERCEL_TARGET_ENV", "staging");
  try {
    expect(await accountAvailability("staging.ghumioo.com")).toEqual({ enabled: true, registrationEnabled: false });
    const signup = await authPost(new Request(`${fixture.origin}/api/auth/sign-up/email`, {
      method: "POST",
      headers: {
        host: "staging.ghumioo.com",
        origin: fixture.origin,
        "content-type": "application/json",
        "x-vercel-forwarded-for": "203.0.113.11",
      },
      body: "{}",
    }), { params: Promise.resolve({ all: ["sign-up", "email"] }) });
    expect(signup.status).toBe(403);
    expect(await signup.json()).toEqual({ code: "REGISTRATION_CLOSED" });
    const resetReq = await authPost(new Request(`${fixture.origin}/api/auth/request-password-reset`, {
      method: "POST",
      headers: {
        host: "staging.ghumioo.com",
        origin: fixture.origin,
        "content-type": "application/json",
        "x-vercel-forwarded-for": "203.0.113.11",
      },
      body: JSON.stringify({ email: fixture.recipient }),
    }), { params: Promise.resolve({ all: ["request-password-reset"] }) });
    expect(resetReq.status).toBe(200);
    const queued = await database().query<{ count: string }>(
      `SELECT count(*) AS count FROM transactional_email WHERE application_origin = $1`,
      [fixture.origin],
    );
    expect(Number(queued.rows[0]?.count)).toBe(0);
    expect((await dispatch()).status).toBe(404);
    expect((await GET(new Request(`${fixture.origin}/api/internal/email`, {
      headers: { host: "staging.ghumioo.com" },
    }))).status).toBe(404);
    expect(fixture.transport).not.toHaveBeenCalled();
  } finally {
    fixture.canaryActive = true;
    await database().query(`DELETE FROM "rateLimit" WHERE key LIKE 'auth-v1:%'`);
  }
});

test("recovery-only staging canary keeps registration closed, preserves historical notices, and enforces one concurrent attempt", async () => {
  fixture.origin = "https://staging.ghumioo.com";
  fixture.canaryActive = true;
  fixture.registrationEnabled = false;
  fixture.allowVerify = false;
  fixture.total = 1;
  fixture.lifetimeTotal = 50;
  fixture.invocationLimit = 10;
  vi.stubEnv("VERCEL_TARGET_ENV", "staging");
  const legacySecret = "c".repeat(64);
  vi.stubEnv("CRON_SECRET", legacySecret);

  expect((await GET(new Request(`${fixture.origin}/api/internal/email`, {
    headers: { authorization: `Bearer ${legacySecret}`, host: "staging.ghumioo.com" },
  }))).status).toBe(404);
  expect((await dispatch("9".repeat(64))).status).toBe(404);
  expect((await dispatch(fixture.bearer, randomUUID(), "https://ghumioo.com")).status).toBe(404);
  expect((await dispatch()).status).toBe(409);

  const userId = randomUUID();
  const resetSource = randomUUID();
  const verifySource = randomUUID();
  const historicalSource = randomUUID();
  const resetToken = randomBytes(32).toString("base64url");
  const verifyToken = randomBytes(32).toString("base64url");
  users.push(userId);
  sources.push(resetSource, verifySource, historicalSource);

  await transaction(async client => {
    await client.query(`INSERT INTO "rateLimit" (id, key, count, "lastRequest") VALUES ($1,$1,7,$2)`, [`${prefix()}total`, fixture.start - 5000]);
    await client.query(`INSERT INTO "rateLimit" (id, key, count, "lastRequest") VALUES ($1,$1,1,$2)`, [`${prefix()}enabled`, fixture.start]);
    await client.query(`INSERT INTO "user" (id, email, name, "emailVerified") VALUES ($1,$2,'Staging Synthetic',true)`, [userId, fixture.recipient]);
    const expires = new Date(Date.now() + 60_000);
    await client.query(
      `INSERT INTO auth_challenge (id, purpose, subject, destination, token_digest, context, expires_at)
       VALUES ($1,'reset',$2,$3,$4,'{}',$5), ($6,'register',$3,$3,$7,'{"phoneE164":"+9779800000042","phoneCountry":"NP"}',$5)`,
      [
        resetSource, userId, fixture.recipient, createHash("sha256").update(resetToken).digest(), expires,
        verifySource, createHash("sha256").update(verifyToken).digest(),
      ],
    );
    // Queue a verify message, a historical password_changed notice, and two reset messages.
    await queueMail(client, "verify", { to: fixture.recipient, link: `${fixture.origin}/verify-email/confirm#${verifyToken}` }, expires, verifySource);
    await queueMail(client, "password_changed", { to: fixture.recipient, link: `${fixture.origin}/account/security` }, expires, historicalSource);
    const resetMail = { to: fixture.recipient, link: `${fixture.origin}/reset-password#${resetToken}` };
    await queueMail(client, "reset", resetMail, expires, resetSource);
    await queueMail(client, "reset", resetMail, expires, resetSource);
  });

  // Registration must remain closed across UI availability, all 4 HTTP routes, and direct lifecycle functions.
  expect(await accountAvailability("staging.ghumioo.com")).toEqual({ enabled: true, registrationEnabled: false });
  for (const path of ["sign-up/email", "send-verification-email", "update-pending-phone", "complete-registration"]) {
    const response = await authPost(new Request(`${fixture.origin}/api/auth/${path}`, {
      method: "POST",
      headers: {
        host: "staging.ghumioo.com",
        origin: fixture.origin,
        "content-type": "application/json",
        "x-vercel-forwarded-for": "203.0.113.10",
      },
      body: "{}",
    }), { params: Promise.resolve({ all: path.split("/") }) });
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ code: "REGISTRATION_CLOSED" });
  }
  await expect(startRegistration(fixture.recipient, "Synthetic", undefined, "/account", undefined))
    .rejects.toThrow("Protected registration is closed");
  await expect(updatePendingRegistrationPhone(
    { email: fixture.recipient, id: verifySource, next: "/account", issued: Date.now() },
    { e164: "+9779800000042", country: "NP", callingCode: "+977", nationalNumber: "9800000042", type: "MOBILE" },
  )).rejects.toThrow("Protected registration is closed");
  await expect(completeRegistration(verifyToken, "Synthetic", "ValidPassw0rd!2026"))
    .rejects.toThrow("Protected registration is closed");

  // Concurrent dispatches must send at most one reset email and never claim verify or historical password_changed rows.
  fixture.transport.mockResolvedValue({ accepted: [fixture.recipient] });
  const firstNonce = randomUUID();
  const secondNonce = randomUUID();
  const [first, second] = await Promise.all([
    dispatch(fixture.bearer, firstNonce),
    dispatch(fixture.bearer, secondNonce),
  ]);
  const bodies = await Promise.all([first.text(), second.text()]);
  expect(first.headers.get("cache-control")).toBe("private, no-store");
  for (const body of bodies) {
    expect(body).not.toContain(fixture.recipient);
    expect(body).not.toContain(resetToken);
    expect(body).not.toContain(verifyToken);
  }
  const outcomes = bodies.filter(Boolean).map(body => JSON.parse(body)?.canary?.outcome);
  expect(outcomes.filter(outcome => outcome === "accepted")).toHaveLength(1);
  expect(fixture.transport).toHaveBeenCalledTimes(1);
  expect(fixture.transport.mock.calls[0]?.[0]).toMatchObject({
    from: { address: fixture.sender },
    to: fixture.recipient,
    replyTo: fixture.replyTo,
    headers: { "Resend-Idempotency-Key": expect.any(String) },
  });

  // Duplicate nonce and fresh invocation after 1-attempt window budget exhaustion are denied with 409.
  expect((await dispatch(fixture.bearer, firstNonce)).status).toBe(409);
  expect((await dispatch(fixture.bearer, randomUUID())).status).toBe(409);
  expect(fixture.transport).toHaveBeenCalledTimes(1);

  const lifetime = await database().query<{ count: number }>(`SELECT count FROM "rateLimit" WHERE id = $1`, [`${prefix()}total`]);
  const windowCount = await database().query<{ count: number }>(`SELECT count FROM "rateLimit" WHERE id = $1`, [`${prefix()}window:${fixture.start}`]);
  expect(lifetime.rows[0]?.count).toBe(8);
  expect(windowCount.rows[0]?.count).toBe(1);

  // Queued verify and historical password_changed notices remain completely untouched.
  const untouched = await database().query<{ kind: string; state: string; attempts: number }>(
    `SELECT kind, state, attempts FROM transactional_email WHERE source_id = ANY($1::uuid[]) ORDER BY kind`,
    [[verifySource, historicalSource]],
  );
  expect(untouched.rows).toEqual([
    { kind: "password_changed", state: "queued", attempts: 0 },
    { kind: "verify", state: "queued", attempts: 0 },
  ]);
});

test("recovery-only staging canary executes full allowlisted password-reset route flow and ignores non-allowlisted users", async () => {
  fixture.origin = "https://staging.ghumioo.com";
  fixture.canaryActive = true;
  fixture.registrationEnabled = false;
  fixture.allowVerify = false;
  fixture.total = 1;
  fixture.lifetimeTotal = 50;
  fixture.invocationLimit = 10;
  vi.stubEnv("VERCEL_TARGET_ENV", "staging");

  const allowedUserId = randomUUID();
  const otherUserId = randomUUID();
  const allowedEmail = `reset-${randomUUID().slice(0, 8)}@example.test`;
  const otherEmail = `outside-${randomUUID().slice(0, 8)}@example.test`;
  const previousRecipient = fixture.recipient;
  fixture.recipient = allowedEmail;
  users.push(otherUserId);

  await transaction(async client => {
    await client.query(`INSERT INTO "rateLimit" (id, key, count, "lastRequest") VALUES ($1,$1,7,$2)`, [`${prefix()}total`, fixture.start - 5000]);
    await client.query(`INSERT INTO "rateLimit" (id, key, count, "lastRequest") VALUES ($1,$1,1,$2)`, [`${prefix()}enabled`, fixture.start]);
    await client.query(
      `INSERT INTO "user" (id, email, name, "emailVerified") VALUES ($1,$2,'Allowed Synthetic',true), ($3,$4,'Outside Synthetic',true)`,
      [allowedUserId, allowedEmail, otherUserId, otherEmail],
    );
  });

  try {
    // Non-allowlisted active verified user receives generic 200 but queues zero mail.
    const outsiderRes = await authPost(new Request(`${fixture.origin}/api/auth/request-password-reset`, {
      method: "POST",
      headers: {
        host: "staging.ghumioo.com",
        origin: fixture.origin,
        "content-type": "application/json",
        "x-vercel-forwarded-for": "203.0.113.21",
      },
      body: JSON.stringify({ email: otherEmail }),
    }), { params: Promise.resolve({ all: ["request-password-reset"] }) });
    expect(outsiderRes.status).toBe(200);
    const outsiderRows = await database().query(`SELECT id FROM auth_challenge WHERE subject = $1`, [otherUserId]);
    expect(outsiderRows.rowCount).toBe(0);

    // Allowlisted active verified user queues one reset challenge and mail.
    const allowedRes = await authPost(new Request(`${fixture.origin}/api/auth/request-password-reset`, {
      method: "POST",
      headers: {
        host: "staging.ghumioo.com",
        origin: fixture.origin,
        "content-type": "application/json",
        "x-vercel-forwarded-for": "203.0.113.22",
      },
      body: JSON.stringify({ email: allowedEmail }),
    }), { params: Promise.resolve({ all: ["request-password-reset"] }) });
    expect(allowedRes.status).toBe(200);

    const { rows: [challenge] } = await database().query<{ id: string }>(
      `SELECT id FROM auth_challenge WHERE purpose = 'reset' AND subject = $1`, [allowedUserId],
    );
    expect(challenge?.id).toBeTruthy();
    sources.push(challenge!.id);

    let capturedLink = "";
    fixture.transport.mockImplementationOnce(async (mail: { text: string }) => {
      const match = mail.text.match(/https:\/\/staging\.ghumioo\.com\/reset-password#([A-Za-z0-9_-]{43})/);
      capturedLink = match?.[1] ?? "";
      return { accepted: [allowedEmail] };
    });

    const dispatchRes = await dispatch(fixture.bearer, randomUUID());
    expect(dispatchRes.status).toBe(200);
    expect(await dispatchRes.json()).toMatchObject({ claimed: 1, canary: { kind: "reset", outcome: "accepted" } });
    expect(capturedLink).toMatch(/^[A-Za-z0-9_-]{43}$/);

    // Complete password reset through the HTTP route using the delivered canary token (mock HIBP offline).
    vi.stubGlobal("fetch", vi.fn(async (input: string | URL) => {
      if (String(input).startsWith("https://api.pwnedpasswords.com/range/")) {
        return new Response(`${"0".repeat(35)}:0\n`, { status: 200 });
      }
      throw new Error(`Unexpected outbound fetch: ${String(input)}`);
    }));
    const completeRes = await authPost(new Request(`${fixture.origin}/api/auth/reset-password`, {
      method: "POST",
      headers: {
        host: "staging.ghumioo.com",
        origin: fixture.origin,
        "content-type": "application/json",
        "x-vercel-forwarded-for": "203.0.113.22",
      },
      body: JSON.stringify({ token: capturedLink, newPassword: "StagingReset!2026Valid" }),
    }), { params: Promise.resolve({ all: ["reset-password"] }) });
    expect(completeRes.status).toBe(200);
    expect(await completeRes.json()).toEqual({ status: true, destination: "/login?reset=1&next=%2Faccount" });

    // The post-reset password_changed notice is queued but cannot be dispatched (window exhausted & kind excluded).
    expect((await dispatch(fixture.bearer, randomUUID())).status).toBe(409);
    expect(fixture.transport).toHaveBeenCalledTimes(1);
    const notices = await database().query<{ kind: string; state: string }>(
      `SELECT kind, state FROM transactional_email WHERE kind = 'password_changed'`,
    );
    expect(notices.rows).toEqual([{ kind: "password_changed", state: "queued" }]);
  } finally {
    fixture.recipient = previousRecipient;
    vi.unstubAllGlobals();
    await database().query(`DELETE FROM "rateLimit" WHERE key LIKE 'auth-v1:%'`);
    await owner.query(`DELETE FROM account WHERE "userId" = ANY($1::text[])`, [[allowedUserId, otherUserId]]);
  }
});

test("preserves production canary verification dispatch and single-message isolation", async () => {
  fixture.origin = "https://ghumioo.com";
  fixture.registrationEnabled = true;
  fixture.allowVerify = true;
  fixture.total = 1;
  fixture.lifetimeTotal = 12;
  fixture.invocationLimit = 2;
  vi.stubEnv("VERCEL_TARGET_ENV", "production");
  const legacySecret = "c".repeat(64);
  vi.stubEnv("CRON_SECRET", legacySecret);

  expect((await GET(new Request(`${fixture.origin}/api/internal/email`, {
    headers: { authorization: `Bearer ${legacySecret}`, host: "ghumioo.com" },
  }))).status).toBe(404);
  expect((await dispatch("9".repeat(64))).status).toBe(404);
  expect((await dispatch(fixture.bearer, randomUUID(), "https://staging.ghumioo.com")).status).toBe(404);
  expect((await dispatch()).status).toBe(409);

  const source = randomUUID();
  const token = randomBytes(32).toString("base64url");
  sources.push(source);
  await transaction(async client => {
    await client.query(`INSERT INTO "rateLimit" (id, key, count, "lastRequest") VALUES ($1,$1,1,$2)`, [`${prefix()}enabled`, fixture.start]);
    const expires = new Date(Date.now() + 60_000);
    await client.query(`INSERT INTO auth_challenge (id, purpose, subject, destination, token_digest, context, expires_at)
      VALUES ($1, 'register', $2, $2, $3, '{}', $4)`, [source, fixture.recipient, createHash("sha256").update(token).digest(), expires]);
    const mail = { to: fixture.recipient, link: `${fixture.origin}/verify-email/confirm#${token}` };
    await queueMail(client, "verify", mail, expires, source);
    await queueMail(client, "verify", mail, expires, source);
  });

  fixture.transport.mockResolvedValue({ accepted: [fixture.recipient] });
  const nonce = randomUUID();
  const response = await dispatch(fixture.bearer, nonce);
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  const body = await response.text();
  expect(JSON.parse(body)).toMatchObject({ claimed: 1, canary: { kind: "verify", outcome: "accepted" } });
  expect(body).not.toContain(fixture.recipient);
  expect(body).not.toContain(token);
  expect((await dispatch(fixture.bearer, nonce)).status).toBe(409);
  expect((await dispatch()).status).toBe(409);
  expect(fixture.transport).toHaveBeenCalledTimes(1);
  const { rows } = await database().query(`SELECT state, payload IS NULL AS payload_removed FROM transactional_email
    WHERE source_id = $1 ORDER BY state`, [source]);
  expect(rows).toEqual([{ state: "accepted", payload_removed: true }, { state: "queued", payload_removed: false }]);
});
