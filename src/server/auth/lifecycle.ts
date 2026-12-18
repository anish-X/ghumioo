import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { buildOtpPolicyConfig } from "@/features/accounts/otp-policy";
import { maskPhoneE164, parseMobileNumber, type NormalizedMobileNumber } from "@/features/accounts/phone";
import { database, transaction } from "@/server/database/connection";
import { foundationConfig } from "@/server/database/environment";
import { cancelMail, queueMail } from "@/server/email/outbox";
import { productionRecipientAllowed } from "@/server/email/production-mail";
import { emailCanaryEnabled } from "@/server/email/staging-canary";
import { FoundationError, withActor } from "./authorization";
import { allowAuthAttempt } from "./limiter";
import { hashPassword, validateNewPassword, verifyPassword } from "./password";
import { safeReturnPath } from "./return-path";
import type { RegistrationReceipt } from "./registration-receipt";

type Purpose = "register" | "reset" | "change_email";
type Challenge = {
  id: string;
  subject: string;
  destination: string;
  context: { next?: string; phoneE164?: string; phoneCountry?: string };
};
type Identity = { id: string; email: string; emailVerified: boolean; status: string };
const digest = (token: string) => createHash("sha256").update(token).digest();
const security = "/account/security";

const expiry = (minutes: number) => new Date(Date.now() + minutes * 60_000);

function registrationAllowed() {
  const settings = foundationConfig();
  return Boolean(settings?.registrationEnabled && (!settings.emailCanaryRequired || settings.emailCanary?.policy.allowVerify));
}

async function accountMailAvailable(client: PoolClient, email: string, emailChange = false) {
  const settings = foundationConfig();
  if (settings?.productionMail) {
    return !emailChange && await productionRecipientAllowed(settings.productionMail, email, client);
  }
  if (!settings?.emailCanaryRequired) return true;
  const policy = settings.emailCanary?.policy;
  return Boolean(policy && (!emailChange || policy.emailChange) && await emailCanaryEnabled(policy, email, client));
}

async function requireChallengeDeliveryPolicy(client: PoolClient, challenge: Challenge, kind: string) {
  const settings = foundationConfig();
  if (settings?.productionMail && !await accountMailAvailable(client, challenge.destination, kind === "email_change")) {
    throw new FoundationError("forbidden", "This account operation is currently closed.");
  }
  if (!settings?.emailCanaryRequired) return;
  const policy = settings.emailCanary?.policy;
  if (!policy?.recipients.has(challenge.destination) ||
      (kind === "verify" && (!settings.registrationEnabled || !policy.allowVerify)) ||
      (kind === "email_change" && !policy.emailChange)) {
    throw new FoundationError("forbidden", "This protected account operation is closed.");
  }
  const { rowCount } = await client.query(`SELECT 1 FROM transactional_email
    WHERE source_id = $1 AND kind = $2 AND state = 'accepted' AND application_origin = $3
      AND updated_at >= to_timestamp($4::double precision / 1000)`,
  [challenge.id, kind, settings.origin.origin, policy.start]);
  if (!rowCount) throw new FoundationError("invalid", "This link is unavailable.");
}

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

export async function invalidateActivePhoneChallenges(client: PoolClient, userId: string, clearPendingChange = false) {
  const { rows } = await client.query<{ id: string }>(
    `UPDATE phone_verification_challenge
        SET status = 'invalidated', updated_at = clock_timestamp()
      WHERE user_id = $1 AND status = 'active'
      RETURNING id`,
    [userId],
  );
  if (rows.length) {
    await client.query(
      `UPDATE phone_otp_sim_outbox SET encrypted_payload = NULL WHERE challenge_id = ANY($1::uuid[])`,
      [rows.map((row) => row.id)],
    );
  }
  if (clearPendingChange) {
    await client.query(
      `UPDATE user_contact
          SET pending_phone_e164 = NULL,
              pending_phone_country = NULL,
              pending_phone_requested_at = NULL,
              updated_at = clock_timestamp()
        WHERE user_id = $1 AND pending_phone_e164 IS NOT NULL`,
      [userId],
    );
  }
}

export async function revokeAccountChallenges(client: PoolClient, id: string, email: string) {
  await removeChallenge(client, "register", email);
  await removeChallenge(client, "reset", id);
  await removeChallenge(client, "change_email", id);
  await invalidateActivePhoneChallenges(client, id, true);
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

async function readPendingChallengePhone(
  client: PoolClient,
  subject: string,
  expectedId?: string,
): Promise<{ e164: string; country: string } | null> {
  const { rows: [row] } = await client.query<{ phoneE164: string | null; phoneCountry: string | null }>(
    `SELECT context->>'phoneE164' AS "phoneE164", context->>'phoneCountry' AS "phoneCountry"
       FROM auth_challenge
      WHERE purpose = 'register' AND subject = $1 AND ($2::uuid IS NULL OR id = $2)`,
    [subject, expectedId ?? null],
  );
  if (!row?.phoneE164) return null;
  const parsed = parseMobileNumber(row.phoneE164, row.phoneCountry ?? undefined);
  return parsed.ok ? { e164: parsed.value.e164, country: parsed.value.country } : null;
}

export async function startRegistration(
  email: string,
  name: string | undefined,
  phone: NormalizedMobileNumber | undefined,
  next: string,
  previous: RegistrationReceipt | undefined,
) {
  const issued = Date.now();
  const owned = previous?.email === email ? previous.id : undefined;
  const policy = buildOtpPolicyConfig(process.env);
  const outcome = await transaction(async (client) => {
    if (!registrationAllowed() || !await accountMailAvailable(client, email)) throw new FoundationError("forbidden", "Protected registration is closed for this request.");
    const correction = previous?.id && previous.email !== email ? previous : undefined;
    const addresses = correction ? [email, correction.email].sort() : [email];
    for (const address of addresses) await lockEmail(client, address);

    // Resolve authoritative pending mobile number from explicit input or server-side pending challenge.
    let resolvedPhone: { e164: string; country: string } | null = phone
      ? { e164: phone.e164, country: phone.country }
      : null;
    if (!resolvedPhone && correction) {
      resolvedPhone = await readPendingChallengePhone(client, correction.email, correction.id);
    }
    if (!resolvedPhone && previous?.email === email) {
      resolvedPhone = await readPendingChallengePhone(client, email, previous.id);
    }
    if (!resolvedPhone) {
      resolvedPhone = await readPendingChallengePhone(client, email);
    }

    if (correction) await removeChallenge(client, "register", correction.email, correction.id);

    if (!resolvedPhone) {
      // If an existing active/verified account repeats resend without a pending challenge,
      // avoid leaking account status only when phone was explicitly provided; otherwise require mobile.
      throw new FoundationError("invalid", "Enter your mobile number to continue.");
    }

    const phoneMasked = maskPhoneE164(resolvedPhone.e164);

    if (
      !await allowAuthAttempt("register", "destination", email, 1, 60, client) ||
      !await allowAuthAttempt("register-hour", "destination", email, 5, 3600, client) ||
      !await allowAuthAttempt("register-phone-hour", "destination", resolvedPhone.e164, policy.registrationPhoneLimitPerHour, 3600, client)
    ) {
      return { id: owned, phoneMasked };
    }
    const user = await findUser(client, email, "email");
    if (user?.emailVerified || user?.status === "suspended") return { id: undefined, phoneMasked };
    const id = await issue(
      client,
      "register",
      email,
      email,
      { next, phoneE164: resolvedPhone.e164, phoneCountry: resolvedPhone.country },
      expiry(foundationConfig()!.AUTH_VERIFICATION_MINUTES),
    );
    return { id, phoneMasked };
  });
  return { email, name, next, id: outcome.id, phoneMasked: outcome.phoneMasked, issued };
}

export async function updatePendingRegistrationPhone(
  previous: RegistrationReceipt | undefined,
  phone: NormalizedMobileNumber,
) {
  if (!previous?.email || !previous.id) {
    throw new FoundationError("invalid", "No pending registration was found. Start registration again.");
  }
  const phoneMasked = maskPhoneE164(phone.e164);
  const updated = await transaction(async (client) => {
    if (!registrationAllowed() || !await accountMailAvailable(client, previous.email)) throw new FoundationError("forbidden", "Protected registration is closed for this request.");
    await lockEmail(client, previous.email);
    const { rowCount } = await client.query(
      `UPDATE auth_challenge
          SET context = context || jsonb_build_object('phoneE164', $3::text, 'phoneCountry', $4::text)
        WHERE purpose = 'register' AND subject = $1 AND id = $2 AND expires_at > clock_timestamp()`,
      [previous.email, previous.id, phone.e164, phone.country],
    );
    return rowCount === 1;
  });
  if (!updated) {
    throw new FoundationError("invalid", "This pending registration has expired. Request a new verification link.");
  }
  return { ...previous, phoneMasked };
}

export async function completeRegistration(token: string, name: string, password: string) {
  if (!registrationAllowed()) throw new FoundationError("forbidden", "Protected registration is closed for this request.");
  const challenge = await lookup("register", token);
  await validateNewPassword(password);
  const hash = await hashPassword(password);
  return transaction(async (client) => {
    await requireChallengeDeliveryPolicy(client, challenge, "verify");
    await lockEmail(client, challenge.destination);
    // A mobile correction may have committed while the password was being checked.
    const boundPhone = await readPendingChallengePhone(client, challenge.subject, challenge.id);
    if (!boundPhone) {
      throw new FoundationError("invalid", "A valid mobile number is required. Request a new verification link with your mobile number.");
    }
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
    // Bind the server-side pending mobile number as PROVIDED BUT UNVERIFIED.
    // Never inherit verification from any previous number or trust browser activation fields.
    await client.query(
      `INSERT INTO user_contact (user_id, phone_e164, phone_country, phone_verified_at, phone_provenance)
       VALUES ($1, $2, $3, NULL, 'registration')
       ON CONFLICT (user_id) DO UPDATE SET
         phone_e164 = EXCLUDED.phone_e164,
         phone_country = EXCLUDED.phone_country,
         phone_verified_at = NULL,
         phone_verification_generation = CASE
           WHEN user_contact.phone_verified_at IS NOT NULL THEN user_contact.phone_verification_generation + 1
           ELSE user_contact.phone_verification_generation
         END,
         phone_provenance = 'registration',
         pending_phone_e164 = NULL,
         pending_phone_country = NULL,
         pending_phone_requested_at = NULL,
         updated_at = clock_timestamp()`,
      [id, boundPhone.e164, boundPhone.country],
    );
    await invalidateActivePhoneChallenges(client, id, false);
    await record(client, id, "user.email_verified");
    return safeReturnPath(challenge.context.next);
  });
}

export async function startReset(email: string, next: string) {
  return transaction(async (client) => {
    if (!await accountMailAvailable(client, email)) return;
    if (!await allowAuthAttempt("request-password-reset", "destination", email, 1, 60, client)
      || !await allowAuthAttempt("reset-hour", "destination", email, 3, 3600, client)) return;
    const user = await findUser(client, email, "email");
    if (user?.emailVerified && user.status === "active") {
      return issue(client, "reset", user.id, user.email, { next }, expiry(30));
    }
  });
}

export async function completeReset(token: string, password: string) {
  const challenge = await lookup("reset", token);
  await validateNewPassword(password);
  const hash = await hashPassword(password);
  return transaction(async (client) => {
    await requireChallengeDeliveryPolicy(client, challenge, "reset");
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
    await invalidateActivePhoneChallenges(client, user.id, true);
    await client.query("DELETE FROM operator_enrollment_authorization WHERE user_id = $1", [user.id]);
    await client.query('DELETE FROM "session" WHERE "userId" = $1', [user.id]);
    await record(client, user.id, "user.password_reset");
    await queueMail(client, "password_changed", { to: user.email, link: appLink(security) }, expiry(1440));
    return safeReturnPath(challenge.context.next);
  });
}

export async function startEmailChange(headers: Headers, email: string, password: string) {
  await withActor(headers, async (client, actor) => {
    if (!await accountMailAvailable(client, email, true) || !await accountMailAvailable(client, actor.email, true)) {
      throw new FoundationError("forbidden", "Protected email change is closed for this request.");
    }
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
    await requireChallengeDeliveryPolicy(client, challenge, "email_change");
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
    await invalidateActivePhoneChallenges(client, user.id, true);
    await client.query('DELETE FROM "session" WHERE "userId" = $1', [user.id]);
    await record(client, user.id, "user.email_changed");
    const canary = foundationConfig()?.emailCanary?.policy;
    for (const to of [user.email, challenge.destination]) {
      const emailChange = canary?.postChange ? { account: user.id, previous: user.email, current: challenge.destination } : undefined;
      await queueMail(client, "email_changed", { to, link: appLink(security), emailChange }, expiry(1440), emailChange ? challenge.id : undefined);
    }
  });
}

