import { z } from "zod";

export const stagingCanaryOrigin = "https://staging.ghumioo.com";
export const stagingCanaryPrefix = "staging-email-canary:v1:";
export const stagingCanaryDayMs = 86_400_000;
export const stagingCanaryLimits = { total: 50, day: 20, recipient: 8, account: 8 } as const;
const address = z.email();

export function stagingEmailCanary(env: NodeJS.ProcessEnv, smtp: URL, from: string) {
  if (env.VERCEL !== "1" || env.VERCEL_TARGET_ENV !== "staging" || env.GHUMIOO_DEPLOYMENT_STAGE !== "staging" ||
      env.GHUMIOO_STAGING_AUTH_EMAIL_CANARY !== "true" || smtp.protocol !== "smtps:" || smtp.hostname !== "smtp.resend.com" ||
      (smtp.port && smtp.port !== "465") || smtp.username !== "resend" || !smtp.password ||
      smtp.pathname !== "" || smtp.search || smtp.hash) return null;

  const sender = env.GHUMIOO_STAGING_AUTH_EMAIL_FROM;
  const domain = env.GHUMIOO_STAGING_AUTH_EMAIL_DOMAIN ?? "";
  const replyTo = env.GHUMIOO_STAGING_AUTH_EMAIL_REPLY_TO;
  const recipients = (env.GHUMIOO_STAGING_AUTH_EMAIL_RECIPIENTS ?? "").split(",").map(value => value.trim().toLowerCase());
  const start = Number(env.GHUMIOO_STAGING_AUTH_EMAIL_START_MS);
  const end = Number(env.GHUMIOO_STAGING_AUTH_EMAIL_END_MS);
  const total = Number(env.GHUMIOO_STAGING_AUTH_EMAIL_MAX_ATTEMPTS ?? stagingCanaryLimits.total);
  if (!/^(?:[a-z0-9]+(?:-[a-z0-9]+)*\.)*ghumioo\.com$/.test(domain) ||
      !sender || sender !== from || !address.safeParse(sender).success || !sender.endsWith(`@${domain}`) ||
      (replyTo !== undefined && !address.safeParse(replyTo).success) ||
      recipients.length > 3 || recipients.some(value => !address.safeParse(value).success) ||
      new Set(recipients).size !== recipients.length || !Number.isSafeInteger(start) || start <= 0 ||
      !Number.isSafeInteger(end) || end <= start || end - start > 7 * stagingCanaryDayMs ||
      !Number.isInteger(total) || total < 1 || total > stagingCanaryLimits.total) return null;
  return { recipients: new Set(recipients), sender, replyTo, start, end, total,
    emailChange: env.GHUMIOO_STAGING_AUTH_EMAIL_CHANGE_WARNING === "true",
    postChange: env.GHUMIOO_STAGING_AUTH_EMAIL_CHANGED_NOTICE === "true" };
}

export type StagingEmailCanary = NonNullable<ReturnType<typeof stagingEmailCanary>>;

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
