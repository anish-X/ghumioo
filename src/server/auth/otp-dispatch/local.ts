import "server-only";
import { createCipheriv, createDecipheriv, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import type { PoolClient } from "pg";
import { buildOtpPolicyConfig, evaluateOtpSimulationGate, type OtpPurpose } from "@/features/accounts/otp-policy";
import { isSimulatedOtpFixtureDestination } from "@/features/accounts/phone";
import { foundationConfig } from "@/server/database/environment";
import { computeDestinationDigest, deriveOtpSubkey } from "../otp-crypto";
import { domesticNepalMobile, mobileOtpTemplate } from "./template";
import { otpExecutionMode } from "./execution";

export type OtpMockProvider = "aakash" | "sparrow";

const secretPattern = /^[a-f0-9]{64}$/i;

export function localOtpDispatchConfig() {
  const env = process.env;
  if (otpExecutionMode(env) !== "local-fixture") return null;
  const sparrow = env.GHUMIOO_OTP_SPARROW_MOCK === "true";
  const config = foundationConfig();
  if (!evaluateOtpSimulationGate(env, config).allowed || !config ||
      !["postgres:", "postgresql:"].includes(config.database.protocol) || !config.database.username ||
      config.database.search || config.database.hash || buildOtpPolicyConfig(env).ttlSeconds !== 300) return null;
  const encryptionSecret = env.AUTH_OTP_DISPATCH_KEY?.trim();
  if (!encryptionSecret || !secretPattern.test(encryptionSecret) ||
      [env.AUTH_OTP_SECRET, env.BETTER_AUTH_SECRET, env.AUTH_MAIL_KEY, env.AUTH_OTP_DISPATCH_WORKER_SECRET]
        .some(secret => secret?.trim().toLowerCase() === encryptionSecret.toLowerCase())) return null;
  const provider: OtpMockProvider = sparrow ? "sparrow" : "aakash";
  return { provider, encryptionSecret, digestSecret: env.AUTH_OTP_SECRET!.trim() };
}

export function authorizeLocalOtpWorker(credential: string | undefined) {
  const config = localOtpDispatchConfig();
  const expected = process.env.AUTH_OTP_DISPATCH_WORKER_SECRET?.trim();
  if (!config || !expected || !secretPattern.test(expected) || !credential || !secretPattern.test(credential) ||
      [config.digestSecret, process.env.BETTER_AUTH_SECRET, process.env.AUTH_MAIL_KEY]
        .some(secret => secret?.trim().toLowerCase() === expected.toLowerCase()) ||
      !timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(credential, "hex"))) {
    throw new Error("Local OTP worker authorization required.");
  }
  return config;
}

export function isLocalOtpMockDestination(e164: string) {
  return Boolean(domesticNepalMobile(e164) && isSimulatedOtpFixtureDestination(e164, process.env.GHUMIOO_OTP_SIM_ALLOWLIST));
}

export function localOtpRecipientAuthorized(client: PoolClient, e164: string) {
  return client.query(
    `SELECT 1 FROM phone_otp_mock_control
      WHERE singleton AND NOT paused AND clock_timestamp() >= active_from AND clock_timestamp() < expires_at
        AND balance_observed_at <= clock_timestamp() AND $1 = ANY(recipient_allowlist)`,
    [e164],
  ).then(result => result.rowCount === 1);
}

export type OtpDispatchBinding = {
  id: string;
  challengeId: string;
  userId: string;
  purpose: OtpPurpose;
  phoneE164: string;
  activationId?: string;
};

function payloadContext(binding: OtpDispatchBinding, provider: OtpMockProvider) {
  if (binding.activationId) return Buffer.from(JSON.stringify([
    "hosted-otp-rehearsal-v1", binding.activationId, provider, binding.id, binding.challengeId,
    binding.userId, binding.purpose, binding.phoneE164,
  ]));
  return Buffer.from(JSON.stringify([
    `${provider}-otp-mock-v1`, binding.id, binding.challengeId, binding.userId, binding.purpose, binding.phoneE164,
  ]));
}

export function openOtpDispatchPayload(binding: OtpDispatchBinding, sealed: Buffer, secret: string, provider: OtpMockProvider = "aakash") {
  const decipher = createDecipheriv("aes-256-gcm", dispatchKey(secret, provider, binding.activationId), sealed.subarray(0, 12), { authTagLength: 16 });
  decipher.setAAD(payloadContext(binding, provider));
  decipher.setAuthTag(sealed.subarray(12, 28));
  return Buffer.concat([decipher.update(sealed.subarray(28)), decipher.final()]).toString("ascii");
}

function dispatchKey(secret: string, provider: OtpMockProvider, activationId?: string) {
  return deriveOtpSubkey(secret, activationId ? "hosted-rehearsal-outbox" : provider === "sparrow" ? "sparrow-outbox" : "aakash-outbox");
}

export function sealOtpDispatchPayload(binding: OtpDispatchBinding, otp: string, secret: string, provider: OtpMockProvider) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", dispatchKey(secret, provider, binding.activationId), iv, { authTagLength: 16 });
  cipher.setAAD(payloadContext(binding, provider));
  const ciphertext = Buffer.concat([cipher.update(otp, "ascii"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
}

export async function enqueueLocalOtpDispatch(
  client: PoolClient,
  input: Omit<OtpDispatchBinding, "id" | "activationId"> & { otp: string; createdAt: Date; expiresAt: Date },
  config: NonNullable<ReturnType<typeof localOtpDispatchConfig>>,
) {
  const id = randomUUID();
  const encrypted = sealOtpDispatchPayload({ ...input, id }, input.otp, config.encryptionSecret, config.provider);
  await client.query(
    `INSERT INTO phone_otp_dispatch_job
       (id, challenge_id, purpose, account_key, recipient_key, template_id, template_version,
        max_segments, created_at, expires_at, encrypted_payload, mock_provider)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [id, input.challengeId, input.purpose, computeDestinationDigest("account:" + input.userId, config.digestSecret),
      computeDestinationDigest(input.phoneE164, config.digestSecret), mobileOtpTemplate.id,
      mobileOtpTemplate.version, mobileOtpTemplate.segmentBudget, input.createdAt, input.expiresAt, encrypted, config.provider],
  );
}
