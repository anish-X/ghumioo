import { z } from "zod";

const loopbackHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);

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

const config = z.object({
  DATABASE_URL: url(["postgres:", "postgresql:"]),
  BETTER_AUTH_URL: url(["http:", "https:"]),
  BETTER_AUTH_SECRET: z.string().min(32),
  SMTP_URL: url(["smtp:", "smtps:"]),
  AUTH_FROM_EMAIL: z.email(),
  AUTH_MAIL_KEY: z.string().regex(/^[0-9a-f]{64}$/i).optional(),
  AUTH_VERIFICATION_MINUTES: z.coerce.number().int().min(5).max(1440).default(60),
  AUTH_TRUSTED_IP_HEADER: z.string().regex(/^[a-z0-9-]+$/).optional(),
});

export function readFoundationConfig(env: NodeJS.ProcessEnv) {
  const demo = env.GHUMIOO_LOCAL_DEMO === "true";
  const preview = env.GHUMIOO_DEMO_PRODUCTION_PREVIEW === "true";
  if (preview && (!demo || env.NODE_ENV !== "production")) throw new Error("Local demo preview requires explicit production demo configuration.");
  if (demo && env.NODE_ENV !== "development" && !preview) throw new Error("Local demo mode requires development or an explicit loopback preview.");
  if (demo && !env.DATABASE_URL) throw new Error("Local demo mode requires its dedicated database.");
  if (!env.DATABASE_URL) return null;
  const parsed = config.safeParse({
    DATABASE_URL: env.DATABASE_URL,
    BETTER_AUTH_URL: env.BETTER_AUTH_URL,
    BETTER_AUTH_SECRET: env.BETTER_AUTH_SECRET,
    SMTP_URL: env.SMTP_URL,
    AUTH_FROM_EMAIL: env.AUTH_FROM_EMAIL,
    AUTH_MAIL_KEY: env.AUTH_MAIL_KEY,
    AUTH_VERIFICATION_MINUTES: env.AUTH_VERIFICATION_MINUTES,
    AUTH_TRUSTED_IP_HEADER: demo && env.AUTH_TRUSTED_IP_HEADER === "" ? undefined : env.AUTH_TRUSTED_IP_HEADER,
  });
  if (!parsed.success) {
    const fields = parsed.error.issues.map(({ path }) => path.join("."));
    throw new Error(`Invalid marketplace foundation environment: ${fields.join(", ")}.`);
  }
  const { DATABASE_URL: database, BETTER_AUTH_URL: origin, SMTP_URL: smtp, ...settings } = parsed.data;
  if (origin.pathname !== "/" || origin.search || origin.hash || origin.username || origin.password) {
    throw new Error("BETTER_AUTH_URL must be a bare application origin.");
  }
  const local = loopbackHosts.has(origin.hostname);
  if (demo && (origin.origin !== (preview ? localDemoPreview.origin : localDemo.origin) || smtp.href !== localDemo.smtp ||
    database.host !== localDemo.databaseHost || database.pathname !== localDemo.databasePath ||
    database.username !== localDemo.runtimeRole || !database.password || database.search || database.hash ||
    env.AUTH_LOCAL_TEST_MODE === "true" || env.OPPORTUNITY_ISOLATED_TEST_ENABLED === "true" ||
    settings.AUTH_TRUSTED_IP_HEADER || !settings.AUTH_MAIL_KEY || settings.AUTH_MAIL_KEY === settings.BETTER_AUTH_SECRET)) {
    throw new Error("Local demo mode requires its dedicated loopback app, runtime database role, mail configuration and separate encryption key.");
  }
  if (origin.protocol !== "https:" && !local) throw new Error("BETTER_AUTH_URL must use HTTPS outside loopback.");
  if (!loopbackHosts.has(smtp.hostname) && smtp.protocol !== "smtps:") {
    throw new Error("Remote SMTP requires implicit TLS (smtps).");
  }
  const smtpIsLocal = loopbackHosts.has(smtp.hostname);
  if (local) {
    const isolatedTest = env.AUTH_LOCAL_TEST_MODE === "true" && loopbackHosts.has(database.hostname)
      && /^\/[a-z0-9_]+_test$/i.test(database.pathname) && smtpIsLocal;
    if (env.NODE_ENV === "production" && !isolatedTest && !preview) {
      throw new Error("Loopback account configuration is limited to development and isolated tests.");
    }
  } else {
    if (smtpIsLocal || !smtp.username || !smtp.password || /@(?:[^@]+\.)?(?:test|localhost|invalid)$/i.test(settings.AUTH_FROM_EMAIL)) {
      throw new Error("Configure authenticated remote SMTP and a verified sender.");
    }
    if (!settings.AUTH_MAIL_KEY || settings.AUTH_MAIL_KEY === settings.BETTER_AUTH_SECRET) {
      throw new Error("Configure a separate AUTH_MAIL_KEY for transactional email encryption.");
    }
    if (!settings.AUTH_TRUSTED_IP_HEADER) throw new Error("Configure the trusted ingress IP header.");
    if (database.searchParams.get("sslmode") !== "verify-full" || database.searchParams.has("uselibpqcompat")) {
      throw new Error("The public application requires PostgreSQL sslmode=verify-full.");
    }
  }
  return { database, origin, smtp, local, demo, preview, ...settings };
}
