import { z } from "zod";

export const stagingCanaryOrigin = "https://staging.ghumioo.com";
export const stagingCanaryPrefix = "staging-email-canary:v1:";
export const productionCanaryOrigin = "https://ghumioo.com";
export const productionCanaryPrefix = "production-email-canary:v1:";
export const stagingCanaryDayMs = 86_400_000;
export const canaryMaxWindowMs = 60 * 60_000;
export const stagingCanaryLimits = { total: 50, day: 20, recipient: 8, account: 8 } as const;
const address = z.email();

export function stagingEmailCanary(env: NodeJS.ProcessEnv, smtp: URL, from: string) {
  if (env.VERCEL !== "1" || env.VERCEL_TARGET_ENV !== "staging" || env.GHUMIOO_DEPLOYMENT_STAGE !== "staging" ||
      env.GHUMIOO_STAGING_AUTH_EMAIL_CANARY !== "true") return null;
  return canaryPolicy(env, smtp, from, "staging");
}

function canaryPolicy(env: NodeJS.ProcessEnv, smtp: URL, from: string, scope: "staging" | "production") {
  if (smtp.protocol !== "smtps:" || smtp.hostname !== "smtp.resend.com" ||
      (smtp.port && smtp.port !== "465") || smtp.username !== "resend" || !smtp.password ||
      smtp.pathname !== "" || smtp.search || smtp.hash) return null;

  const get = (key: string) => env[`GHUMIOO_${scope.toUpperCase()}_AUTH_EMAIL_${key}`];
  const sender = get("FROM");
  const domain = get("DOMAIN") ?? "";
  const replyTo = get("REPLY_TO");
  const recipients = (get("RECIPIENTS") ?? "").split(",").map(value => value.trim().toLowerCase());
  const start = Number(get("START_MS"));
  const end = Number(get("END_MS"));
  const isProduction = scope === "production";
  if (!isProduction && (get("CHANGE_WARNING")?.trim() || get("CHANGED_NOTICE")?.trim())) return null;
  const maxAttempts = isProduction ? 12 : stagingCanaryLimits.total;
  const total = Number(get("MAX_ATTEMPTS") ?? (isProduction ? NaN : maxAttempts));
  if (!/^(?:[a-z0-9]+(?:-[a-z0-9]+)*\.)*ghumioo\.com$/.test(domain) ||
      !sender || sender !== from || !address.safeParse(sender).success || !sender.endsWith(`@${domain}`) ||
      (replyTo !== undefined && !address.safeParse(replyTo).success) ||
      recipients.length > 3 || recipients.some(value => !address.safeParse(value).success) ||
      new Set(recipients).size !== recipients.length || !Number.isSafeInteger(start) || start <= 0 ||
      !Number.isSafeInteger(end) || end <= start || end - start > canaryMaxWindowMs ||
      !Number.isInteger(total) || total < 1 || total > maxAttempts) return null;
  return { recipients: new Set(recipients), sender, replyTo, start, end, total, lifetimeTotal: maxAttempts,
    origin: isProduction ? productionCanaryOrigin : stagingCanaryOrigin,
    prefix: isProduction ? productionCanaryPrefix : stagingCanaryPrefix,
    invocationLimit: isProduction ? 24 : 120,
    allowVerify: isProduction,
    emailChange: isProduction && get("CHANGE_WARNING") === "true",
    postChange: isProduction && get("CHANGED_NOTICE") === "true" };
}

export type EmailCanaryPolicy = NonNullable<ReturnType<typeof canaryPolicy>>;

export function productionCanaryConfiguration(env: NodeJS.ProcessEnv, smtp: URL | undefined, from: string) {
  const dispatchHash = env.GHUMIOO_PRODUCTION_EMAIL_DISPATCH_HASH;
  if (env.NODE_ENV !== "production" || env.VERCEL !== "1" || env.VERCEL_TARGET_ENV !== "production" ||
      env.BETTER_AUTH_URL !== productionCanaryOrigin || env.GHUMIOO_PRODUCTION_AUTH_EMAIL_CANARY !== "true" ||
      !env.GHUMIOO_PRODUCTION_AUTH_EMAIL_REPLY_TO || !dispatchHash || !/^[0-9a-f]{64}$/.test(dispatchHash) ||
      !smtp || !/^re_[A-Za-z0-9_-]{16,}$/.test(smtp.password)) return null;
  const policy = canaryPolicy(env, smtp, from, "production");
  if (!policy || (policy.postChange && !policy.emailChange)) return null;
  return { smtp, policy, dispatchHash };
}

export function stagingCanaryConfiguration(env: NodeJS.ProcessEnv) {
  if (env.NODE_ENV !== "production" || env.BETTER_AUTH_URL !== stagingCanaryOrigin ||
      env.GHUMIOO_STAGING_AUTH_EMAIL_CANARY !== "true" ||
      !env.GHUMIOO_STAGING_AUTH_EMAIL_REPLY_TO ||
      !/^re_[A-Za-z0-9_-]{16,}$/.test(env.GHUMIOO_STAGING_RESEND_KEY ?? "") ||
      !/^[0-9a-f]{64}$/.test(env.GHUMIOO_STAGING_EMAIL_DISPATCH_HASH ?? "")) return null;
  const smtp = new URL("smtps://resend@smtp.resend.com:465");
  smtp.password = env.GHUMIOO_STAGING_RESEND_KEY!;
  const policy = stagingEmailCanary(env, smtp, env.GHUMIOO_STAGING_AUTH_EMAIL_FROM ?? "");
  if (!policy || (policy.postChange && !policy.emailChange)) return null;
  return { smtp, policy, dispatchHash: env.GHUMIOO_STAGING_EMAIL_DISPATCH_HASH! };
}
