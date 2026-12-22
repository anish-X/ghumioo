import { z } from "zod";
import { productionCanaryConfiguration, productionCanaryOrigin, stagingCanaryConfiguration } from "@/server/email/staging-canary-config";

const loopbackHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);
const neonPoolerHost = /^ep-[a-z0-9-]+-pooler\.(?:[a-z0-9-]+\.)+neon\.tech$/;
const stagingCredentials = [
  "SMTP_URL", "CRON_SECRET", "RESEND_API_KEY", "SPARROW_SMS_TOKEN", "SPARROW_SMS_API_KEY",
  "AUTH_OTP_SECRET", "OPERATOR_TOTP_KEYS", "MIGRATION_DATABASE_URL", "TEST_DATABASE_URL", "TEST_MIGRATION_DATABASE_URL",
  "TEST_PROVISION_DATABASE_URL",
] as const;
const stagingClosedFlags = [
  "AUTH_REGISTRATION_ENABLED", "TRAVEL_REQUEST_SUBMISSION_ENABLED", "SUPPLIER_APPLICATION_SUBMISSION_ENABLED",
  "GHUMIOO_LIVE_NOTIFICATION_DELIVERY", "GHUMIOO_LIVE_OTP_DELIVERY", "GHUMIOO_HOSTED_NOTIFICATIONS",
  "GHUMIOO_HOSTED_GEO_VERIFY", "GHUMIOO_HOSTED_TOURS_GEOGRAPHY_ENABLED", "AUTH_LOCAL_TEST_MODE", "OPPORTUNITY_ISOLATED_TEST_ENABLED",
  "GHUMIOO_HOSTED_TOURS_PACKAGE_SCOPE_ENABLED",
  "GHUMIOO_HOSTED_TOURS_CANDIDATE_MATCHING_ENABLED",
  "GHUMIOO_HOSTED_TOURS_OPPORTUNITY_ISSUANCE_ENABLED",
  "GHUMIOO_HOSTED_TOURS_QUOTATION_ENABLED",
  "GHUMIOO_HOSTED_TOURS_QUOTATION_PUBLICATION_ENABLED",
  "GHUMIOO_HOSTED_TOURS_QUOTATION_COMPARISON_ENABLED",
  "GHUMIOO_HOSTED_TOURS_QUOTATION_RESPONSE_ENABLED",
  "GHUMIOO_OTP_LOCAL_SIMULATION", "GHUMIOO_NOTIFICATION_WORKER_LOCAL_SIMULATION",
  "GHUMIOO_CHECKOUT_FIXTURES", "GHUMIOO_PACKAGE_FIXTURES", "GHUMIOO_HOSTED_OPERATOR_TOTP",
] as const;

export const localDemo = {
  origin: "http://127.0.0.1:3105",
  smtp: "smtp://127.0.0.1:1026",
  inbox: "http://127.0.0.1:8026/",
  databaseHost: "127.0.0.1:55433",
  databasePath: "/ghumioo_demo",
  runtimeRole: "ghumioo_demo_app",
  migrationRole: "ghumioo_demo_migrator",
  cookiePrefix: "ghumioo-demo",
} as const;

export const localDemoPreview = {
  origin: "http://127.0.0.1:3106",
  cookiePrefix: "ghumioo-demo-preview",
} as const;

function url(protocols: string[]) {
  return z.url().transform((value) => new URL(value)).refine((value) => protocols.includes(value.protocol));
}

export class FoundationConfigError extends Error {}

function matchesNeonRuntime(database: URL, host: string | undefined, role: string) {
  return database.hostname === host && neonPoolerHost.test(database.hostname) &&
    database.pathname === "/neondb" && database.username === role && Boolean(database.password) &&
    (!database.port || database.port === "5432") && !database.hash &&
    [...database.searchParams.keys()].every(key => key === "sslmode");
}

export function validCronSecret(secret: string | undefined): secret is string {
  return Boolean(secret && /^[A-Za-z0-9_-]{32,}$/.test(secret));
}

function productionMailLimit(value: string | undefined, maximum: number) {
  if (value === undefined) return maximum;
  if (!/^[1-9][0-9]*$/.test(value) || Number(value) > maximum) {
    throw new FoundationConfigError("Production email limits must be positive integers within the launch caps.");
  }
  return Number(value);
}

const config = z.object({
  DATABASE_URL: url(["postgres:", "postgresql:"]),
  BETTER_AUTH_URL: url(["http:", "https:"]),
  BETTER_AUTH_SECRET: z.string().min(32),
  SMTP_URL: url(["smtp:", "smtps:"]).optional(),
  AUTH_FROM_EMAIL: z.email(),
  AUTH_MAIL_KEY: z.string().regex(/^[0-9a-f]{64}$/i).optional(),
  AUTH_VERIFICATION_MINUTES: z.coerce.number().int().min(5).max(1440).default(60),
  AUTH_TRUSTED_IP_HEADER: z.string().regex(/^[a-z0-9-]+$/).optional(),
});

export function readFoundationConfig(env: NodeJS.ProcessEnv) {
  const vercel = env.VERCEL === "1";
  const demo = env.GHUMIOO_LOCAL_DEMO === "true";
  const preview = env.GHUMIOO_DEMO_PRODUCTION_PREVIEW === "true";
  const staging = env.GHUMIOO_DEPLOYMENT_STAGE === "staging";
  if ((env.GHUMIOO_DEPLOYMENT_STAGE && !staging) || staging !== (env.VERCEL_TARGET_ENV === "staging") ||
      (staging && (!vercel || env.NODE_ENV !== "production" || demo || preview))) {
    throw new FoundationConfigError("Use GHUMIOO_DEPLOYMENT_STAGE=staging only in the Vercel staging environment.");
  }
  if (staging) {
    const unsafe = stagingCredentials.find(key => env[key]?.trim()) ??
      stagingClosedFlags.find(key => env[key] === "true");
    if (unsafe) throw new FoundationConfigError(`Remove ${unsafe} from the protected staging configuration.`);
  }
  const stagingCanary = staging ? stagingCanaryConfiguration(env) : null;
  const canarySettingsPresent = env.GHUMIOO_STAGING_AUTH_EMAIL_CANARY === "true" || Boolean(
    env.GHUMIOO_STAGING_RESEND_KEY || env.GHUMIOO_STAGING_EMAIL_DISPATCH_HASH ||
    Object.keys(env).some(key => key.startsWith("GHUMIOO_STAGING_AUTH_EMAIL_") &&
      key !== "GHUMIOO_STAGING_AUTH_EMAIL_CANARY" && env[key]?.trim()),
  );
  if (canarySettingsPresent && !stagingCanary) {
    throw new FoundationConfigError("Incomplete or misplaced protected staging email canary configuration.");
  }
  if (stagingCanary && env.GHUMIOO_STAGING_REHEARSAL_DATABASE) {
    throw new FoundationConfigError("The hosted worker rehearsal must stay closed during the email canary.");
  }
  if (preview && (!demo || env.NODE_ENV !== "production")) throw new Error("Local demo preview requires explicit production demo configuration.");
  if (demo && env.NODE_ENV !== "development" && !preview) throw new Error("Local demo mode requires development or an explicit loopback preview.");
  if (demo && !env.DATABASE_URL) throw new Error("Local demo mode requires its dedicated database.");
  if (!env.DATABASE_URL) return null;
  const parsed = config.safeParse({
    DATABASE_URL: env.DATABASE_URL,
    BETTER_AUTH_URL: env.BETTER_AUTH_URL,
    BETTER_AUTH_SECRET: env.BETTER_AUTH_SECRET,
    SMTP_URL: env.SMTP_URL || undefined,
    AUTH_FROM_EMAIL: env.AUTH_FROM_EMAIL,
    AUTH_MAIL_KEY: env.AUTH_MAIL_KEY,
    AUTH_VERIFICATION_MINUTES: env.AUTH_VERIFICATION_MINUTES,
    AUTH_TRUSTED_IP_HEADER: demo && env.AUTH_TRUSTED_IP_HEADER === "" ? undefined : env.AUTH_TRUSTED_IP_HEADER,
  });
  if (!parsed.success) {
    const fields = parsed.error.issues.map(({ path }) => path.join("."));
    throw new FoundationConfigError(`Invalid marketplace foundation environment: ${fields.join(", ")}.`);
  }
  const { DATABASE_URL: database, BETTER_AUTH_URL: origin, SMTP_URL: smtp, ...settings } = parsed.data;
  const production = vercel && env.VERCEL_TARGET_ENV === "production";
  if ((production || (vercel && origin.origin === productionCanaryOrigin) || env.GHUMIOO_PRODUCTION_DATABASE_HOST) &&
      (!production || env.NODE_ENV !== "production" || origin.origin !== productionCanaryOrigin)) {
    throw new FoundationConfigError("Production accounts require the Vercel production target and https://ghumioo.com.");
  }
  const emailCanary = stagingCanary ?? productionCanaryConfiguration(env, smtp, settings.AUTH_FROM_EMAIL);
  const productionCanarySettingsPresent = Boolean(env.GHUMIOO_PRODUCTION_EMAIL_DISPATCH_HASH ||
    Object.keys(env).some(key => key.startsWith("GHUMIOO_PRODUCTION_AUTH_EMAIL_") &&
      (key === "GHUMIOO_PRODUCTION_AUTH_EMAIL_CANARY" ? env[key] === "true" : env[key]?.trim())));
  if (productionCanarySettingsPresent && (!emailCanary || staging)) {
    throw new FoundationConfigError("Incomplete or misplaced production email canary configuration.");
  }
  const ongoingEmail = env.GHUMIOO_PRODUCTION_EMAIL_ENABLED === "true";
  const pilotRecipients = env.GHUMIOO_PRODUCTION_EMAIL_PILOT_RECIPIENTS?.split(",").map(value => value.trim().toLowerCase());
  if (!production && (ongoingEmail || pilotRecipients || env.GHUMIOO_PRODUCTION_EMAIL_DAILY_LIMIT ||
    env.GHUMIOO_PRODUCTION_EMAIL_MONTHLY_LIMIT)) {
    throw new FoundationConfigError("Ongoing account email is only available in Vercel Production.");
  }
  if (ongoingEmail && (emailCanary || !smtp || smtp.protocol !== "smtps:" || smtp.hostname !== "smtp.resend.com" ||
      (smtp.port && smtp.port !== "465") || smtp.username !== "resend" || !/^re_[A-Za-z0-9_-]{16,}$/.test(smtp.password) ||
      smtp.pathname || smtp.search || smtp.hash || !/@(?:[a-z0-9-]+\.)*ghumioo\.com$/i.test(settings.AUTH_FROM_EMAIL) ||
      !pilotRecipients || pilotRecipients.length > 2 || new Set(pilotRecipients).size !== pilotRecipients.length ||
      pilotRecipients.some(email => !z.email().safeParse(email).success))) {
    throw new FoundationConfigError("Ongoing production email requires Resend SMTPS, a Ghumioo sender and one or two pilot inboxes.");
  }
  const productionMail = ongoingEmail ? {
    recipients: new Set(pilotRecipients),
    dailyLimit: productionMailLimit(env.GHUMIOO_PRODUCTION_EMAIL_DAILY_LIMIT, 80),
    monthlyLimit: productionMailLimit(env.GHUMIOO_PRODUCTION_EMAIL_MONTHLY_LIMIT, 2_000),
  } : null;
  const emailCanaryRequired = staging || (production && !productionMail);
  if (!smtp && !emailCanaryRequired) throw new FoundationConfigError("Invalid marketplace foundation environment: SMTP_URL.");
  if (staging) {
    if (!matchesNeonRuntime(database, env.GHUMIOO_STAGING_DATABASE_HOST, "ghumioo_staging_app")) {
      throw new FoundationConfigError("Protected staging requires the verified Neon pooler in GHUMIOO_STAGING_DATABASE_HOST and its restricted neondb role.");
    }
    database.port = "5432";
    if (origin.origin !== "https://staging.ghumioo.com") {
      throw new FoundationConfigError("Protected staging requires BETTER_AUTH_URL to use https://staging.ghumioo.com.");
    }
  }
  if (production) {
    if (!matchesNeonRuntime(database, env.GHUMIOO_PRODUCTION_DATABASE_HOST, "ghumioo_prod_app")) {
      throw new FoundationConfigError("Production requires the verified Neon pooler in GHUMIOO_PRODUCTION_DATABASE_HOST and its restricted neondb role.");
    }
    database.port = "5432";
  }
  if (origin.pathname !== "/" || origin.search || origin.hash || origin.username || origin.password) {
    throw new FoundationConfigError("BETTER_AUTH_URL must be a bare application origin.");
  }
  const local = loopbackHosts.has(origin.hostname);
  if (demo && (origin.origin !== (preview ? localDemoPreview.origin : localDemo.origin) || smtp?.href !== localDemo.smtp ||
    database.host !== localDemo.databaseHost || database.pathname !== localDemo.databasePath ||
    database.username !== localDemo.runtimeRole || !database.password || database.search || database.hash ||
    env.AUTH_LOCAL_TEST_MODE === "true" || env.OPPORTUNITY_ISOLATED_TEST_ENABLED === "true" ||
    settings.AUTH_TRUSTED_IP_HEADER || !settings.AUTH_MAIL_KEY || settings.AUTH_MAIL_KEY === settings.BETTER_AUTH_SECRET)) {
    throw new Error("Local demo mode requires its dedicated loopback app, runtime database role, mail configuration and separate encryption key.");
  }
  if (vercel && (local || loopbackHosts.has(database.hostname))) {
    throw new FoundationConfigError("Vercel accounts require a remote BETTER_AUTH_URL and DATABASE_URL.");
  }
  if (origin.protocol !== "https:" && !local) throw new FoundationConfigError("BETTER_AUTH_URL must use HTTPS outside loopback.");
  const smtpIsLocal = Boolean(smtp && loopbackHosts.has(smtp.hostname));
  if (smtp && !smtpIsLocal && smtp.protocol !== "smtps:") {
    throw new FoundationConfigError("Remote SMTP requires implicit TLS (smtps).");
  }
  const isolatedTest = local && env.AUTH_LOCAL_TEST_MODE === "true" && loopbackHosts.has(database.hostname)
    && /^\/[a-z0-9_]+_test$/i.test(database.pathname) && smtpIsLocal;
  if (local) {
    if (env.NODE_ENV === "production" && !isolatedTest && !preview) {
      throw new Error("Loopback account configuration is limited to development and isolated tests.");
    }
  } else {
    if (!staging && smtp && (smtpIsLocal || !smtp.username || !smtp.password || /@(?:[^@]+\.)?(?:test|localhost|invalid)$/i.test(settings.AUTH_FROM_EMAIL))) {
      throw new FoundationConfigError("Configure authenticated remote SMTP_URL and a verified AUTH_FROM_EMAIL.");
    }
    if (!settings.AUTH_MAIL_KEY || settings.AUTH_MAIL_KEY === settings.BETTER_AUTH_SECRET) {
      throw new FoundationConfigError("Configure a separate AUTH_MAIL_KEY for transactional email encryption.");
    }
    if (vercel) {
      if (!emailCanaryRequired && (!validCronSecret(env.CRON_SECRET) || env.CRON_SECRET === settings.BETTER_AUTH_SECRET || env.CRON_SECRET === settings.AUTH_MAIL_KEY)) {
        throw new FoundationConfigError("Vercel accounts require a separate CRON_SECRET for email delivery.");
      }
      if (settings.AUTH_TRUSTED_IP_HEADER && settings.AUTH_TRUSTED_IP_HEADER !== "x-vercel-forwarded-for") {
        throw new FoundationConfigError("Vercel AUTH_TRUSTED_IP_HEADER must be x-vercel-forwarded-for.");
      }
      settings.AUTH_TRUSTED_IP_HEADER = "x-vercel-forwarded-for";
    } else if (!settings.AUTH_TRUSTED_IP_HEADER) {
      throw new FoundationConfigError("Configure AUTH_TRUSTED_IP_HEADER for the trusted ingress.");
    }
    if (database.searchParams.getAll("sslmode").join() !== "verify-full" || database.searchParams.has("uselibpqcompat")) {
      throw new FoundationConfigError("The public application requires PostgreSQL sslmode=verify-full.");
    }
  }
  return { database, origin, smtp, local, demo, preview, vercel, staging, isolatedTest, emailCanary, productionMail,
    emailCanaryRequired,
    registrationEnabled: env.GHUMIOO_OTP_EXECUTION_MODE !== "hosted-rehearsal" &&
      (local || (env.AUTH_REGISTRATION_ENABLED === "true" && (!emailCanaryRequired || Boolean(emailCanary)))), ...settings };
}
