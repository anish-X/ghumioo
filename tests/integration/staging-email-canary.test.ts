import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import { database } from "@/server/database/connection";
import { deliverCanaryMail, reserveEmailCanaryInvocation, stagingEmailCanary, emailCanaryEnabled } from "@/server/email/staging-canary";
import { isolatedTestDatabase } from "../support/test-database";

const namespace = "staging-email-canary:v1:";
const start = Date.now() - 30_000;
const tag = randomUUID().slice(0, 8);
const inboxes = ["one", "two", "three"].map(label => `${label}-${tag}@example.test`);
const sender = "staging-accounts@ghumioo.com";
const smtp = new URL("smtps://resend:fixture-only@smtp.resend.com:465");
const env = {
  NODE_ENV: "test", VERCEL: "1", VERCEL_TARGET_ENV: "staging", GHUMIOO_DEPLOYMENT_STAGE: "staging",
  GHUMIOO_STAGING_AUTH_EMAIL_CANARY: "true", GHUMIOO_STAGING_AUTH_EMAIL_FROM: sender,
  GHUMIOO_STAGING_AUTH_EMAIL_DOMAIN: "ghumioo.com",
  GHUMIOO_STAGING_AUTH_EMAIL_RECIPIENTS: inboxes.join(","), GHUMIOO_STAGING_AUTH_EMAIL_START_MS: String(start),
  GHUMIOO_STAGING_AUTH_EMAIL_END_MS: String(start + 3_600_000),
  GHUMIOO_STAGING_AUTH_EMAIL_MAX_ATTEMPTS: "50",
} as const;
const canary = stagingEmailCanary(env, smtp, sender)!;
const sources: string[] = [];
const users: string[] = [];
let owner: Pool;

beforeAll(() => {
  const runtime = isolatedTestDatabase(process.env.TEST_DATABASE_URL);
  const maintenance = isolatedTestDatabase(process.env.TEST_MIGRATION_DATABASE_URL);
  if (runtime.host !== maintenance.host || runtime.pathname !== maintenance.pathname || runtime.username === maintenance.username) {
    throw new Error("Use separate runtime and maintenance roles on one disposable test database.");
  }
  owner = new Pool({ connectionString: maintenance.href });
  vi.stubEnv("DATABASE_URL", runtime.href);
  vi.stubEnv("BETTER_AUTH_URL", "http://127.0.0.1:3100");
  vi.stubEnv("BETTER_AUTH_SECRET", "local-staging-email-canary-fixture-only");
  vi.stubEnv("AUTH_FROM_EMAIL", "local@example.test");
  vi.stubEnv("SMTP_URL", "smtp://127.0.0.1:2525");
});

afterEach(async () => {
  await database().query(`DELETE FROM "rateLimit" WHERE id LIKE $1`, [`${namespace}%`]);
  await database().query("DELETE FROM auth_challenge WHERE id = ANY($1::uuid[])", [sources.splice(0)]);
  await owner?.query(`DELETE FROM "user" WHERE id = ANY($1::text[])`, [users.splice(0)]);
});

afterAll(async () => {
  await database().end();
  await owner?.end();
  vi.unstubAllEnvs();
});

async function fixture(to: string, subject = to, kind: "verify" | "reset" = "verify") {
  const source = randomUUID();
  const token = randomBytes(32).toString("base64url");
  if (kind === "reset") {
    await database().query(`INSERT INTO "user" (id, email, name, "emailVerified") VALUES ($1,$2,'Canary fixture',true)`, [subject, to]);
    users.push(subject);
  }
  sources.push(source);
  await database().query(`INSERT INTO auth_challenge (id, purpose, subject, destination, token_digest, context, expires_at)
    VALUES ($1, $2, $3, $4, decode($5, 'hex'), '{}', now() + interval '15 minutes')`,
  [source, kind === "verify" ? "register" : "reset", subject, to, createHash("sha256").update(token).digest("hex")]);
  return { id: randomUUID(), source, kind, to, queuedAt: start + 10_000,
    link: `https://staging.ghumioo.com/${kind === "verify" ? "verify-email/confirm" : "reset-password"}#${token}` };
}

async function enable(windowStart = start) {
  await database().query(
    `INSERT INTO "rateLimit" (id, key, count, "lastRequest") VALUES ($1, $1, 1, $2)
     ON CONFLICT (id) DO UPDATE SET count = 1, "lastRequest" = EXCLUDED."lastRequest"`,
    [`${namespace}enabled`, windowStart],
  );
}

test("suppresses missing consent scope, registration verify mail, unrelated destinations, sender substitution and historical messages", async () => {
  expect(stagingEmailCanary({ ...env, VERCEL_TARGET_ENV: "production" }, smtp, sender)).toBeNull();
  expect(stagingEmailCanary({ ...env, GHUMIOO_STAGING_AUTH_EMAIL_RECIPIENTS: "" }, smtp, sender)).toBeNull();
  expect(stagingEmailCanary({ ...env, GHUMIOO_STAGING_AUTH_EMAIL_MAX_ATTEMPTS: undefined }, smtp, sender)).toBeNull();
  expect(stagingEmailCanary({ ...env, GHUMIOO_STAGING_AUTH_EMAIL_END_MS: String(start + 3_600_001) }, smtp, sender)).toBeNull();
  expect(stagingEmailCanary(env, smtp, "other@ghumioo.com")).toBeNull();
  expect(stagingEmailCanary(env, new URL("smtps://resend:fixture-only@smtp.example.test"), sender)).toBeNull();
  const verifyMsg = await fixture(inboxes[0]!, inboxes[0]!, "verify");
  const msg = await fixture(inboxes[0]!, randomUUID(), "reset");
  const send = vi.fn();
  expect(await deliverCanaryMail(canary, verifyMsg, send)).toBe("suppressed");
  for (const altered of [{ to: "outside@example.test" }, { link: "https://ghumioo.com/reset-password" },
    { queuedAt: start - 1 }, { kind: "invitation" }, { kind: "password_changed" }]) {
    expect(await deliverCanaryMail(canary, { ...msg, ...altered }, send)).toBe("suppressed");
  }
  expect(await deliverCanaryMail(canary, msg, send)).toBe("paused");
  expect(send).not.toHaveBeenCalled();
});

test("atomic caps, idempotency, uncertainty and the pause preserve durable accounting under concurrent workers", async () => {
  const control = `${namespace}enabled`;
  await enable();
  expect(await emailCanaryEnabled(canary)).toBe(true);
  const fixtures = await Promise.all(inboxes.map(inbox => fixture(inbox, randomUUID(), "reset")));
  const send = vi.fn(async () => undefined);
  const uncertain = { ...fixtures[0]!, id: randomUUID() };
  expect(await deliverCanaryMail(canary, uncertain, async () => { throw new Error("fixture transport failure"); })).toBe("uncertain");
  expect(await deliverCanaryMail(canary, uncertain, send)).toBe("repeated");
  const results = await Promise.all(fixtures.flatMap(msg => Array.from({ length: 9 }, () =>
    deliverCanaryMail(canary, { ...msg, id: randomUUID() }, send))));
  expect(results.filter(outcome => outcome === "accepted")).toHaveLength(19);
  expect(results.filter(outcome => outcome === "budget")).toHaveLength(8);
  expect(send).toHaveBeenCalledTimes(19);
  const ledger = await database().query(`SELECT count FROM "rateLimit" WHERE id = $1`, [`${namespace}total`]);
  expect(ledger.rows[0]?.count).toBe(20);
  await database().query(`UPDATE "rateLimit" SET count = 0 WHERE id = $1`, [control]);
  expect(await emailCanaryEnabled(canary)).toBe(false);
  expect(await deliverCanaryMail(canary, fixtures[0]!, send)).toBe("paused");
  expect(send).toHaveBeenCalledTimes(19);
  const after = await database().query(`SELECT count FROM "rateLimit" WHERE id = $1`, [`${namespace}total`]);
  expect(after.rows[0]?.count).toBe(20);
});

test("per-account limits survive a destination change and the lifetime cap prevents competing sends", async () => {
  await enable();
  const send = vi.fn(async () => undefined);
  const subject = randomUUID();
  const source = await fixture(inboxes[0]!, subject, "reset");
  for (let i = 0; i < 8; i++) {
    expect(await deliverCanaryMail(canary, { ...source, id: randomUUID() }, send)).toBe("accepted");
  }
  await database().query(`UPDATE auth_challenge SET destination = $1 WHERE id = $2`, [inboxes[1], source.source]);
  await database().query(`UPDATE "user" SET email = $1 WHERE id = $2`, [inboxes[1], subject]);
  expect(await deliverCanaryMail(canary, { ...source, id: randomUUID(), to: inboxes[1]! }, send)).toBe("budget");
  await database().query(`UPDATE "rateLimit" SET count = 49 WHERE id = $1`, [`${namespace}total`]);
  const next = await fixture(inboxes[2]!, randomUUID(), "reset");
  const outcomes = await Promise.all([next, { ...next, id: randomUUID() }].map(msg => deliverCanaryMail(canary, msg, send)));
  expect(outcomes.sort()).toEqual(["accepted", "budget"]);
  expect(send).toHaveBeenCalledTimes(9);
});

test("duplicate invocations are fenced, pause and window boundaries block admission and a replaced link cannot dispatch", async () => {
  await enable();
  const nonce = randomUUID();
  expect((await Promise.all([reserveEmailCanaryInvocation(canary, nonce), reserveEmailCanaryInvocation(canary, nonce)])).sort())
    .toEqual([false, true]);
  expect(await reserveEmailCanaryInvocation({ ...canary, end: Date.now() - 1 }, randomUUID())).toBe(false);
  const futureStart = Date.now() + 60_000;
  const futureCanary = stagingEmailCanary({
    ...env,
    GHUMIOO_STAGING_AUTH_EMAIL_START_MS: String(futureStart),
    GHUMIOO_STAGING_AUTH_EMAIL_END_MS: String(futureStart + 3_600_000),
  }, smtp, sender)!;
  expect(await emailCanaryEnabled(futureCanary)).toBe(false);
  expect(await reserveEmailCanaryInvocation(futureCanary, randomUUID())).toBe(false);
  const first = await fixture(inboxes[0]!, randomUUID(), "reset");
  const second = await fixture(inboxes[1]!, randomUUID(), "reset");
  const send = vi.fn(async () => undefined);
  await enable(futureStart);
  expect(await emailCanaryEnabled(futureCanary)).toBe(false);
  expect(await reserveEmailCanaryInvocation(futureCanary, randomUUID())).toBe(false);
  expect(await deliverCanaryMail(futureCanary, { ...first, queuedAt: futureStart + 1_000 }, send)).toBe("paused");
  await enable(start);
  expect(await deliverCanaryMail(canary, { ...first, link: second.link }, send)).toBe("suppressed");
  let began!: () => void;
  let finish!: () => void;
  const admitted = new Promise<void>(resolve => { began = resolve; });
  const inFlight = deliverCanaryMail(canary, first, () => new Promise<void>(resolve => { finish = resolve; began(); }));
  await admitted;
  await database().query(`UPDATE "rateLimit" SET count = 0 WHERE id = $1`, [`${namespace}enabled`]);
  expect(await deliverCanaryMail(canary, second, send)).toBe("paused");
  expect(await reserveEmailCanaryInvocation(canary, randomUUID())).toBe(false);
  finish();
  expect(await inFlight).toBe("accepted");
  expect(send).not.toHaveBeenCalled();
});

test("enforces an independent per-window attempt cap while preserving the historical lifetime counter and 50-attempt ceiling", async () => {
  await database().query(
    `INSERT INTO "rateLimit" (id, key, count, "lastRequest") VALUES ($1, $1, 7, $2)`,
    [`${namespace}total`, start - 10_000],
  );
  await enable(start);
  const oneAttemptEnv = { ...env, GHUMIOO_STAGING_AUTH_EMAIL_MAX_ATTEMPTS: "1" };
  const windowed = stagingEmailCanary(oneAttemptEnv, smtp, sender)!;
  expect(await emailCanaryEnabled(windowed, inboxes[0])).toBe(true);

  const resetMsg = await fixture(inboxes[0]!, randomUUID(), "reset");
  const send = vi.fn(async () => undefined);
  const concurrent = await Promise.all(
    Array.from({ length: 5 }, () => deliverCanaryMail(windowed, { ...resetMsg, id: randomUUID() }, send)),
  );
  expect(concurrent.filter(outcome => outcome === "accepted")).toHaveLength(1);
  expect(concurrent.filter(outcome => outcome === "budget")).toHaveLength(4);
  expect(send).toHaveBeenCalledTimes(1);

  const lifetimeRow = await database().query<{ count: number }>(
    `SELECT count FROM "rateLimit" WHERE id = $1`, [`${namespace}total`],
  );
  const windowRow = await database().query<{ count: number }>(
    `SELECT count FROM "rateLimit" WHERE id = $1`, [`${namespace}window:${start}`],
  );
  expect(lifetimeRow.rows[0]?.count).toBe(8);
  expect(windowRow.rows[0]?.count).toBe(1);

  // Re-deriving policy from env (simulated process restart / redeploy) still enforces the durable window cap.
  const restarted = stagingEmailCanary(oneAttemptEnv, smtp, sender)!;
  expect(await emailCanaryEnabled(restarted, inboxes[0])).toBe(false);
  expect(await deliverCanaryMail(restarted, { ...resetMsg, id: randomUUID() }, send)).toBe("budget");
  expect(send).toHaveBeenCalledTimes(1);

  // Explicit rejection and ambiguous failure consume the window budget without releasing it.
  const nextStart = start + 1_000;
  await enable(nextStart);
  const rejectedWindow = stagingEmailCanary({
    ...oneAttemptEnv,
    GHUMIOO_STAGING_AUTH_EMAIL_START_MS: String(nextStart),
    GHUMIOO_STAGING_AUTH_EMAIL_END_MS: String(nextStart + 3_600_000),
  }, smtp, sender)!;
  expect(await deliverCanaryMail(rejectedWindow, { ...resetMsg, id: randomUUID(), queuedAt: nextStart + 1_000 }, async () => "rejected"))
    .toBe("rejected");
  expect(await deliverCanaryMail(rejectedWindow, { ...resetMsg, id: randomUUID(), queuedAt: nextStart + 1_000 }, send))
    .toBe("budget");

  const uncertainStart = start + 2_000;
  await enable(uncertainStart);
  const uncertainWindow = stagingEmailCanary({
    ...oneAttemptEnv,
    GHUMIOO_STAGING_AUTH_EMAIL_START_MS: String(uncertainStart),
    GHUMIOO_STAGING_AUTH_EMAIL_END_MS: String(uncertainStart + 3_600_000),
  }, smtp, sender)!;
  const quarantined = { ...resetMsg, id: randomUUID(), queuedAt: uncertainStart + 1_000 };
  expect(await deliverCanaryMail(uncertainWindow, quarantined, async () => { throw new Error("timeout"); })).toBe("uncertain");
  expect(await deliverCanaryMail(uncertainWindow, quarantined, send)).toBe("repeated");
  expect(await deliverCanaryMail(uncertainWindow, { ...quarantined, id: randomUUID() }, send)).toBe("budget");
  expect(send).toHaveBeenCalledTimes(1);

  // Lifetime ceiling of 50 remains effective across distinct activation windows.
  await database().query(`UPDATE "rateLimit" SET count = 49 WHERE id = $1`, [`${namespace}total`]);
  const ceilingStart = start + 3_000;
  await enable(ceilingStart);
  const ceilingWindow = stagingEmailCanary({
    ...env,
    GHUMIOO_STAGING_AUTH_EMAIL_START_MS: String(ceilingStart),
    GHUMIOO_STAGING_AUTH_EMAIL_END_MS: String(ceilingStart + 3_600_000),
    GHUMIOO_STAGING_AUTH_EMAIL_MAX_ATTEMPTS: "5",
  }, smtp, sender)!;
  expect(await deliverCanaryMail(ceilingWindow, { ...resetMsg, id: randomUUID(), queuedAt: ceilingStart + 1_000 }, send))
    .toBe("accepted");
  expect(await deliverCanaryMail(ceilingWindow, { ...resetMsg, id: randomUUID(), queuedAt: ceilingStart + 1_000 }, send))
    .toBe("budget");
  const afterCeilingStart = start + 4_000;
  await enable(afterCeilingStart);
  const afterCeilingWindow = stagingEmailCanary({
    ...oneAttemptEnv,
    GHUMIOO_STAGING_AUTH_EMAIL_START_MS: String(afterCeilingStart),
    GHUMIOO_STAGING_AUTH_EMAIL_END_MS: String(afterCeilingStart + 3_600_000),
  }, smtp, sender)!;
  expect(await emailCanaryEnabled(afterCeilingWindow, inboxes[0])).toBe(false);
  expect(await deliverCanaryMail(afterCeilingWindow, { ...resetMsg, id: randomUUID(), queuedAt: afterCeilingStart + 1_000 }, send))
    .toBe("budget");
  expect(send).toHaveBeenCalledTimes(2);
});

test("email change needs explicit prior-address authorization and acceptance of the warning first", async () => {
  await enable();
  const warningOwner = randomUUID();
  const source = randomUUID();
  const warningId = randomUUID();
  const token = randomBytes(32).toString("base64url");
  const [previous, next] = inboxes as [string, string, string];
  const enabled = { ...canary, emailChange: true, postChange: true };
  users.push(warningOwner);
  sources.push(source);
  await database().query(`INSERT INTO "user" (id, email, name, "emailVerified") VALUES ($1,$2,'Canary fixture',true)`, [warningOwner, previous]);
  await database().query(`INSERT INTO auth_challenge (id, purpose, subject, destination, token_digest, context, expires_at)
    VALUES ($1,'change_email',$2,$3,$4,'{}',now() + interval '15 minutes')`,
  [source, warningOwner, next, createHash("sha256").update(token).digest()]);
  const warning = { id: warningId, source, kind: "email_change_requested", to: previous,
    link: "https://staging.ghumioo.com/account/security", queuedAt: start + 1_000 };
  const nextAddress = { ...warning, id: randomUUID(), kind: "email_change", to: next,
    link: `https://staging.ghumioo.com/verify-email/change#${token}` };
  const send = vi.fn(async () => undefined);
  expect(await deliverCanaryMail(canary, warning, send)).toBe("suppressed");
  expect(await deliverCanaryMail(enabled, nextAddress, send)).toBe("waiting");
  expect(await deliverCanaryMail(enabled, warning, send)).toBe("accepted");
  await database().query(`INSERT INTO transactional_email (id, kind, source_id, state, expires_at, application_origin)
    VALUES ($1,'email_change_requested',$2,'accepted',now() + interval '15 minutes','https://staging.ghumioo.com')`, [warningId, source]);
  try {
    expect(await deliverCanaryMail(enabled, nextAddress, send)).toBe("accepted");
    expect(send).toHaveBeenCalledTimes(2);
    const confirmation = { ...warning, id: randomUUID(), kind: "email_changed",
      emailChange: { account: warningOwner, previous, current: next } };
    expect(await deliverCanaryMail(enabled, confirmation, send)).toBe("suppressed");
    await database().query(`INSERT INTO transactional_email (id, kind, source_id, state, expires_at, application_origin)
      VALUES ($1,'email_change',$2,'accepted',now() + interval '15 minutes','https://staging.ghumioo.com')`, [nextAddress.id, source]);
    await database().query("DELETE FROM auth_challenge WHERE id = $1", [source]);
    await database().query(`UPDATE "user" SET email = $1 WHERE id = $2`, [next, warningOwner]);
    expect(await deliverCanaryMail(enabled, confirmation, send)).toBe("accepted");
    expect(await deliverCanaryMail(enabled, { ...confirmation, id: randomUUID(), to: inboxes[2]! }, send)).toBe("suppressed");
    expect(send).toHaveBeenCalledTimes(3);
  } finally {
    await database().query(`DELETE FROM transactional_email WHERE source_id = $1`, [source]);
  }
});
