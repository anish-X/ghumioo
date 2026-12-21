import "server-only";
import type { PoolClient } from "pg";
import type { ContactVerificationStatus } from "@/features/accounts/otp-policy";
import { maskPhoneE164 } from "@/features/accounts/phone";
import { FoundationError, type Actor } from "./authorization";

export const VERIFIED_CONTACT_REQUIRED_MESSAGE =
  "Verify both your email address and mobile number before completing this action.";

export type AccountContactSummary = {
  emailVerified: boolean;
  phoneStatus: ContactVerificationStatus;
  phoneVerified: boolean;
  phoneMasked: string | null;
  phoneCountry: string | null;
  phoneVerifiedAt: Date | null;
  phoneVerificationGeneration: number;
  pendingPhoneMasked: string | null;
  pendingPhoneRequestedAt: Date | null;
};

type ContactRow = {
  email_verified: boolean;
  user_status: string;
  phone_e164: string | null;
  phone_country: string | null;
  phone_verified_at: Date | null;
  phone_verification_generation: number | null;
  pending_phone_e164: string | null;
  pending_phone_requested_at: Date | null;
};

/**
 * Reads live personal contact verification state from `"user"` + `user_contact`.
 * Never trusts stale session claims; optionally locks `FOR SHARE` / `FOR UPDATE`
 * inside the authoritative transaction.
 */
export async function readContactVerificationState(
  client: PoolClient,
  userId: string,
  lock: "none" | "share" | "update" = "none",
): Promise<AccountContactSummary> {
  const lockSql =
    lock === "update"
      ? "FOR UPDATE OF u"
      : lock === "share"
        ? "FOR SHARE OF u"
        : "";
  const { rows: [row] } = await client.query<ContactRow>(
    `SELECT u."emailVerified" AS email_verified,
            u.status AS user_status,
            uc.phone_e164,
            uc.phone_country,
            uc.phone_verified_at,
            uc.phone_verification_generation,
            uc.pending_phone_e164,
            uc.pending_phone_requested_at
       FROM "user" u
       LEFT JOIN user_contact uc ON uc.user_id = u.id
      WHERE u.id = $1
      ${lockSql}`,
    [userId],
  );

  if (!row) {
    throw new FoundationError("unauthenticated", "Sign in to continue.");
  }

  // When a `user_contact` row exists and transactional locking was requested,
  // lock the `user_contact` row explicitly so concurrent contact replacement or
  // revocation serializes cleanly against high-impact mutations.
  if (lock !== "none" && row.phone_e164 !== null) {
    await client.query(
      `SELECT 1 FROM user_contact WHERE user_id = $1 ${lock === "update" ? "FOR UPDATE" : "FOR SHARE"}`,
      [userId],
    );
  }

  const emailVerified = row.user_status === "active" && row.email_verified === true;
  const phoneVerified = Boolean(row.phone_e164 && row.phone_verified_at);
  const phoneStatus: ContactVerificationStatus =
    phoneVerified && row.pending_phone_e164
      ? "pending_replacement"
      : phoneVerified
        ? "verified"
        : row.phone_e164
          ? "unverified"
          : "missing";

  return {
    emailVerified,
    phoneStatus,
    phoneVerified,
    phoneMasked: row.phone_e164 ? maskPhoneE164(row.phone_e164) : null,
    phoneCountry: row.phone_country,
    phoneVerifiedAt: row.phone_verified_at,
    phoneVerificationGeneration: row.phone_verification_generation ?? 0,
    pendingPhoneMasked: row.pending_phone_e164 ? maskPhoneE164(row.pending_phone_e164) : null,
    pendingPhoneRequestedAt: row.pending_phone_requested_at,
  };
}

/**
 * Authoritative transactional verified-contact eligibility guard for high-impact
 * marketplace mutations.
 *
 * Acquires `FOR SHARE` on both `"user"` and `user_contact` inside the active
 * transaction (re-reading live database state rather than session claims) so
 * concurrent contact revocation or replacement cannot slip past a mutation.
 */
export async function requireVerifiedContacts(
  client: PoolClient,
  actor: Pick<Actor, "id">,
): Promise<{
  phoneE164: string;
  phoneVerifiedAt: Date;
  phoneVerificationGeneration: number;
}> {
  // Serialize against concurrent phone contact mutations on this account.
  const { rows: [row] } = await client.query<{
    status: string;
    email_verified: boolean;
    phone_e164: string | null;
    phone_verified_at: Date | null;
    phone_verification_generation: number | null;
  }>(
    `SELECT u.status,
            u."emailVerified" AS email_verified,
            uc.phone_e164,
            uc.phone_verified_at,
            uc.phone_verification_generation
       FROM "user" u
       LEFT JOIN user_contact uc ON uc.user_id = u.id
      WHERE u.id = $1
      FOR SHARE OF u`,
    [actor.id],
  );

  if (!row || row.status !== "active" || !row.email_verified) {
    throw new FoundationError("unauthenticated", "Sign in to continue.");
  }

  // Re-lock `user_contact` explicitly (`LEFT JOIN ... FOR SHARE OF uc` is disallowed by PostgreSQL).
  const { rows: [contact] } = await client.query<{
    phone_e164: string | null;
    phone_verified_at: Date | null;
    phone_verification_generation: number;
  }>(
    `SELECT phone_e164, phone_verified_at, phone_verification_generation
       FROM user_contact
      WHERE user_id = $1
      FOR SHARE`,
    [actor.id],
  );

  if (!contact?.phone_e164 || !contact.phone_verified_at) {
    throw new FoundationError(
      "contact_verification_required",
      VERIFIED_CONTACT_REQUIRED_MESSAGE,
    );
  }

  return {
    phoneE164: contact.phone_e164,
    phoneVerifiedAt: contact.phone_verified_at,
    phoneVerificationGeneration: contact.phone_verification_generation,
  };
}
