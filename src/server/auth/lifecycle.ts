import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { database, transaction } from "@/server/database/connection";
import { foundationConfig } from "@/server/database/environment";
import { cancelMail, queueMail } from "@/server/email/outbox";
import { FoundationError, withActor } from "./authorization";
import { allowAuthAttempt } from "./limiter";
import { hashPassword, validateNewPassword, verifyPassword } from "./password";
import { safeReturnPath } from "./return-path";
import type { RegistrationReceipt } from "./registration-receipt";

type Purpose = "register" | "reset" | "change_email";
type Challenge = { id: string; subject: string; destination: string; context: { next?: string } };
type Identity = { id: string; email: string; emailVerified: boolean; status: string };
const digest = (token: string) => createHash("sha256").update(token).digest();
const security = "/account/security";

const expiry = (minutes: number) => new Date(Date.now() + minutes * 60_000);

function appLink(path: string, token?: string) {
  const url = new URL(path, foundationConfig()!.origin);
  if (token) url.hash = token;
  return url.href;
}

function lockEmail(client: PoolClient, email: string) {
  return client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 51))", [email]);
}

async function findUser(client: PoolClient, value: string, by: "email" | "id") {
  const { rows: [user] } = await client.query<Identity>(
    `SELECT id, email, "emailVerified", status FROM "user" WHERE ${by} = $1 FOR UPDATE`, [value],
  );
  return user;
}

async function removeChallenge(client: PoolClient, purpose: Purpose, subject: string, expected?: string) {
  const { rows } = await client.query<{ id: string }>(
    `DELETE FROM auth_challenge WHERE purpose = $1 AND subject = $2 AND ($3::uuid IS NULL OR id = $3) RETURNING id`,
    [purpose, subject, expected ?? null],
  );
  for (const row of rows) await cancelMail(client, row.id);
}

export async function revokeAccountChallenges(client: PoolClient, id: string, email: string) {
  await removeChallenge(client, "register", email);
  await removeChallenge(client, "reset", id);
  await removeChallenge(client, "change_email", id);
}

async function issue(client: PoolClient, purpose: Purpose, subject: string, to: string, context: Challenge["context"], expiresAt: Date) {
  await removeChallenge(client, purpose, subject);
  const id = randomUUID();
  const token = randomBytes(32).toString("base64url");
  await client.query(
    `INSERT INTO auth_challenge (id, purpose, subject, destination, token_digest, context, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [id, purpose, subject, to, digest(token), context, expiresAt],
  );
  const route = { register: "/verify-email/confirm", reset: "/reset-password", change_email: "/verify-email/change" }[purpose];
  const kind = { register: "verify", reset: "reset", change_email: "email_change" } as const;
  await queueMail(client, kind[purpose], { to, link: appLink(route, token) }, expiresAt, id);
  return id;
}

async function lookup(purpose: Purpose, token: string) {
  const { rows: [challenge] } = await database().query<Challenge>(
    `SELECT id, subject, destination, context FROM auth_challenge
       WHERE purpose = $1 AND token_digest = $2 AND expires_at > now()`, [purpose, digest(token)],
  );
  if (!challenge) throw new FoundationError("invalid", "This link has expired or has already been used.");
  return challenge;
}

async function consume(client: PoolClient, challenge: Challenge) {
  const result = await client.query("DELETE FROM auth_challenge WHERE id = $1 AND expires_at > clock_timestamp()", [challenge.id]);
  if (!result.rowCount) throw new FoundationError("invalid", "This link has expired or has already been used.");
  await cancelMail(client, challenge.id);
}

async function record(client: PoolClient, id: string, action: string) {
  await client.query(
    "INSERT INTO audit_event (actor_id, action, resource_type, resource_id) VALUES ($1, $2, 'user', $1)", [id, action],
  );
}

export async function startRegistration(email: string, name: string | undefined, next: string, previous: RegistrationReceipt | undefined) {
  const issued = Date.now();
  const owned = previous?.email === email ? previous.id : undefined;
  const id = await transaction(async (client) => {
    const correction = previous?.id && previous.email !== email ? previous : undefined;
    const addresses = correction ? [email, correction.email].sort() : [email];
    for (const address of addresses) await lockEmail(client, address);
    if (correction) await removeChallenge(client, "register", correction.email, correction.id);
    if (!await allowAuthAttempt("register", "destination", email, 1, 60, client)
      || !await allowAuthAttempt("register-hour", "destination", email, 5, 3600, client)) return owned;
    const user = await findUser(client, email, "email");
    if (user?.emailVerified || user?.status === "suspended") return;
    return issue(client, "register", email, email, { next }, expiry(foundationConfig()!.AUTH_VERIFICATION_MINUTES));
  });
  return { email, name, next, id, issued };
}

export async function completeRegistration(token: string, name: string, password: string) {
  const challenge = await lookup("register", token);
  await validateNewPassword(password);
  const hash = await hashPassword(password);
  return transaction(async (client) => {
    await lockEmail(client, challenge.destination);
    const existing = await findUser(client, challenge.destination, "email");
    if (existing?.emailVerified || existing?.status === "suspended") throw new FoundationError("invalid", "This link is unavailable.");
    await consume(client, challenge);
    const id = existing?.id ?? randomUUID();
    if (existing) {
      // Retain the legacy identity record. Discard credentials set before proof.
      await client.query('UPDATE "user" SET "emailVerified" = true, name = $2, "updatedAt" = now() WHERE id = $1', [id, name]);
      await client.query('DELETE FROM account WHERE "userId" = $1', [id]);
      await client.query('DELETE FROM "session" WHERE "userId" = $1', [id]);
    } else {
      await client.query('INSERT INTO "user" (id, email, name, "emailVerified") VALUES ($1, $2, $3, true)', [id, challenge.destination, name]);
    }
    await client.query(
      `INSERT INTO account (id, "accountId", "providerId", "userId", password, "updatedAt")
       VALUES ($1, $2, 'credential', $2, $3, now())`, [randomUUID(), id, hash],
    );
    await record(client, id, "user.email_verified");
    return safeReturnPath(challenge.context.next);
  });
}

export async function startReset(email: string, next: string) {
  await transaction(async (client) => {
    if (!await allowAuthAttempt("request-password-reset", "destination", email, 1, 60, client)
      || !await allowAuthAttempt("reset-hour", "destination", email, 5, 3600, client)) return;
    const user = await findUser(client, email, "email");
    if (user?.emailVerified && user.status === "active") {
      await issue(client, "reset", user.id, user.email, { next }, expiry(30));
    }
  });
}

export async function completeReset(token: string, password: string) {
  const challenge = await lookup("reset", token);
  await validateNewPassword(password);
  const hash = await hashPassword(password);
  return transaction(async (client) => {
    const user = await findUser(client, challenge.subject, "id");
    if (!user?.emailVerified || user.status !== "active" || user.email !== challenge.destination) {
      throw new FoundationError("invalid", "This link is unavailable.");
    }
    await consume(client, challenge);
    await client.query(
      `INSERT INTO account (id, "accountId", "providerId", "userId", password, "updatedAt")
       VALUES ($1, $2, 'credential', $2, $3, now())
       ON CONFLICT ("providerId", "accountId") DO UPDATE SET password = EXCLUDED.password, "updatedAt" = now()`,
      [randomUUID(), user.id, hash],
    );
    await removeChallenge(client, "change_email", user.id);
    await client.query("DELETE FROM operator_enrollment_authorization WHERE user_id = $1", [user.id]);
    await client.query('DELETE FROM "session" WHERE "userId" = $1', [user.id]);
    await record(client, user.id, "user.password_reset");
    await queueMail(client, "password_changed", { to: user.email, link: appLink(security) }, expiry(1440));
    return safeReturnPath(challenge.context.next);
  });
}

export async function startEmailChange(headers: Headers, email: string, password: string) {
  await withActor(headers, async (client, actor) => {
    const { rows: [credential] } = await client.query<{ password: string }>(
      `SELECT password FROM account WHERE "userId" = $1 AND "providerId" = 'credential'`, [actor.id],
    );
    if (!credential?.password || !await verifyPassword({ hash: credential.password, password })) {
      throw new FoundationError("invalid", "Enter your current password to continue.");
    }
    if (actor.email === email) throw new FoundationError("invalid", "Enter a different email address.");
    const restricted = await client.query("SELECT 1 FROM platform_administrator WHERE user_id = $1", [actor.id]);
    if (restricted.rowCount) throw new FoundationError("forbidden", "Contact support to change an administrator’s email.");
    const unavailable = await client.query('SELECT 1 FROM "user" WHERE email = $1', [email]);
    if (unavailable.rowCount) return;
    const expiresAt = expiry(foundationConfig()!.AUTH_VERIFICATION_MINUTES);
    const id = await issue(client, "change_email", actor.id, email, {}, expiresAt);
    await queueMail(client, "email_change_requested", { to: actor.email, link: appLink(security) }, expiresAt, id);
    await record(client, actor.id, "user.email_change_requested");
  }, { lockIdentity: true });
}

export async function completeEmailChange(token: string) {
  const challenge = await lookup("change_email", token);
  await transaction(async (client) => {
    await lockEmail(client, challenge.destination);
    const user = await findUser(client, challenge.subject, "id");
    if (!user?.emailVerified || user.status !== "active") throw new FoundationError("invalid", "This link is unavailable.");
    const restricted = await client.query("SELECT 1 FROM platform_administrator WHERE user_id = $1", [user.id]);
    if (restricted.rowCount) throw new FoundationError("invalid", "This link is unavailable.");
    const conflict = await client.query('SELECT 1 FROM "user" WHERE email = $1', [challenge.destination]);
    if (conflict.rowCount) throw new FoundationError("invalid", "This link is unavailable.");
    await consume(client, challenge);
    await client.query('UPDATE "user" SET email = $2, "updatedAt" = now() WHERE id = $1', [user.id, challenge.destination]);
    await removeChallenge(client, "reset", user.id);
    await removeChallenge(client, "register", challenge.destination);
    await client.query('DELETE FROM "session" WHERE "userId" = $1', [user.id]);
    await record(client, user.id, "user.email_changed");
    for (const to of [user.email, challenge.destination]) {
      await queueMail(client, "email_changed", { to, link: appLink(security) }, expiry(1440));
    }
  });
}

