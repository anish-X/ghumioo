import "server-only";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import {
  buildOtpPolicyConfig,
  evaluateOtpSimulationGate,
  type OtpPurpose,
} from "@/features/accounts/otp-policy";
import {
  isSimulatedOtpFixtureDestination,
  maskPhoneE164,
  parseMobileNumber,
  type NormalizedMobileNumber,
} from "@/features/accounts/phone";
import { audit } from "@/server/database/audit";
import { foundationConfig } from "@/server/database/environment";
import { queueMail } from "@/server/email/outbox";
import { actorSessionMeta, FoundationError, withActor } from "./authorization";
import { readContactVerificationState, type AccountContactSummary } from "./contact-authorization";
import { allowAuthAttempt } from "./limiter";
import { computeOtpDigest, generateNumericOtp, verifyOtpDigest } from "./otp-crypto";
import { verifyPassword } from "./password";
import { enqueueLocalOtpDispatch, isLocalOtpMockDestination, localOtpDispatchConfig, localOtpRecipientAuthorized } from "./otp-dispatch/local";
import { otpExecutionMode } from "./otp-dispatch/execution";
import { enqueueOtpRehearsal, otpRehearsalConfig, otpRehearsalRecipient } from "./otp-dispatch/rehearsal";
import { dispatchSimulatedOtp } from "./simulated-otp";

const securityPath = "/account/security";

export class OtpRehearsalUnavailable extends Error {}

function otpVerificationEnabled(env: NodeJS.ProcessEnv) {
  const mode = otpExecutionMode(env);
  if (mode === "hosted-rehearsal") return Boolean(otpRehearsalConfig(env));
  if (mode === "disabled" || (mode === "local-fixture" && !localOtpDispatchConfig())) return false;
  return evaluateOtpSimulationGate(env, foundationConfig()).allowed;
}

export type ActiveChallengeSummary = {
  challengeId: string;
  purpose: OtpPurpose;
  maskedPhone: string;
  expiresAt: Date;
  resendAvailableAt: Date;
  attemptsRemaining: number;
  maxAttempts: number;
};

export type PhoneVerificationPageState = {
  serverTimeMs: number;
  email: string;
  displayName: string;
  isPlatformAdministrator: boolean;
  contact: AccountContactSummary;
  activeChallenge: ActiveChallengeSummary | null;
  otpSimulationAvailable: boolean;
};

export type RequestOtpOutcome =
  | {
      ok: true;
      challengeId: string;
      purpose: OtpPurpose;
      maskedPhone: string;
      expiresAt: string;
      resendAvailableAt: string;
      attemptsRemaining: number;
      maxAttempts: number;
    }
  | {
      ok: false;
      status: 400 | 403 | 409 | 429 | 503;
      code:
        | "PHONE_REQUIRED"
        | "INVALID_PHONE"
        | "COOLDOWN_ACTIVE"
        | "RATE_LIMITED"
        | "PHONE_UNAVAILABLE"
        | "OTP_DELIVERY_DISABLED"
        | "DESTINATION_NOT_ALLOWLISTED"
        | "OTP_DELIVERY_FAILED"
        | "CHANGE_NOT_PENDING"
        | "ALREADY_VERIFIED";
      message: string;
      retryAfterSeconds?: number;
    };

export type VerifyOtpOutcome =
  | {
      ok: true;
      purpose: OtpPurpose;
      maskedPhone: string;
      verifiedAt: string;
    }
  | {
      ok: false;
      status: 400 | 403 | 409 | 429 | 503;
      code:
        | "OTP_INVALID"
        | "OTP_EXPIRED"
        | "OTP_EXHAUSTED"
        | "CHALLENGE_UNAVAILABLE"
        | "PHONE_UNAVAILABLE"
        | "RATE_LIMITED"
        | "OTP_DELIVERY_DISABLED";
      message: string;
      attemptsRemaining?: number;
    };

type ContactDbRow = {
  phone_e164: string | null;
  phone_country: string | null;
  phone_verified_at: Date | null;
  phone_verification_generation: number;
  phone_provenance: string;
  pending_phone_e164: string | null;
  pending_phone_country: string | null;
  pending_phone_requested_at: Date | null;
};

type ChallengeDbRow = {
  id: string;
  user_id: string;
  purpose: OtpPurpose;
  phone_e164: string;
  phone_country: string | null;
  otp_digest: Buffer;
  auth_generation: number;
  phone_generation: number;
  attempts: number;
  max_attempts: number;
  status: string;
  resend_available_at: Date;
  expires_at: Date;
};

export function lockUserOtp(client: PoolClient, userId: string) {
  return client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 71))", [`phone-otp:${userId}`]);
}

export function lockPhoneClaim(client: PoolClient, phoneE164: string) {
  return client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 73))", [`phone-claim:${phoneE164}`]);
}

async function clearOutboxForChallenges(client: PoolClient, challengeIds: string[]) {
  if (!challengeIds.length) return;
  await client.query(
    `UPDATE phone_otp_sim_outbox SET encrypted_payload = NULL WHERE challenge_id = ANY($1::uuid[])`,
    [challengeIds],
  );
}

async function supersedeActiveChallenges(
  client: PoolClient,
  userId: string,
  purpose?: OtpPurpose,
  nextStatus: "superseded" | "invalidated" = "superseded",
) {
  const { rows } = await client.query<{ id: string }>(
    `UPDATE phone_verification_challenge
        SET status = $3, updated_at = clock_timestamp()
      WHERE user_id = $1 AND status = 'active' AND ($2::text IS NULL OR purpose = $2)
      RETURNING id`,
    [userId, purpose ?? null, nextStatus],
  );
  await clearOutboxForChallenges(client, rows.map((row) => row.id));
}

async function lockContactRow(client: PoolClient, userId: string): Promise<ContactDbRow | null> {
  const { rows: [row] } = await client.query<ContactDbRow>(
    `SELECT phone_e164, phone_country, phone_verified_at, phone_verification_generation,
            phone_provenance, pending_phone_e164, pending_phone_country, pending_phone_requested_at
       FROM user_contact
      WHERE user_id = $1
      FOR UPDATE`,
    [userId],
  );
  return row ?? null;
}

export function readPhoneVerificationPageState(headers: Headers): Promise<PhoneVerificationPageState> {
  return withActor(headers, async (client, actor) => {
    const contact = await readContactVerificationState(client, actor.id, "none");
    const { rows: [profile] } = await client.query<{ display_name: string }>(
      "SELECT display_name FROM customer_profile WHERE user_id = $1",
      [actor.id],
    );
    const adminCheck = await client.query("SELECT 1 FROM platform_administrator WHERE user_id = $1", [actor.id]);

    const preferredPurpose: OtpPurpose =
      contact.phoneStatus === "pending_replacement" ? "verify_phone_change" : "verify_account_phone";

    const { rows: [challenge] } = await client.query<{
      id: string;
      purpose: OtpPurpose;
      phone_e164: string;
      expires_at: Date;
      resend_available_at: Date;
      attempts: number;
      max_attempts: number;
    }>(
      `SELECT id, purpose, phone_e164, expires_at, resend_available_at, attempts, max_attempts
         FROM phone_verification_challenge
        WHERE user_id = $1 AND purpose = $2 AND status = 'active' AND expires_at > clock_timestamp()
        LIMIT 1`,
      [actor.id, preferredPurpose],
    );

    return {
      serverTimeMs: Date.now(),
      email: actor.email,
      displayName: profile?.display_name ?? actor.name,
      isPlatformAdministrator: Boolean(adminCheck.rowCount),
      contact,
      activeChallenge: challenge
        ? {
            challengeId: challenge.id,
            purpose: challenge.purpose,
            maskedPhone: maskPhoneE164(challenge.phone_e164),
            expiresAt: challenge.expires_at,
            resendAvailableAt: challenge.resend_available_at,
            attemptsRemaining: Math.max(0, challenge.max_attempts - challenge.attempts),
            maxAttempts: challenge.max_attempts,
          }
        : null,
      otpSimulationAvailable: otpVerificationEnabled(process.env),
    };
  });
}

/**
 * Adds or updates the mobile number for a legacy or unverified account.
 * Never allows modifying an already-verified mobile number without password proof.
 * Always invalidates any prior active OTP challenge so old codes cannot verify a new number.
 */
export async function updateUnverifiedPhone(
  headers: Headers,
  phone: NormalizedMobileNumber,
): Promise<{ maskedPhone: string; phoneCountry: string }> {
  return withActor(
    headers,
    async (client, actor) => {
      await lockUserOtp(client, actor.id);
      const existing = await lockContactRow(client, actor.id);
      if (existing?.phone_verified_at) {
        throw new FoundationError(
          "conflict",
          "Your mobile number is already verified. Use Account security to change your verified number.",
        );
      }
      const provenance = existing?.phone_provenance === "registration" ? "registration" : "account_completion";
      await client.query(
        `INSERT INTO user_contact (user_id, phone_e164, phone_country, phone_verified_at, phone_provenance)
         VALUES ($1, $2, $3, NULL, $4)
         ON CONFLICT (user_id) DO UPDATE SET
           phone_e164 = EXCLUDED.phone_e164,
           phone_country = EXCLUDED.phone_country,
           phone_verified_at = NULL,
           phone_provenance = EXCLUDED.phone_provenance,
           updated_at = clock_timestamp()`,
        [actor.id, phone.e164, phone.country, provenance],
      );
      await supersedeActiveChallenges(client, actor.id, "verify_account_phone", "superseded");
      const maskedPhone = maskPhoneE164(phone.e164);
      await audit(client, actor, {
        type: "phone_verification",
        action: "number_updated",
        id: actor.id,
        metadata: { maskedPhone, provenance },
      });
      return { maskedPhone, phoneCountry: phone.country };
    },
    { lockIdentity: true },
  );
}

async function otpDeliveryFor(client: PoolClient, accountId: string, e164: string): Promise<
  | { ok: true; mock?: NonNullable<ReturnType<typeof localOtpDispatchConfig>>;
      rehearsal?: NonNullable<ReturnType<typeof otpRehearsalConfig>> }
  | Extract<RequestOtpOutcome, { ok: false }>
> {
  const env = process.env;
  const mode = otpExecutionMode(env);
  const disabled = {
    ok: false,
    status: 503,
    code: "OTP_DELIVERY_DISABLED",
    message: "Mobile verification code delivery is currently unavailable in this environment.",
  } as const;
  if (mode === "hosted-rehearsal") {
    const rehearsal = otpRehearsalConfig(env);
    if (!rehearsal || !await otpRehearsalRecipient(client, rehearsal, accountId, e164)) return disabled;
    return { ok: true, rehearsal };
  }

  if (mode === "disabled" || !evaluateOtpSimulationGate(env, foundationConfig()).allowed) return disabled;
  const mock = mode === "local-fixture" ? localOtpDispatchConfig() : null;
  if (mode === "local-fixture" && !mock) return disabled;
  const nepalMock = e164.startsWith("+977") ? mock : null;
  if (!isSimulatedOtpFixtureDestination(e164, env.GHUMIOO_OTP_SIM_ALLOWLIST) ||
      (nepalMock && (!isLocalOtpMockDestination(e164) || !await localOtpRecipientAuthorized(client, e164)))) {
    return {
      ok: false,
      status: 400,
      code: "DESTINATION_NOT_ALLOWLISTED",
      message: "Only approved synthetic test mobile numbers can receive simulated verification codes in Stage 1.",
    };
  }

  return { ok: true, mock: nepalMock ?? undefined };
}

async function issueChallengeWithinLock(
  client: PoolClient,
  actor: { id: string; name: string; email: string },
  purpose: OtpPurpose,
  targetPhoneE164: string,
  targetPhoneCountry: string | null,
  authGeneration: number,
  phoneGeneration: number,
  clientIp: string,
): Promise<RequestOtpOutcome> {
  const env = process.env;
  const deliveryMode = await otpDeliveryFor(client, actor.id, targetPhoneE164);
  if (!deliveryMode.ok) return deliveryMode;

  const policy = buildOtpPolicyConfig(env);
  const { rows: [clock] } = await client.query<{ now: Date }>("SELECT clock_timestamp() AS now");
  const now = clock!.now;

  // Enforce server-side resend cooldown BEFORE consuming send quotas or superseding the active challenge.
  const { rows: [active] } = await client.query<{
    id: string;
    phone_e164: string;
    resend_available_at: Date;
    expires_at: Date;
  }>(
    `SELECT id, phone_e164, resend_available_at, expires_at
       FROM phone_verification_challenge
      WHERE user_id = $1 AND purpose = $2 AND status = 'active'
      FOR UPDATE`,
    [actor.id, purpose],
  );

  if (active && active.expires_at > now && active.phone_e164 === targetPhoneE164 && active.resend_available_at > now) {
    const retryAfterSeconds = Math.max(1, Math.ceil((active.resend_available_at.getTime() - now.getTime()) / 1000));
    return {
      ok: false,
      status: 429,
      code: "COOLDOWN_ACTIVE",
      message: `Please wait ${retryAfterSeconds} seconds before requesting another code.`,
      retryAfterSeconds,
    };
  }

  // Atomic multi-dimensional PostgreSQL abuse controls applied BEFORE authorizing delivery.
  // Evaluated outside any rolled-back savepoint so rejected/repeated attempts count durably.
  const rateChecks: Array<[string, string, string, number, number]> = [
    ["otp-send-global-min", "global", "all", policy.globalSendLimitPerMinute, 60],
    ["otp-send-global-hour", "global", "all", policy.globalSendLimitPerHour, 3600],
    ["otp-send-ip-hour", "ip", clientIp, policy.ipSendLimitPerHour, 3600],
    ["otp-send-account-hour", "account", actor.id, policy.accountSendLimitPerHour, 3600],
    ["otp-send-account-day", "account", actor.id, policy.accountSendLimitPerDay, 86_400],
    ["otp-send-dest-hour", "destination", targetPhoneE164, policy.destinationSendLimitPerHour, 3600],
    ["otp-send-dest-day", "destination", targetPhoneE164, policy.destinationSendLimitPerDay, 86_400],
  ];

  for (const [operation, dimension, value, max, seconds] of rateChecks) {
    // Pass the active transaction client to avoid nested pool checkouts; this function
    // returns typed failure outcomes without throwing, so rate-limit increments always commit.
    const allowed = await allowAuthAttempt(operation, dimension, value, max, seconds, client);
    if (!allowed) {
      return {
        ok: false,
        status: 429,
        code: "RATE_LIMITED",
        message: "Too many verification code requests. Wait before trying again.",
      };
    }
  }

  // Prevent SMS bombing of a number already verified by another account without disclosing ownership.
  const existingOwner = await client.query<{ user_id: string }>(
    `SELECT user_id FROM user_contact WHERE phone_e164 = $1 AND phone_verified_at IS NOT NULL AND user_id <> $2 LIMIT 1`,
    [targetPhoneE164, actor.id],
  );
  if (existingOwner.rowCount) {
    return {
      ok: false,
      status: 409,
      code: "PHONE_UNAVAILABLE",
      message: "This mobile number cannot be verified on this account right now. Check the number or contact Ghumioo support if you need help.",
    };
  }

  // Invalidate any prior active challenge for this (user_id, purpose) so old OTPs immediately stop working.
  await supersedeActiveChallenges(client, actor.id, purpose, "superseded");

  const challengeId = randomUUID();
  const otp = generateNumericOtp(policy.otpLength);
  const secret = env.AUTH_OTP_SECRET!.trim();
  const otpDigest = computeOtpDigest(
    {
      challengeId,
      userId: actor.id,
      purpose,
      phoneE164: targetPhoneE164,
      authGeneration,
      phoneGeneration,
      otp,
    },
    secret,
  );

  const createdAt = now;
  const expiresAt = new Date(createdAt.getTime() + policy.ttlSeconds * 1000);
  const resendAvailableAt = new Date(createdAt.getTime() + policy.resendCooldownSeconds * 1000);

  await client.query(
    `INSERT INTO phone_verification_challenge
       (id, user_id, purpose, phone_e164, phone_country, otp_digest, auth_generation, phone_generation,
        attempts, max_attempts, status, resend_available_at, created_at, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 0, $9, 'active', $10, $11, $12)`,
    [
      challengeId,
      actor.id,
      purpose,
      targetPhoneE164,
      targetPhoneCountry,
      otpDigest,
      authGeneration,
      phoneGeneration,
      policy.maxAttemptsPerChallenge,
      resendAvailableAt,
      createdAt,
      expiresAt,
    ],
  );

  if (deliveryMode.rehearsal) {
    const queued = await enqueueOtpRehearsal(client, {
      challengeId, userId: actor.id, purpose, phoneE164: targetPhoneE164, otp,
    }, deliveryMode.rehearsal);
    if (!queued) throw new OtpRehearsalUnavailable();
  } else if (deliveryMode.mock) {
    await enqueueLocalOtpDispatch(client, {
      challengeId, userId: actor.id, purpose, phoneE164: targetPhoneE164, otp, createdAt, expiresAt,
    }, deliveryMode.mock);
  } else {
    const delivery = await dispatchSimulatedOtp(
      client,
      {
        challengeId,
        userId: actor.id,
        purpose,
        phoneE164: targetPhoneE164,
        otp,
        createdAt,
        expiresAt,
      },
      env,
    );

    if (!delivery.ok) {
      // Mark challenge invalidated so no un-dispatched challenge lingers active.
      await client.query(
        `UPDATE phone_verification_challenge SET status = 'invalidated', updated_at = clock_timestamp() WHERE id = $1`,
        [challengeId],
      );
      return {
        ok: false,
        status: delivery.code === "DESTINATION_NOT_ALLOWLISTED" ? 400 : 503,
        code: delivery.code,
        message:
          delivery.code === "DESTINATION_NOT_ALLOWLISTED"
            ? "Only approved synthetic test mobile numbers can receive simulated verification codes in Stage 1."
            : "We could not send a verification code right now. Please try again shortly.",
      };
    }
  }

  const maskedPhone = maskPhoneE164(targetPhoneE164);
  await audit(client, actor, {
    type: "phone_verification",
    action: "otp_requested",
    id: challengeId,
    metadata: { purpose, maskedPhone },
  });

  return {
    ok: true,
    challengeId,
    purpose,
    maskedPhone,
    expiresAt: expiresAt.toISOString(),
    resendAvailableAt: resendAvailableAt.toISOString(),
    attemptsRemaining: policy.maxAttemptsPerChallenge,
    maxAttempts: policy.maxAttemptsPerChallenge,
  };
}

/**
 * Requests (or resends) a 6-digit simulated SMS OTP challenge for either initial
 * account mobile verification or a pending replacement mobile number.
 */
export async function requestPhoneOtp(
  headers: Headers,
  input: { purpose: OtpPurpose; phone?: NormalizedMobileNumber },
  clientIp: string,
): Promise<RequestOtpOutcome> {
  return withActor(
    headers,
    async (client, actor) => {
      const meta = actorSessionMeta(client, actor);
      if (!meta) throw new FoundationError("unauthenticated", "Sign in to continue.");
      await lockUserOtp(client, actor.id);
      const existing = await lockContactRow(client, actor.id);

      if (input.purpose === "verify_account_phone") {
        if (existing?.phone_verified_at) {
          return {
            ok: false,
            status: 409,
            code: "ALREADY_VERIFIED",
            message: "Your mobile number is already verified.",
          };
        }
        let targetE164 = existing?.phone_e164 ?? null;
        let targetCountry = existing?.phone_country ?? null;
        if (input.phone) {
          const provenance = existing?.phone_provenance === "registration" ? "registration" : "account_completion";
          await client.query(
            `INSERT INTO user_contact (user_id, phone_e164, phone_country, phone_verified_at, phone_provenance)
             VALUES ($1, $2, $3, NULL, $4)
             ON CONFLICT (user_id) DO UPDATE SET
               phone_e164 = EXCLUDED.phone_e164,
               phone_country = EXCLUDED.phone_country,
               phone_verified_at = NULL,
               phone_provenance = EXCLUDED.phone_provenance,
               updated_at = clock_timestamp()`,
            [actor.id, input.phone.e164, input.phone.country, provenance],
          );
          targetE164 = input.phone.e164;
          targetCountry = input.phone.country;
        }
        if (!targetE164) {
          return {
            ok: false,
            status: 400,
            code: "PHONE_REQUIRED",
            message: "Enter your mobile number before requesting a verification code.",
          };
        }
        return issueChallengeWithinLock(
          client,
          actor,
          "verify_account_phone",
          targetE164,
          targetCountry,
          meta.generation,
          existing?.phone_verification_generation ?? 0,
          clientIp,
        );
      }

      // verify_phone_change resend: requires an already-initiated pending replacement number.
      if (!existing?.phone_verified_at || !existing.pending_phone_e164) {
        return {
          ok: false,
          status: 409,
          code: "CHANGE_NOT_PENDING",
          message: "Start a mobile number change with your current password first.",
        };
      }
      return issueChallengeWithinLock(
        client,
        actor,
        "verify_phone_change",
        existing.pending_phone_e164,
        existing.pending_phone_country,
        meta.generation,
        existing.phone_verification_generation,
        clientIp,
      );
    },
    { lockIdentity: true },
  );
}

/**
 * Initiates a secure replacement of an already-verified mobile number:
 * 1. Verifies current password proof.
 * 2. Preserves administrator self-service contact-change restrictions (Section 20).
 * 3. Stores pending replacement number while keeping existing verified mobile authoritative.
 * 4. Queues `phone_change_requested` email alert to the verified email.
 * 5. Issues a purpose-bound `verify_phone_change` simulated OTP challenge.
 */
export async function startPhoneChange(
  headers: Headers,
  input: { password: string; phone: NormalizedMobileNumber },
  clientIp: string,
): Promise<RequestOtpOutcome> {
  return withActor(
    headers,
    async (client, actor) => {
      const meta = actorSessionMeta(client, actor);
      if (!meta) throw new FoundationError("unauthenticated", "Sign in to continue.");

      const { rows: [credential] } = await client.query<{ password: string }>(
        `SELECT password FROM account WHERE "userId" = $1 AND "providerId" = 'credential'`,
        [actor.id],
      );
      if (!credential?.password || !await verifyPassword({ hash: credential.password, password: input.password })) {
        throw new FoundationError("invalid", "Enter your current password to continue.");
      }

      const restricted = await client.query("SELECT 1 FROM platform_administrator WHERE user_id = $1", [actor.id]);
      if (restricted.rowCount) {
        throw new FoundationError("forbidden", "Contact support to change an administrator’s verified mobile number.");
      }

      await lockUserOtp(client, actor.id);
      const existing = await lockContactRow(client, actor.id);
      if (!existing?.phone_verified_at || !existing.phone_e164) {
        throw new FoundationError("conflict", "Verify your initial mobile number before requesting a replacement.");
      }
      if (existing.phone_e164 === input.phone.e164) {
        throw new FoundationError("invalid", "Enter a different mobile number.");
      }

      // Validate delivery before changing the pending replacement.
      const deliveryMode = await otpDeliveryFor(client, actor.id, input.phone.e164);
      if (!deliveryMode.ok) return deliveryMode;

      // Avoid leaking ownership while preventing unsolicited OTPs to numbers already verified elsewhere.
      const existingOwner = await client.query<{ user_id: string }>(
        `SELECT user_id FROM user_contact WHERE phone_e164 = $1 AND phone_verified_at IS NOT NULL AND user_id <> $2 LIMIT 1`,
        [input.phone.e164, actor.id],
      );
      if (existingOwner.rowCount) {
        return {
          ok: false,
          status: 409,
          code: "PHONE_UNAVAILABLE",
          message: "This mobile number cannot be verified on this account right now. Check the number or contact Ghumioo support if you need help.",
        };
      }

      await client.query(
        `UPDATE user_contact
            SET pending_phone_e164 = $2,
                pending_phone_country = $3,
                pending_phone_requested_at = clock_timestamp(),
                updated_at = clock_timestamp()
          WHERE user_id = $1`,
        [actor.id, input.phone.e164, input.phone.country],
      );

      const outcome = await issueChallengeWithinLock(
        client,
        actor,
        "verify_phone_change",
        input.phone.e164,
        input.phone.country,
        meta.generation,
        existing.phone_verification_generation,
        clientIp,
      );

      if (!outcome.ok) {
        // Restore pending columns cleanly if challenge dispatch failed or was throttled.
        await client.query(
          `UPDATE user_contact
              SET pending_phone_e164 = $2,
                  pending_phone_country = $3,
                  pending_phone_requested_at = $4,
                  updated_at = clock_timestamp()
            WHERE user_id = $1`,
          [actor.id, existing.pending_phone_e164, existing.pending_phone_country, existing.pending_phone_requested_at],
        );
        return outcome;
      }

      const securityLink = new URL(securityPath, foundationConfig()!.origin).href;
      await queueMail(
        client,
        "phone_change_requested",
        { to: actor.email, link: securityLink },
        new Date(Date.now() + 24 * 60 * 60_000),
        outcome.challengeId,
      );
      await audit(client, actor, {
        type: "phone_verification",
        action: "change_requested",
        id: outcome.challengeId,
        metadata: { maskedPendingPhone: outcome.maskedPhone },
      });

      return outcome;
    },
    { lockIdentity: true },
  );
}

/**
 * Cancels a pending replacement mobile number while keeping the current verified
 * mobile number authoritative and intact.
 */
export async function cancelPhoneChange(headers: Headers): Promise<void> {
  await withActor(
    headers,
    async (client, actor) => {
      await lockUserOtp(client, actor.id);
      await supersedeActiveChallenges(client, actor.id, "verify_phone_change", "invalidated");
      const { rowCount } = await client.query(
        `UPDATE user_contact
            SET pending_phone_e164 = NULL,
                pending_phone_country = NULL,
                pending_phone_requested_at = NULL,
                updated_at = clock_timestamp()
          WHERE user_id = $1 AND pending_phone_e164 IS NOT NULL`,
        [actor.id],
      );
      if (rowCount) {
        await audit(client, actor, {
          type: "phone_verification",
          action: "change_cancelled",
          id: actor.id,
        });
      }
    },
    { lockIdentity: true },
  );
}

/**
 * Verifies a 6-digit OTP code against the user's active challenge.
 *
 * CRITICAL: Returns typed failure results instead of throwing on invalid/expired/exhausted
 * OTPs so PostgreSQL ALWAYS commits incremented attempt counts and terminal state transitions.
 */
export async function verifyPhoneOtp(
  headers: Headers,
  input: { purpose: OtpPurpose; code: string },
  clientIp: string,
): Promise<VerifyOtpOutcome> {
  const env = process.env;
  if (!otpVerificationEnabled(env)) {
    return {
      ok: false,
      status: 503,
      code: "OTP_DELIVERY_DISABLED",
      message: "Mobile verification is currently unavailable in this environment.",
    };
  }
  const secret = env.AUTH_OTP_SECRET!.trim();
  const policy = buildOtpPolicyConfig(env);

  // Enforce aggregate IP brute-force limit before transaction work (auto-committed).
  if (!await allowAuthAttempt("otp-verify-ip-hour", "ip", clientIp, policy.aggregateVerifyAttemptsPerHourPerIp, 3600)) {
    return {
      ok: false,
      status: 429,
      code: "RATE_LIMITED",
      message: "Too many verification attempts. Please wait and try again later.",
    };
  }

  return withActor(
    headers,
    async (client, actor) => {
      const meta = actorSessionMeta(client, actor);
      if (!meta) throw new FoundationError("unauthenticated", "Sign in to continue.");

      // Enforce aggregate per-account verification limit across replacement challenges
      // so requesting new challenges cannot bypass brute-force attempt caps.
      if (
        !await allowAuthAttempt(
          "otp-verify-account-hour",
          "account",
          actor.id,
          policy.aggregateVerifyAttemptsPerHourPerAccount,
          3600,
          client,
        )
      ) {
        return {
          ok: false,
          status: 429,
          code: "RATE_LIMITED",
          message: "Too many verification attempts on this account. Please wait before trying again.",
        };
      }

      await lockUserOtp(client, actor.id);
      const contact = await lockContactRow(client, actor.id);

      const { rows: [challenge] } = await client.query<ChallengeDbRow>(
        `SELECT id, user_id, purpose, phone_e164, phone_country, otp_digest,
                auth_generation, phone_generation, attempts, max_attempts, status,
                resend_available_at, expires_at
           FROM phone_verification_challenge
          WHERE user_id = $1 AND purpose = $2 AND status = 'active'
          FOR UPDATE`,
        [actor.id, input.purpose],
      );

      if (!challenge) {
        return {
          ok: false,
          status: 400,
          code: "CHALLENGE_UNAVAILABLE",
          message: "No active verification code was found. Request a new 6-digit code.",
        };
      }

      const { rows: [clock] } = await client.query<{ now: Date }>("SELECT clock_timestamp() AS now");
      const now = clock!.now;

      if (challenge.expires_at <= now) {
        await client.query(
          `UPDATE phone_verification_challenge SET status = 'expired', updated_at = clock_timestamp() WHERE id = $1`,
          [challenge.id],
        );
        await clearOutboxForChallenges(client, [challenge.id]);
        return {
          ok: false,
          status: 400,
          code: "OTP_EXPIRED",
          message: "This verification code has expired. Request a new 6-digit code.",
        };
      }

      const currentPhoneGen = contact?.phone_verification_generation ?? 0;
      const expectedTargetPhone =
        input.purpose === "verify_account_phone"
          ? contact && !contact.phone_verified_at
            ? contact.phone_e164
            : null
          : contact?.phone_verified_at
            ? contact.pending_phone_e164
            : null;

      if (
        challenge.auth_generation !== meta.generation ||
        challenge.phone_generation !== currentPhoneGen ||
        !expectedTargetPhone ||
        expectedTargetPhone !== challenge.phone_e164
      ) {
        await client.query(
          `UPDATE phone_verification_challenge SET status = 'invalidated', updated_at = clock_timestamp() WHERE id = $1`,
          [challenge.id],
        );
        await clearOutboxForChallenges(client, [challenge.id]);
        return {
          ok: false,
          status: 400,
          code: "CHALLENGE_UNAVAILABLE",
          message: "This verification code is no longer valid. Request a new 6-digit code.",
        };
      }

      // Defensive admin guard on replacement completion.
      if (input.purpose === "verify_phone_change") {
        const restricted = await client.query("SELECT 1 FROM platform_administrator WHERE user_id = $1", [actor.id]);
        if (restricted.rowCount) {
          await client.query(
            `UPDATE phone_verification_challenge SET status = 'invalidated', updated_at = clock_timestamp() WHERE id = $1`,
            [challenge.id],
          );
          await clearOutboxForChallenges(client, [challenge.id]);
          return {
            ok: false,
            status: 403,
            code: "CHALLENGE_UNAVAILABLE",
            message: "Contact support to change an administrator’s verified mobile number.",
          };
        }
      }

      if (challenge.attempts >= challenge.max_attempts) {
        await client.query(
          `UPDATE phone_verification_challenge SET status = 'exhausted', updated_at = clock_timestamp() WHERE id = $1`,
          [challenge.id],
        );
        await clearOutboxForChallenges(client, [challenge.id]);
        return {
          ok: false,
          status: 400,
          code: "OTP_EXHAUSTED",
          message: "Too many incorrect attempts for this code. Request a new 6-digit code.",
          attemptsRemaining: 0,
        };
      }

      const normalizedCode = input.code.trim();
      const matched = verifyOtpDigest(
        {
          challengeId: challenge.id,
          userId: challenge.user_id,
          purpose: challenge.purpose,
          phoneE164: challenge.phone_e164,
          authGeneration: challenge.auth_generation,
          phoneGeneration: challenge.phone_generation,
          otp: normalizedCode,
        },
        challenge.otp_digest,
        secret,
      );

      if (!matched) {
        const nextAttempts = challenge.attempts + 1;
        const exhausted = nextAttempts >= challenge.max_attempts;
        await client.query(
          `UPDATE phone_verification_challenge
              SET attempts = $2,
                  status = CASE WHEN $3 THEN 'exhausted' ELSE 'active' END,
                  updated_at = clock_timestamp()
            WHERE id = $1`,
          [challenge.id, nextAttempts, exhausted],
        );
        if (exhausted) {
          await clearOutboxForChallenges(client, [challenge.id]);
        }
        await audit(client, actor, {
          type: "phone_verification",
          action: "otp_failed",
          id: challenge.id,
          metadata: { purpose: challenge.purpose, attempts: nextAttempts, exhausted: exhausted ? 1 : 0 },
        });
        const attemptsRemaining = Math.max(0, challenge.max_attempts - nextAttempts);
        return {
          ok: false,
          status: 400,
          code: exhausted ? "OTP_EXHAUSTED" : "OTP_INVALID",
          message: exhausted
            ? "Too many incorrect attempts for this code. Request a new 6-digit code."
            : `The verification code is incorrect. ${attemptsRemaining} ${attemptsRemaining === 1 ? "attempt" : "attempts"} remaining.`,
          attemptsRemaining,
        };
      }

      // Serialize concurrent verified-number ownership claims on the canonical E.164 destination.
      await lockPhoneClaim(client, challenge.phone_e164);

      const ownerConflict = await client.query<{ user_id: string }>(
        `SELECT user_id FROM user_contact WHERE phone_e164 = $1 AND phone_verified_at IS NOT NULL AND user_id <> $2 LIMIT 1`,
        [challenge.phone_e164, actor.id],
      );
      if (ownerConflict.rowCount) {
        await client.query(
          `UPDATE phone_verification_challenge SET status = 'invalidated', updated_at = clock_timestamp() WHERE id = $1`,
          [challenge.id],
        );
        await clearOutboxForChallenges(client, [challenge.id]);
        return {
          ok: false,
          status: 409,
          code: "PHONE_UNAVAILABLE",
          message: "This mobile number cannot be verified on this account right now. Check the number or contact Ghumioo support if you need help.",
        };
      }

      // Consume challenge (single-use) and clear simulated outbox payload.
      await client.query(
        `UPDATE phone_verification_challenge
            SET status = 'verified', consumed_at = $2, updated_at = $2
          WHERE id = $1`,
        [challenge.id, now],
      );
      await clearOutboxForChallenges(client, [challenge.id]);

      const maskedPhone = maskPhoneE164(challenge.phone_e164);

      if (input.purpose === "verify_account_phone") {
        await client.query(
          `UPDATE user_contact
              SET phone_verified_at = $2,
                  phone_verification_generation = phone_verification_generation + 1,
                  updated_at = $2
            WHERE user_id = $1`,
          [actor.id, now],
        );
        await audit(client, actor, {
          type: "phone_verification",
          action: "verified",
          id: challenge.id,
          metadata: { purpose: challenge.purpose, maskedPhone },
        });
      } else {
        // Atomic ownership replacement. The AFTER UPDATE trigger on user_contact also
        // reconciles/invalidates any linked or matching supplier_notification_contact row.
        await client.query(
          `UPDATE user_contact
              SET phone_e164 = $2,
                  phone_country = $3,
                  phone_verified_at = $4,
                  phone_verification_generation = phone_verification_generation + 1,
                  phone_provenance = 'account_replacement',
                  pending_phone_e164 = NULL,
                  pending_phone_country = NULL,
                  pending_phone_requested_at = NULL,
                  updated_at = $4
            WHERE user_id = $1`,
          [actor.id, challenge.phone_e164, challenge.phone_country, now],
        );
        // Invalidate any other active challenges and revoke other signed-in sessions.
        await supersedeActiveChallenges(client, actor.id, undefined, "invalidated");
        await client.query(
          `DELETE FROM "session" WHERE "userId" = $1 AND id <> $2`,
          [actor.id, meta.sessionId],
        );
        const securityLink = new URL(securityPath, foundationConfig()!.origin).href;
        await queueMail(
          client,
          "phone_changed",
          { to: actor.email, link: securityLink },
          new Date(now.getTime() + 24 * 60 * 60_000),
        );
        await audit(client, actor, {
          type: "phone_verification",
          action: "replaced",
          id: challenge.id,
          metadata: { purpose: challenge.purpose, maskedPhone },
        });
      }

      return {
        ok: true,
        purpose: input.purpose,
        maskedPhone,
        verifiedAt: now.toISOString(),
      };
    },
    { lockIdentity: true },
  );
}

/**
 * Helper to validate raw phone + country inputs consistently across auth routes.
 */
export function parseRequiredMobileOrThrow(rawPhone: unknown, rawCountry?: string | null): NormalizedMobileNumber {
  const result = parseMobileNumber(rawPhone, rawCountry);
  if (!result.ok) {
    throw new FoundationError("invalid", result.message);
  }
  return result.value;
}
