import { createHash, randomBytes, randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import { GET, POST } from "@/app/api/internal/email/route";
import { database, transaction } from "@/server/database/connection";
import { queueMail } from "@/server/email/outbox";
import { isolatedTestDatabase } from "../support/test-database";

const fixture = vi.hoisted(() => ({ origin: "https://staging.ghumioo.com", sender: "accounts@ghumioo.com",
  recipient: "dispatch@example.test", replyTo: "replies@example.test", bearer: "8".repeat(64), start: Date.now() - 1000,
  transport: vi.fn() }));
const prefix = () => fixture.origin === "https://ghumioo.com" ? "production-email-canary:v1:" : "staging-email-canary:v1:";
const source = randomUUID();
const token = randomBytes(32).toString("base64url");

vi.mock("@/server/database/environment", () => ({
  foundationConfig: () => ({
    staging: true, vercel: true, database: isolatedTestDatabase(process.env.TEST_DATABASE_URL),
    origin: new URL(fixture.origin), AUTH_FROM_EMAIL: "baseline@example.test",
    AUTH_MAIL_KEY: "e".repeat(64), BETTER_AUTH_SECRET: "a".repeat(64),
    emailCanary: {
      smtp: new URL("smtps://resend:local-fixture@smtp.resend.com:465"),
      dispatchHash: createHash("sha256").update(fixture.bearer).digest("hex"),
      policy: { recipients: new Set([fixture.recipient]), sender: fixture.sender, replyTo: fixture.replyTo,
        start: fixture.start, end: fixture.start + 60_000, total: 1, emailChange: false, postChange: false,
        origin: fixture.origin, prefix: prefix(), invocationLimit: 2 },
    },
  }),
}));
vi.mock("@/server/email/transport", () => ({ smtpTransport: () => ({ sendMail: fixture.transport, close: vi.fn() }) }));

function dispatch(secret = fixture.bearer, nonce: string = randomUUID(), origin = fixture.origin) {
  return POST(new Request(`${fixture.origin}/api/internal/email`, { method: "POST", headers: {
    host: new URL(fixture.origin).host, origin, authorization: `Bearer ${secret}`, "x-ghumioo-invocation": nonce,
  } }));
}

beforeAll(() => {
  vi.stubEnv("VERCEL_REGION", "sin1");
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("CRON_SECRET", undefined);
});
afterEach(async () => {
  await database().query("DELETE FROM transactional_email WHERE source_id = $1", [source]);
  await database().query("DELETE FROM auth_challenge WHERE id = $1", [source]);
  await database().query(`DELETE FROM "rateLimit" WHERE key LIKE $1`, [`${prefix()}%`]);
  fixture.transport.mockClear();
});
afterAll(async () => {
  await database().end();
  vi.unstubAllEnvs();
});

test.each([
  ["staging", "https://staging.ghumioo.com", "https://ghumioo.com"],
  ["production", "https://ghumioo.com", "https://staging.ghumioo.com"],
])("requires the independent %s request and dispatches one encrypted, current outbox message", async (stage, origin, alternateOrigin) => {
  fixture.origin = origin;
  vi.stubEnv("VERCEL_TARGET_ENV", stage);
  const legacySecret = "c".repeat(64);
  vi.stubEnv("CRON_SECRET", stage === "production" ? legacySecret : undefined);
  expect((await GET(new Request(`${fixture.origin}/api/internal/email`, {
    headers: { authorization: `Bearer ${legacySecret}`, host: new URL(origin).host },
  }))).status).toBe(404);
  expect((await dispatch("9".repeat(64))).status).toBe(404);
  expect((await dispatch(fixture.bearer, randomUUID(), alternateOrigin)).status).toBe(404);
  expect((await dispatch()).status).toBe(409);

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
  expect(fixture.transport.mock.calls[0]?.[0]).toMatchObject({ from: { address: fixture.sender },
    to: fixture.recipient, replyTo: fixture.replyTo, headers: { "Resend-Idempotency-Key": expect.any(String) } });
  const { rows } = await database().query(`SELECT state, payload IS NULL AS payload_removed FROM transactional_email
    WHERE source_id = $1 ORDER BY state`, [source]);
  expect(rows).toEqual([{ state: "accepted", payload_removed: true }, { state: "queued", payload_removed: false }]);
});
