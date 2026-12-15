import "server-only";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import type { OtpPurpose } from "@/features/accounts/otp-policy";
import { transaction } from "@/server/database/connection";
import { computeDestinationDigest, verifyOtpDigest } from "../otp-crypto";
import { buildAakashOtpRequest, dispatchAakashMock, type AakashMockExchange, type AakashMockResult } from "./aakash";
import { authorizeLocalOtpWorker, isLocalOtpMockDestination, openOtpDispatchPayload, type OtpMockProvider } from "./local";
import { buildSparrowOtpMockRequest, dispatchSparrowMock, type SparrowMockExchange, type SparrowMockResult } from "./sparrow";

type MockFixture = AakashMockExchange | { sparrow: SparrowMockExchange };
type MockResult = AakashMockResult | SparrowMockResult;

type Claim = { id: string; fence: string; challenge_id: string; user_id: string };
type CancelReason = "expired" | "stale_identity" | "invalid_payload" | "recipient_not_authorized" | "budget_exhausted";

const batchSize = 20;

async function recoverDispatches() {
  return transaction(async client => {
    const settled = await client.query(
      `WITH ready AS (
         SELECT j.id, r.outcome, r.code
           FROM phone_otp_dispatch_job j JOIN phone_otp_dispatch_receipt r ON r.job_id = j.id AND r.fence = j.fence
          WHERE j.state = 'admitted' OR (j.state = 'ambiguous' AND j.reason = 'claim_lost')
          ORDER BY j.admitted_at, j.id LIMIT $1 FOR UPDATE OF j SKIP LOCKED
       )
       UPDATE phone_otp_dispatch_job j SET state = ready.outcome, reason = ready.code, lease_until = NULL
         FROM ready WHERE j.id = ready.id`, [batchSize],
    );
    const expired = await client.query(
      `WITH due AS (
         SELECT id, expires_at <= clock_timestamp() AS expired
           FROM phone_otp_dispatch_job
          WHERE state IN ('queued', 'claimed') AND (expires_at <= clock_timestamp() OR lease_until <= clock_timestamp())
          ORDER BY expires_at, id LIMIT $1 FOR UPDATE SKIP LOCKED
       )
       UPDATE phone_otp_dispatch_job j
          SET state = CASE WHEN due.expired THEN 'canceled' ELSE 'queued' END,
              reason = CASE WHEN due.expired THEN 'expired' END,
              encrypted_payload = CASE WHEN due.expired THEN NULL ELSE j.encrypted_payload END,
              fence = NULL, lease_until = NULL
         FROM due WHERE j.id = due.id`, [batchSize],
    );
    const quarantined = await client.query(
      `WITH uncertain AS (
         SELECT j.id FROM phone_otp_dispatch_job j
          WHERE j.state = 'admitted' AND j.lease_until <= clock_timestamp()
            AND NOT EXISTS (SELECT 1 FROM phone_otp_dispatch_receipt r WHERE r.job_id = j.id)
          ORDER BY j.lease_until, j.id LIMIT $1 FOR UPDATE OF j SKIP LOCKED
       )
       UPDATE phone_otp_dispatch_job j SET state = 'ambiguous', reason = 'claim_lost', lease_until = NULL
         FROM uncertain WHERE j.id = uncertain.id`, [batchSize],
    );
    return { settled: settled.rowCount ?? 0, recovered: expired.rowCount ?? 0, quarantined: quarantined.rowCount ?? 0 };
  });
}

export async function claimLocalOtpDispatch(credential: string | undefined) {
  const { provider } = authorizeLocalOtpWorker(credential);
  return transaction(async client => {
    const { rows: [claim] } = await client.query<Claim>(
      `WITH next AS (
         SELECT j.id, c.user_id FROM phone_otp_dispatch_job j
           JOIN phone_verification_challenge c ON c.id = j.challenge_id
          WHERE j.mock_provider = $2 AND j.state = 'queued' AND j.expires_at > clock_timestamp()
            AND EXISTS (SELECT 1 FROM phone_otp_mock_control
              WHERE singleton AND NOT paused AND active_from <= clock_timestamp() AND expires_at > clock_timestamp())
          ORDER BY j.expires_at, j.id LIMIT 1 FOR UPDATE OF j SKIP LOCKED
       )
       UPDATE phone_otp_dispatch_job j
          SET state = 'claimed', fence = $1, lease_until = clock_timestamp() + interval '30 seconds'
         FROM next WHERE j.id = next.id RETURNING j.id, j.fence, j.challenge_id, next.user_id`,
      [randomUUID(), provider],
    );
    return claim ?? null;
  });
}

async function cancelClaim(client: PoolClient, claim: Claim, reason: CancelReason | null) {
  await client.query(
    `UPDATE phone_otp_dispatch_job SET state = CASE WHEN $3::text IS NULL THEN 'queued' ELSE 'canceled' END,
       reason = $3, encrypted_payload = CASE WHEN $3::text IS NULL THEN encrypted_payload END, fence = NULL, lease_until = NULL
      WHERE id = $1 AND fence = $2 AND state = 'claimed' AND lease_until > clock_timestamp()`,
    [claim.id, claim.fence, reason],
  );
  return null;
}

async function admitOtpDispatch(
  claim: Claim, config: ReturnType<typeof authorizeLocalOtpWorker>, fixture?: MockFixture,
) {
  return transaction(async client => {
    // Match the account flow's identity, contact, challenge and job lock order.
    const { rows: [identity] } = await client.query<{ decision_auth_generation: number }>(
      `SELECT decision_auth_generation FROM "user" WHERE id = $1 AND "emailVerified" AND status = 'active' FOR SHARE`,
      [claim.user_id],
    );
    const { rows: [contact] } = await client.query<{
      phone_e164: string | null; phone_verified_at: Date | null; pending_phone_e164: string | null;
      phone_verification_generation: number;
    }>(
      `SELECT phone_e164, phone_verified_at, pending_phone_e164, phone_verification_generation
         FROM user_contact WHERE user_id = $1 FOR SHARE`, [claim.user_id],
    );
    const { rows: [challenge] } = await client.query<{
      purpose: OtpPurpose; phone_e164: string; auth_generation: number; phone_generation: number; otp_digest: Buffer;
      status: string; expires_at: Date; expired: boolean;
    }>(
      `SELECT purpose, phone_e164, auth_generation, phone_generation, otp_digest, status, expires_at,
              expires_at <= clock_timestamp() AS expired
         FROM phone_verification_challenge WHERE id = $1 AND user_id = $2 FOR SHARE`,
      [claim.challenge_id, claim.user_id],
    );
    const { rows: [job] } = await client.query<{
      purpose: OtpPurpose; encrypted_payload: Buffer; template_id: string; template_version: number;
      max_segments: number; expires_at: Date; account_key: Buffer; recipient_key: Buffer;
    }>(
      `SELECT purpose, encrypted_payload, template_id, template_version, max_segments, expires_at, account_key, recipient_key
         FROM phone_otp_dispatch_job WHERE id = $1 AND fence = $2 AND challenge_id = $3
          AND mock_provider = $4 AND state = 'claimed' AND lease_until > clock_timestamp() FOR UPDATE`,
      [claim.id, claim.fence, claim.challenge_id, config.provider],
    );
    if (!job) return null;
    if (challenge?.expired) return cancelClaim(client, claim, "expired");
    const recipient = challenge?.purpose === "verify_phone_change"
      ? (contact?.phone_verified_at ? contact.pending_phone_e164 : null)
      : (!contact?.phone_verified_at ? contact?.phone_e164 : null);
    if (!identity || !challenge || challenge.status !== "active" || challenge.purpose !== job.purpose ||
        identity.decision_auth_generation !== challenge.auth_generation ||
        contact?.phone_verification_generation !== challenge.phone_generation ||
        challenge.expires_at.getTime() !== job.expires_at.getTime() || !recipient || recipient !== challenge.phone_e164) {
      return cancelClaim(client, claim, "stale_identity");
    }
    if (!isLocalOtpMockDestination(recipient) ||
        !job.account_key.equals(computeDestinationDigest("account:" + claim.user_id, config.digestSecret)) ||
        !job.recipient_key.equals(computeDestinationDigest(recipient, config.digestSecret))) {
      return cancelClaim(client, claim, "recipient_not_authorized");
    }
    const unavailable = await client.query(
      `SELECT 1 FROM user_contact WHERE phone_e164 = $1 AND phone_verified_at IS NOT NULL AND user_id <> $2
       UNION ALL SELECT 1 FROM platform_administrator WHERE user_id = $2 AND $3 = 'verify_phone_change' LIMIT 1`,
      [recipient, claim.user_id, job.purpose],
    );
    if (unavailable.rowCount) return cancelClaim(client, claim, "recipient_not_authorized");

    // Serialization holds across all accounts and across concurrent operator pause/balance updates.
    const { rows: [control] } = await client.query<{ active: boolean; allowed: boolean }>(
      `SELECT NOT paused AND active_from <= clock_timestamp() AND clock_timestamp() < expires_at
                AND balance_observed_at <= clock_timestamp() AS active,
              $1 = ANY(recipient_allowlist) AS allowed
         FROM lock_phone_otp_mock_control()`, [recipient],
    );
    if (!control?.active) return cancelClaim(client, claim, null);
    if (control.allowed !== true) return cancelClaim(client, claim, "recipient_not_authorized");

    let dispatch: () => MockResult;
    try {
      const binding = { id: claim.id, challengeId: claim.challenge_id, userId: claim.user_id, purpose: job.purpose, phoneE164: recipient };
      const otp = openOtpDispatchPayload(binding, job.encrypted_payload, config.encryptionSecret, config.provider);
      if (!verifyOtpDigest({ ...binding, authGeneration: challenge.auth_generation, phoneGeneration: challenge.phone_generation, otp },
        challenge.otp_digest, config.digestSecret)) return cancelClaim(client, claim, "invalid_payload");
      const template = { id: job.template_id, version: job.template_version };
      if (config.provider === "sparrow") {
        const request = buildSparrowOtpMockRequest(recipient, otp, template, job.max_segments);
        dispatch = () => dispatchSparrowMock(request, fixture && "sparrow" in fixture ? fixture.sparrow : undefined);
      } else {
        const request = buildAakashOtpRequest(recipient, otp, template, job.max_segments);
        dispatch = () => dispatchAakashMock(request, fixture && "kind" in fixture ? fixture : undefined);
      }
    } catch {
      return cancelClaim(client, claim, "invalid_payload");
    }

    const { rows: [admitted] } = await client.query<{ deadline: Date }>(
      `WITH usage AS (
         SELECT count(*) AS attempts, coalesce(sum(reserved_segments), 0) AS segments,
                coalesce(sum(reserved_paisa), 0) AS paisa,
                count(*) FILTER (WHERE account_key = $3) AS account_attempts,
                count(*) FILTER (WHERE recipient_key = $4) AS recipient_attempts
           FROM phone_otp_dispatch_job WHERE admitted_at IS NOT NULL
       )
       UPDATE phone_otp_dispatch_job j SET state = 'admitted', admitted_at = clock_timestamp(),
              lease_until = clock_timestamp() + interval '30 seconds', encrypted_payload = NULL,
              reserved_segments = j.max_segments, reserved_paisa = j.max_segments * c.paisa_per_segment
         FROM usage, phone_otp_mock_control c
        WHERE j.id = $1 AND j.fence = $2 AND j.state = 'claimed' AND j.lease_until > clock_timestamp()
          AND j.expires_at > clock_timestamp() AND c.expires_at > clock_timestamp() AND NOT c.paused
          AND usage.attempts < c.attempt_cap AND usage.account_attempts < c.account_attempt_cap
          AND usage.recipient_attempts < c.recipient_attempt_cap
          AND usage.segments + j.max_segments <= least(c.segment_cap, c.reconciled_segment_ceiling)
          AND usage.paisa + j.max_segments * c.paisa_per_segment <= c.monetary_cap_paisa
       RETURNING least(j.lease_until, j.expires_at, c.expires_at) AS deadline`,
      [claim.id, claim.fence, job.account_key, job.recipient_key],
    );
    if (!admitted) {
      const { rows: [clock] } = await client.query<{ now: Date }>("SELECT clock_timestamp() AS now");
      return cancelClaim(client, claim, job.expires_at <= clock!.now ? "expired" : "budget_exhausted");
    }
    return { dispatch, deadline: admitted.deadline };
  });
}

async function storeReceipt(claim: Claim, provider: OtpMockProvider, result: MockResult) {
  const evidence = result.status === "accepted" && "messageId" in result ? result : null;
  return transaction(async client => {
    // A receipt is allowed only for the original live admission fence. It is immutable after this commit.
    const { rowCount } = await client.query(
      `WITH fenced AS (
         SELECT id, fence, lease_until FROM phone_otp_dispatch_job WHERE id = $1 AND fence = $2
            AND mock_provider = $8 AND state = 'admitted' AND lease_until > clock_timestamp() FOR UPDATE
       )
       INSERT INTO phone_otp_dispatch_receipt (job_id, fence, outcome, code, provider_message_id, reported_credits, network, mock_provider)
       SELECT id, fence, $3, $4, $5, $6, $7, $8 FROM fenced WHERE lease_until > clock_timestamp()
       ON CONFLICT DO NOTHING`,
      [claim.id, claim.fence, result.status, result.code, evidence?.messageId ?? null,
        evidence?.reportedCredits ?? null, evidence?.network ?? null, provider],
    );
    return rowCount === 1;
  });
}

export async function dispatchLocalOtpClaim(credential: string | undefined, claim: Claim, fixture?: MockFixture) {
  const config = authorizeLocalOtpWorker(credential);
  if (fixture && ("sparrow" in fixture) !== (config.provider === "sparrow")) {
    throw new Error("OTP fixture does not match the authorized mock provider.");
  }
  const admitted = await admitOtpDispatch(claim, config, fixture);
  if (!admitted || admitted.deadline.getTime() <= Date.now()) return false;
  // The committed admission authorizes this attempt even if the owner pauses while it is in flight.
  return storeReceipt(claim, config.provider, admitted.dispatch());
}

export async function runLocalOtpDispatch(credential: string | undefined, fixture?: MockFixture) {
  authorizeLocalOtpWorker(credential);
  const start = await recoverDispatches();
  let claimed = 0;
  let receipts = 0;
  for (let i = 0; i < batchSize; i++) {
    const claim = await claimLocalOtpDispatch(credential);
    if (!claim) break;
    claimed++;
    if (await dispatchLocalOtpClaim(credential, claim, fixture)) receipts++;
  }
  const end = await recoverDispatches();
  return {
    claimed, receipts, settled: start.settled + end.settled,
    recovered: start.recovered + end.recovered, quarantined: start.quarantined + end.quarantined,
  };
}
