import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { database } from "@/server/database/connection";
import { deliverStagingCanaryMail, stagingEmailCanary, stagingEmailCanaryEnabled } from "@/server/email/staging-canary";
import { isolatedTestDatabase } from "../support/test-database";

const namespace = "staging-email-canary:v1:";
const start = Date.now() - 30_000;
const inboxes = ["one@example.test", "two@example.test", "three@example.test"];
const sender = "staging-accounts@ghumioo.com";
const smtp = new URL("smtps://resend:fixture-only@smtp.resend.com:465");
const env = {
  NODE_ENV: "test", VERCEL: "1", VERCEL_TARGET_ENV: "staging", GHUMIOO_DEPLOYMENT_STAGE: "staging",
  GHUMIOO_STAGING_AUTH_EMAIL_CANARY: "true", GHUMIOO_STAGING_AUTH_EMAIL_FROM: sender,
  GHUMIOO_STAGING_AUTH_EMAIL_RECIPIENTS: inboxes.join(","), GHUMIOO_STAGING_AUTH_EMAIL_START_MS: String(start),
  GHUMIOO_STAGING_AUTH_EMAIL_END_MS: String(start + 3_600_000),
} as const;
const canary = stagingEmailCanary(env, smtp, sender)!;
const sources: string[] = [];

beforeAll(() => {
  vi.stubEnv("DATABASE_URL", isolatedTestDatabase(process.env.TEST_DATABASE_URL).href);
  vi.stubEnv("BETTER_AUTH_URL", "http://127.0.0.1:3100");
  vi.stubEnv("BETTER_AUTH_SECRET", "local-staging-email-canary-fixture-only");
  vi.stubEnv("AUTH_FROM_EMAIL", "local@example.test");
  vi.stubEnv("SMTP_URL", "smtp://127.0.0.1:2525");
});

afterAll(async () => {
  await database().query(`DELETE FROM "rateLimit" WHERE id LIKE $1`, [`${namespace}%`]);
  await database().query("DELETE FROM auth_challenge WHERE id = ANY($1::uuid[])", [sources]);
  await database().end();
  vi.unstubAllEnvs();
});

async function fixture(to: string, subject = to, kind: "verify" | "reset" = "verify") {
  const source = randomUUID();
  sources.push(source);
  await database().query(`INSERT INTO auth_challenge (id, purpose, subject, destination, token_digest, context, expires_at)
    VALUES ($1, $2, $3, $4, decode($5, 'hex'), '{}', now() + interval '15 minutes')`,
  [source, kind === "verify" ? "register" : "reset", subject, to, randomUUID().replaceAll("-", "").repeat(2)]);
  return { id: randomUUID(), source, kind, to, queuedAt: start + 10_000,
    link: `https://staging.ghumioo.com/${kind === "verify" ? "verify-email/confirm" : "reset-password"}?token=fixture` };
}

test("suppresses missing consent scope, unrelated destinations, sender substitution and historical messages", async () => {
  expect(stagingEmailCanary({ ...env, VERCEL_TARGET_ENV: "production" }, smtp, sender)).toBeNull();
  expect(stagingEmailCanary({ ...env, GHUMIOO_STAGING_AUTH_EMAIL_RECIPIENTS: "" }, smtp, sender)).toBeNull();
  expect(stagingEmailCanary(env, smtp, "other@ghumioo.com")).toBeNull();
  expect(stagingEmailCanary(env, new URL("smtps://resend:fixture-only@smtp.example.test"), sender)).toBeNull();
  const msg = await fixture(inboxes[0]!);
  const send = vi.fn();
  for (const altered of [{ to: "outside@example.test" }, { link: "https://ghumioo.com/verify-email/confirm" },
    { queuedAt: start - 1 }, { kind: "invitation" }]) {
    expect(await deliverStagingCanaryMail(canary, { ...msg, ...altered }, send)).toBe("suppressed");
  }
  expect(await deliverStagingCanaryMail(canary, msg, send)).toBe("paused");
  expect(send).not.toHaveBeenCalled();
});

test("atomic caps, idempotency, uncertainty and the pause preserve durable accounting under concurrent workers", async () => {
  const control = `${namespace}enabled`;
  await database().query(`INSERT INTO "rateLimit" (id, key, count, "lastRequest") VALUES ($1, $1, 1, $2)`, [control, start]);
  expect(await stagingEmailCanaryEnabled(canary)).toBe(true);
  const fixtures = await Promise.all(inboxes.map(inbox => fixture(inbox, randomUUID(), "reset")));
  const send = vi.fn(async () => undefined);
  const uncertain = { ...fixtures[0]!, id: randomUUID() };
  expect(await deliverStagingCanaryMail(canary, uncertain, async () => { throw new Error("fixture transport failure"); })).toBe("uncertain");
  expect(await deliverStagingCanaryMail(canary, uncertain, send)).toBe("repeated");
  const results = await Promise.all(fixtures.flatMap(msg => Array.from({ length: 9 }, () =>
    deliverStagingCanaryMail(canary, { ...msg, id: randomUUID() }, send))));
  expect(results.filter(outcome => outcome === "accepted")).toHaveLength(19);
  expect(results.filter(outcome => outcome === "budget")).toHaveLength(8);
  expect(send).toHaveBeenCalledTimes(19);
  const ledger = await database().query(`SELECT count FROM "rateLimit" WHERE id = $1`, [`${namespace}total`]);
  expect(ledger.rows[0]?.count).toBe(20);
  await database().query(`UPDATE "rateLimit" SET count = 0 WHERE id = $1`, [control]);
  expect(await stagingEmailCanaryEnabled(canary)).toBe(false);
  expect(await deliverStagingCanaryMail(canary, fixtures[0]!, send)).toBe("paused");
  expect(send).toHaveBeenCalledTimes(19);
  const after = await database().query(`SELECT count FROM "rateLimit" WHERE id = $1`, [`${namespace}total`]);
  expect(after.rows[0]?.count).toBe(20);
});

test("per-account limits survive a destination change and the lifetime cap prevents competing sends", async () => {
  await database().query(`UPDATE "rateLimit" SET count = 0 WHERE id LIKE $1 OR id LIKE $2 OR id LIKE $3`,
    [`${namespace}day:%`, `${namespace}recipient:%`, `${namespace}account:%`]);
  await database().query(`UPDATE "rateLimit" SET count = 1 WHERE id = $1`, [`${namespace}enabled`]);
  const send = vi.fn(async () => undefined);
  const subject = randomUUID();
  const source = await fixture(inboxes[0]!, subject, "reset");
  for (let i = 0; i < 8; i++) {
    expect(await deliverStagingCanaryMail(canary, { ...source, id: randomUUID() }, send)).toBe("accepted");
  }
  await database().query(`UPDATE auth_challenge SET destination = $1 WHERE id = $2`, [inboxes[1], source.source]);
  expect(await deliverStagingCanaryMail(canary, { ...source, id: randomUUID(), to: inboxes[1]! }, send)).toBe("budget");
  await database().query(`UPDATE "rateLimit" SET count = 49 WHERE id = $1`, [`${namespace}total`]);
  const next = await fixture(inboxes[2]!, randomUUID(), "reset");
  const outcomes = await Promise.all([next, { ...next, id: randomUUID() }].map(msg => deliverStagingCanaryMail(canary, msg, send)));
  expect(outcomes.sort()).toEqual(["accepted", "budget"]);
  expect(send).toHaveBeenCalledTimes(9);
});
