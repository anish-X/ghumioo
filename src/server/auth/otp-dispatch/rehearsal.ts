import "server-only";
import { randomUUID } from "node:crypto";
import { Pool, type PoolClient } from "pg";
import { buildOtpPolicyConfig, type OtpPurpose } from "@/features/accounts/otp-policy";
import { verifyOtpDigest } from "../otp-crypto";
import { otpExecutionMode, rehearsalDatabaseUrl } from "./execution";
import { openOtpDispatchPayload, sealOtpDispatchPayload, type OtpDispatchBinding } from "./local";
import { buildSparrowOtpMockRequest, dispatchSparrowMock, type SparrowMockExchange } from "./sparrow";
import { domesticNepalMobile, mobileOtpTemplate } from "./template";

function rehearsalSecrets(env: NodeJS.ProcessEnv) {
  if (otpExecutionMode(env) !== "hosted-rehearsal") return null;
  const encryptionSecret = env.AUTH_OTP_DISPATCH_KEY?.trim();
  const digestSecret = env.AUTH_OTP_SECRET?.trim();
  const policy = buildOtpPolicyConfig(env);
  if (!encryptionSecret || !/^[a-f0-9]{64}$/i.test(encryptionSecret) ||
      !digestSecret || digestSecret.length < 32 ||
      [digestSecret, env.BETTER_AUTH_SECRET, env.AUTH_MAIL_KEY, env.AUTH_OTP_DISPATCH_WORKER_SECRET]
        .some(secret => secret?.trim().toLowerCase() === encryptionSecret.toLowerCase()) ||
      [env.BETTER_AUTH_SECRET, env.AUTH_MAIL_KEY].some(secret => secret?.trim() === digestSecret) ||
      policy.ttlSeconds !== 300 || policy.otpLength !== 6 ||
      policy.resendCooldownSeconds !== 60 || policy.maxAttemptsPerChallenge !== 5) return null;

  return { activationId: env.GHUMIOO_OTP_REHEARSAL_ID!.toLowerCase(), encryptionSecret, digestSecret };
}

export function otpRehearsalConfig(env = process.env) {
  const config = rehearsalSecrets(env);
  if (!config || env.GHUMIOO_OTP_REHEARSAL_WORKER_URL || !rehearsalDatabaseUrl(env.DATABASE_URL)) return null;
  const origin = env.BETTER_AUTH_URL;
  const smtp = env.SMTP_URL;
  if (!origin || !smtp || !URL.canParse(origin) || !URL.canParse(smtp)) return null;
  const mail = new URL(smtp);
  if (![new URL(origin).hostname, mail.hostname].every(host => ["127.0.0.1", "localhost", "[::1]"].includes(host)) ||
      mail.protocol !== "smtp:" || mail.username || mail.password || !env.AUTH_FROM_EMAIL?.endsWith(".test")) return null;
  return config;
}

type RehearsalConfig = NonNullable<ReturnType<typeof otpRehearsalConfig>>;

export async function otpRehearsalRecipient(client: PoolClient, config: RehearsalConfig, accountId: string, mobile: string) {
  if (!domesticNepalMobile(mobile)) return false;
  const { rows: [row] } = await client.query<{ allowed: boolean }>(
    "SELECT public.phone_otp_rehearsal_recipient($1,$2,$3) AS allowed", [config.activationId, accountId, mobile],
  );
  return row?.allowed === true;
}

export async function enqueueOtpRehearsal(
  client: PoolClient, input: Omit<OtpDispatchBinding, "id" | "activationId"> & { otp: string }, config: RehearsalConfig,
) {
  const id = randomUUID();
  const payload = sealOtpDispatchPayload({ ...input, id, activationId: config.activationId }, input.otp, config.encryptionSecret, "sparrow");
  const { rows: [row] } = await client.query<{ queued: boolean }>(
    "SELECT public.phone_otp_rehearsal_enqueue($1,$2,$3,$4) AS queued", [config.activationId, id, input.challengeId, payload],
  );
  return row?.queued === true;
}

type Claim = {
  id: string;
  fence: string;
  challenge_id: string;
  user_id: string;
  purpose: OtpPurpose;
  phone_e164: string;
  otp_digest: Buffer;
  auth_generation: number;
  phone_generation: number;
  encrypted_payload: Buffer;
  sender: string;
};

type Recovery = { settled: number; canceled: number; reclaimed: number; quarantined: number };

export async function runOtpRehearsalWorker(env = process.env, fixture?: SparrowMockExchange) {
  const config = rehearsalSecrets(env);
  const worker = rehearsalDatabaseUrl(env.GHUMIOO_OTP_REHEARSAL_WORKER_URL);
  if (!config || !worker || env.DATABASE_URL || env.MIGRATION_DATABASE_URL ||
      [config.encryptionSecret, config.digestSecret, env.BETTER_AUTH_SECRET, env.AUTH_MAIL_KEY]
        .some(secret => secret && decodeURIComponent(worker.password) === secret.trim())) {
    throw new Error("Independent OTP rehearsal worker authorization required.");
  }
  const db = new Pool({ connectionString: worker.href, max: 1, connectionTimeoutMillis: 5000, statement_timeout: 10000 });
  const recover = () => db.query<Recovery>("SELECT * FROM public.phone_otp_rehearsal_recover($1)", [config.activationId]);
  const summary = { claimed: 0, receipts: 0, settled: 0, canceled: 0, reclaimed: 0, quarantined: 0 };
  try {
    const { rows: [start] } = await recover();
    if (!start) throw new Error("OTP rehearsal worker scope is unavailable.");
    for (let i = 0; i < 25; i++) {
      const { rows: [claim] } = await db.query<Claim>("SELECT * FROM public.phone_otp_rehearsal_claim($1)", [config.activationId]);
      if (!claim) break;
      summary.claimed++;

      const binding = { id: claim.id, challengeId: claim.challenge_id, userId: claim.user_id,
        purpose: claim.purpose, phoneE164: claim.phone_e164, activationId: config.activationId };
      let request: ReturnType<typeof buildSparrowOtpMockRequest>;
      try {
        const otp = openOtpDispatchPayload(binding, claim.encrypted_payload, config.encryptionSecret, "sparrow");
        if (!verifyOtpDigest({ ...binding, otp, authGeneration: claim.auth_generation,
          phoneGeneration: claim.phone_generation }, claim.otp_digest, config.digestSecret)) continue;
        request = buildSparrowOtpMockRequest(claim.phone_e164, otp, mobileOtpTemplate, 1, claim.sender);
      } catch {
        // A failed payload proof leaves the claim to expire. It cannot reserve or invoke a provider.
        continue;
      }
      const { rows: [admission] } = await db.query<{ deadline: Date | null }>(
        "SELECT public.phone_otp_rehearsal_admit($1,$2,$3) AS deadline", [config.activationId, claim.id, claim.fence],
      );
      if (!admission?.deadline || admission.deadline.getTime() <= Date.now()) continue;
      const result = dispatchSparrowMock(request, fixture);
      const added = await db.query<{ stored: boolean }>("SELECT public.phone_otp_rehearsal_receipt($1,$2,$3,$4,$5) AS stored",
        [config.activationId, claim.id, claim.fence, result.status, result.code]);
      if (added.rows[0]?.stored) summary.receipts++;
    }
    const { rows: [end] } = await recover();
    for (const key of ["settled", "canceled", "reclaimed", "quarantined"] as const) {
      summary[key] = start[key] + (end?.[key] ?? 0);
    }
    return summary;
  } finally {
    await db.end();
  }
}
