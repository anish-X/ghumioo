import "server-only";
import type { Pool, PoolClient } from "pg";
import { evaluateOtpSimulationGate, type OtpPurpose } from "@/features/accounts/otp-policy";
import { isSimulatedOtpFixtureDestination } from "@/features/accounts/phone";
import { foundationConfig } from "@/server/database/environment";
import {
  computeDestinationDigest,
  sealSimulatedOtpPayload,
  unsealSimulatedOtpPayload,
} from "./otp-crypto";

// STAGE 1 GUARANTEE: This module intentionally imports NO network clients,
// NO fetch/http/https, and NO Sparrow SMS or external provider SDKs.

export type SimulatedOtpFault = "none" | "provider_unavailable" | "timeout";

export type SimulatedOtpDispatchInput = {
  challengeId: string;
  userId: string;
  purpose: OtpPurpose;
  phoneE164: string;
  otp: string;
  createdAt: Date;
  expiresAt: Date;
};

export type SimulatedOtpDispatchResult =
  | { ok: true; simulated: true; providerName: "simulated-sparrow-otp" }
  | { ok: false; code: "OTP_DELIVERY_DISABLED" | "DESTINATION_NOT_ALLOWLISTED" | "OTP_DELIVERY_FAILED"; reason: string };

let nextInjectedFault: SimulatedOtpFault = "none";

/**
 * Deterministic test-only fault injection hook for Stage 1 automated tests.
 * Never activates outside isolated local test simulation gates.
 */
export function setSimulatedOtpFaultForTest(fault: SimulatedOtpFault) {
  nextInjectedFault = fault;
}

export function getOtpSecretOrThrow(env: NodeJS.ProcessEnv = process.env): string {
  const gate = evaluateOtpSimulationGate(env, foundationConfig());
  if (!gate.allowed) {
    throw new Error(`Simulated OTP gate closed: ${gate.reason}`);
  }
  return env.AUTH_OTP_SECRET!.trim();
}

/**
 * Stage 1 local-only simulated SMS OTP adapter.
 * Writes an AES-256-GCM encrypted payload to the isolated `_test`-only
 * `phone_otp_sim_outbox` table. Guarantees zero real network or SMS delivery.
 */
export async function dispatchSimulatedOtp(
  client: PoolClient,
  input: SimulatedOtpDispatchInput,
  env: NodeJS.ProcessEnv = process.env,
): Promise<SimulatedOtpDispatchResult> {
  const gate = evaluateOtpSimulationGate(env, foundationConfig());
  if (!gate.allowed) {
    return { ok: false, code: "OTP_DELIVERY_DISABLED", reason: gate.reason };
  }

  if (!isSimulatedOtpFixtureDestination(input.phoneE164, env.GHUMIOO_OTP_SIM_ALLOWLIST)) {
    return {
      ok: false,
      code: "DESTINATION_NOT_ALLOWLISTED",
      reason: "stage1_fixture_allowlist_required",
    };
  }

  const fault = nextInjectedFault;
  nextInjectedFault = "none";
  if (fault === "provider_unavailable" || fault === "timeout") {
    return { ok: false, code: "OTP_DELIVERY_FAILED", reason: `simulated_${fault}` };
  }

  const secret = env.AUTH_OTP_SECRET!.trim();
  const destinationDigest = computeDestinationDigest(input.phoneE164, secret);
  const encryptedPayload = sealSimulatedOtpPayload(
    input.challengeId,
    {
      otp: input.otp,
      phoneE164: input.phoneE164,
      purpose: input.purpose,
      issuedAt: input.createdAt.toISOString(),
    },
    secret,
  );

  await client.query(
    `INSERT INTO phone_otp_sim_outbox
       (challenge_id, user_id, purpose, destination_digest, delivery_mode, simulated, provider_name, encrypted_payload, created_at, expires_at)
     VALUES ($1, $2, $3, $4, 'local_simulated', true, 'simulated-sparrow-otp', $5, $6, $7)`,
    [
      input.challengeId,
      input.userId,
      input.purpose,
      destinationDigest,
      encryptedPayload,
      input.createdAt,
      input.expiresAt,
    ],
  );

  return { ok: true, simulated: true, providerName: "simulated-sparrow-otp" };
}

/**
 * Isolated test/walkthrough inspection helper. Fails closed unless the full
 * Stage 1 simulated OTP gate passes (loopback, `_test` DB, `AUTH_LOCAL_TEST_MODE=true`,
 * `GHUMIOO_OTP_LOCAL_SIMULATION=true`, independent `AUTH_OTP_SECRET`, zero live provider env).
 * Never exposed through any public HTTP endpoint.
 */
export async function readLatestSimulatedOtpForTest(
  db: Pool | PoolClient,
  filter: { userId?: string; email?: string; purpose?: OtpPurpose },
  env: NodeJS.ProcessEnv = process.env,
): Promise<{
  challengeId: string;
  userId: string;
  purpose: OtpPurpose;
  phoneE164: string;
  otp: string;
  createdAt: Date;
  expiresAt: Date;
} | null> {
  const gate = evaluateOtpSimulationGate(env, foundationConfig());
  if (!gate.allowed) {
    throw new Error(`Simulated OTP test sink is unavailable: ${gate.reason}`);
  }
  const secret = env.AUTH_OTP_SECRET!.trim();

  const { rows: [row] } = await db.query<{
    challenge_id: string;
    user_id: string;
    purpose: OtpPurpose;
    encrypted_payload: string | null;
    created_at: Date;
    expires_at: Date;
  }>(
    `SELECT o.challenge_id, o.user_id, o.purpose, o.encrypted_payload, o.created_at, o.expires_at
       FROM phone_otp_sim_outbox o
       JOIN phone_verification_challenge c ON c.id = o.challenge_id
       JOIN "user" u ON u.id = o.user_id
      WHERE o.simulated = true
        AND o.delivery_mode = 'local_simulated'
        AND o.encrypted_payload IS NOT NULL
        AND c.status = 'active'
        AND ($1::text IS NULL OR o.user_id = $1)
        AND ($2::text IS NULL OR u.email = lower($2))
        AND ($3::text IS NULL OR o.purpose = $3)
      ORDER BY o.created_at DESC
      LIMIT 1`,
    [filter.userId ?? null, filter.email ?? null, filter.purpose ?? null],
  );

  if (!row?.encrypted_payload) return null;
  const unsealed = unsealSimulatedOtpPayload(row.challenge_id, row.encrypted_payload, secret);
  return {
    challengeId: row.challenge_id,
    userId: row.user_id,
    purpose: row.purpose,
    phoneE164: unsealed.phoneE164,
    otp: unsealed.otp,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
  };
}
