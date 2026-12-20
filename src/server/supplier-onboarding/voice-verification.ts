import "server-only";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type { PoolClient } from "pg";
import { z } from "zod";
import { FoundationError, requirePlatformAccess, requireUnconflictedOperator, withActor } from "@/server/auth/authorization";
import { allowAuthAttempt } from "@/server/auth/limiter";
import { generateNumericOtp } from "@/server/auth/otp-crypto";
import { lockPhoneClaim, lockUserOtp } from "@/server/auth/phone-verification";
import { authKey } from "@/server/auth/protected-data";
import { audit } from "@/server/database/audit";
import { supplierVoicePilotApplication } from "./config";

const purpose = "verify_supplier_voice";
const attemptsPerChallenge = 5;
const proofInput = z.object({ challenge: z.uuid(), code: z.string().trim().regex(/^\d{8}$/), called: z.literal("on") });

type Applicant = { id: string; generation: number; draftCreatedAt: Date };
type Contact = { phone: string; country: string | null; generation: number };
type Challenge = { id: string; digest: Buffer; attempts: number; maxAttempts: number };

function unavailable() {
  return new FoundationError("missing", "Supplier voice verification is unavailable.");
}

async function pilotApplicant(client: PoolClient, applicationId: string, ownAccount?: string) {
  const { rows: [applicant] } = await client.query<Applicant>(
    `SELECT u.id, u.decision_auth_generation AS generation, a.created_at AS "draftCreatedAt"
       FROM supplier_application a JOIN "user" u ON u.id = a.applicant_id
      WHERE a.id = $1 AND a.status IN ('draft', 'action_required')
        AND ($2::text IS NULL OR a.applicant_id = $2)
        AND u.status = 'active' AND u."emailVerified"
        AND NOT EXISTS (SELECT 1 FROM platform_administrator p WHERE p.user_id = u.id)
      FOR SHARE OF u, a`, [applicationId, ownAccount ?? null],
  );
  return applicant ?? null;
}

async function unverifiedContact(client: PoolClient, id: string) {
  const { rows: [contact] } = await client.query<Contact>(
    `SELECT phone_e164 AS phone, phone_country AS country, phone_verification_generation AS generation
       FROM user_contact WHERE user_id = $1 AND phone_e164 IS NOT NULL
        AND phone_verified_at IS NULL AND pending_phone_e164 IS NULL
      FOR SHARE`, [id],
  );
  return contact ?? null;
}

function codeDigest(applicationId: string, applicant: Applicant, contact: Contact, id: string, code: string) {
  return createHmac("sha256", authKey("supplier-voice-proof"))
    .update(JSON.stringify([id, applicationId, applicant.id, applicant.generation, contact.phone, contact.generation, code]))
    .digest();
}

export function requestSupplierVoiceCode(headers: Headers, applicationId: string) {
  return withActor(headers, async (client, actor) => {
    if (supplierVoicePilotApplication() !== applicationId) throw unavailable();
    const applicant = await pilotApplicant(client, applicationId, actor.id);
    if (!applicant) throw unavailable();
    await lockUserOtp(client, actor.id);
    const contact = await unverifiedContact(client, actor.id);
    if (!contact) throw unavailable();
    const { rowCount } = await client.query(
      `SELECT 1 FROM phone_verification_challenge WHERE user_id = $1 AND purpose = $2
        AND status = 'active' AND resend_available_at > clock_timestamp()`, [actor.id, purpose],
    );
    if (rowCount || !await allowAuthAttempt("supplier-voice-issue", "account", actor.id, 3, 3600, client)) {
      throw new FoundationError("limited", "Wait before requesting another call code.");
    }
    await client.query(
      `UPDATE phone_verification_challenge SET status = 'superseded', updated_at = clock_timestamp()
        WHERE user_id = $1 AND purpose = $2 AND status = 'active'`, [actor.id, purpose],
    );
    const id = randomUUID();
    const code = generateNumericOtp(8);
    await client.query(
      `INSERT INTO phone_verification_challenge
        (id, user_id, purpose, phone_e164, phone_country, otp_digest, auth_generation, phone_generation,
         max_attempts, resend_available_at, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now() + interval '1 minute', now() + interval '5 minutes')`,
      [id, actor.id, purpose, contact.phone, contact.country, codeDigest(applicationId, applicant, contact, id, code),
        applicant.generation, contact.generation, attemptsPerChallenge],
    );
    await audit(client, actor, { type: "phone_verification", action: "voice_requested", id, metadata: { applicationId } });
    return code;
  }, { lockIdentity: true });
}

async function activeProof(client: PoolClient, applicant: Applicant, contact: Contact, id: string | null) {
  const { rows: [challenge] } = await client.query<Challenge>(
    `SELECT id, otp_digest AS digest, attempts, max_attempts AS "maxAttempts" FROM phone_verification_challenge
      WHERE user_id = $1 AND purpose = $2 AND phone_e164 = $3 AND auth_generation = $4
        AND phone_generation = $5 AND created_at >= $6 AND ($7::uuid IS NULL OR id = $7)
        AND status = 'active' AND attempts < max_attempts AND expires_at > clock_timestamp()`,
    [applicant.id, purpose, contact.phone, applicant.generation, contact.generation, applicant.draftCreatedAt, id],
  );
  return challenge ?? null;
}

export function readSupplierVoiceCall(headers: Headers) {
  return withActor(headers, async (client, actor) => {
    const applicationId = supplierVoicePilotApplication();
    if (!applicationId) throw unavailable();
    await requirePlatformAccess(client, actor, { assurance: "recent", factor: "webauthn" });
    await requireUnconflictedOperator(client, actor);
    const applicant = await pilotApplicant(client, applicationId);
    if (!applicant || applicant.id === actor.id) return null;
    const contact = await unverifiedContact(client, applicant.id);
    if (!contact) {
      const { rowCount } = await client.query(
        "SELECT 1 FROM user_contact WHERE user_id = $1 AND phone_verified_at IS NOT NULL", [applicant.id],
      );
      return rowCount ? { state: "verified" as const } : null;
    }
    const challenge = await activeProof(client, applicant, contact, null);
    return challenge && { state: "pending" as const, id: challenge.id, phone: contact.phone };
  });
}

export function confirmSupplierVoiceCall(headers: Headers, input: unknown) {
  return withActor(headers, async (client, actor) => {
    const applicationId = supplierVoicePilotApplication();
    if (!applicationId) throw unavailable();
    await requirePlatformAccess(client, actor, { assurance: "recent", factor: "webauthn" });
    await requireUnconflictedOperator(client, actor);
    const proof = proofInput.safeParse(input);
    if (!proof.success) throw new FoundationError("invalid", "Confirm the outbound call and enter the eight-digit code.");
    const applicant = await pilotApplicant(client, applicationId);
    if (!applicant || applicant.id === actor.id) throw unavailable();
    await lockUserOtp(client, applicant.id);
    const contact = await unverifiedContact(client, applicant.id);
    if (!contact) throw unavailable();
    const challenge = await activeProof(client, applicant, contact, proof.data.challenge);
    if (!challenge) throw unavailable();
    const digest = codeDigest(applicationId, applicant, contact, challenge.id, proof.data.code);
    const matches = timingSafeEqual(digest, challenge.digest);
    const nextAttempts = challenge.attempts + 1;
    const metadata = { applicationId, attempt: nextAttempts };
    if (!matches) {
      const exhausted = nextAttempts === challenge.maxAttempts;
      const wrong = await client.query(
        `UPDATE phone_verification_challenge SET attempts = $2, status = $3, updated_at = clock_timestamp()
          WHERE id = $1 AND status = 'active' AND expires_at > clock_timestamp()`,
        [challenge.id, nextAttempts, exhausted ? "exhausted" : "active"],
      );
      if (!wrong.rowCount) throw unavailable();
      await audit(client, actor, { type: "phone_verification", action: "voice_failed", id: challenge.id, metadata });
      return exhausted ? "This code has no attempts left. Ask the supplier to request a new code." : "The code is incorrect.";
    }
    await lockPhoneClaim(client, contact.phone);
    const { rowCount: claimed } = await client.query(
      "SELECT 1 FROM user_contact WHERE phone_e164 = $1 AND phone_verified_at IS NOT NULL LIMIT 1", [contact.phone],
    );
    if (claimed) {
      await client.query(
        "UPDATE phone_verification_challenge SET status = 'invalidated', updated_at = clock_timestamp() WHERE id = $1", [challenge.id],
      );
      await audit(client, actor, {
        type: "phone_verification", action: "voice_failed", id: challenge.id, metadata: { ...metadata, reason: "unavailable" },
      });
      return "This mobile number cannot be verified for this application.";
    }
    const consumed = await client.query(
      `UPDATE phone_verification_challenge SET status = 'verified', consumed_at = clock_timestamp(), updated_at = clock_timestamp()
        WHERE id = $1 AND status = 'active' AND expires_at > clock_timestamp()`, [challenge.id],
    );
    if (!consumed.rowCount) throw unavailable();
    await client.query(
      `UPDATE user_contact SET phone_verified_at = clock_timestamp(),
         phone_verification_generation = phone_verification_generation + 1, updated_at = clock_timestamp()
        WHERE user_id = $1`, [applicant.id],
    );
    await audit(client, actor, { type: "phone_verification", action: "voice_verified", id: challenge.id, metadata });
    return null;
  });
}
