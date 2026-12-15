import "server-only";

const loopback = new Set(["127.0.0.1", "localhost", "[::1]"]);
const generationPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function otpExecutionMode(env: Readonly<Record<string, string | undefined>> = process.env) {
  const mode = env.GHUMIOO_OTP_EXECUTION_MODE;
  const aakash = env.GHUMIOO_OTP_AAKASH_MOCK;
  const sparrow = env.GHUMIOO_OTP_SPARROW_MOCK;
  const requestedFixture = aakash === "true" || sparrow === "true";
  const rehearsalSettings = env.GHUMIOO_OTP_REHEARSAL_ID !== undefined || env.GHUMIOO_OTP_REHEARSAL_WORKER_URL !== undefined;
  if (mode === undefined && !requestedFixture && !rehearsalSettings &&
      [aakash, sparrow].every(value => value === undefined || value === "false")) return "legacy";

  if (env.VERCEL || env.VERCEL_ENV || env.VERCEL_TARGET_ENV || env.GHUMIOO_DEPLOYMENT_STAGE ||
      env.GHUMIOO_LIVE_OTP_DELIVERY === "true" ||
      (mode === "hosted-rehearsal" && (env.RESEND_API_KEY || env.GHUMIOO_LIVE_NOTIFICATION_DELIVERY === "true" ||
        env.GHUMIOO_HOSTED_NOTIFICATIONS === "true" || env.GHUMIOO_STAGING_AUTH_EMAIL_CANARY === "true")) ||
      (env.NODE_ENV !== "development" && env.NODE_ENV !== "test") ||
      Object.entries(env).some(([name, value]) => /(?:aakash|sparrow).*(?:token|key|secret)/i.test(name) && Boolean(value?.trim()))) {
    return "disabled";
  }

  if (mode === "hosted-rehearsal" && !requestedFixture && env.GHUMIOO_OTP_LOCAL_SIMULATION !== "true" && !env.GHUMIOO_OTP_PROVIDER &&
      [aakash, sparrow].every(value => value === undefined || value === "false") &&
      generationPattern.test(env.GHUMIOO_OTP_REHEARSAL_ID ?? "") &&
      env.GHUMIOO_LOCAL_DEMO !== "true" && env.GHUMIOO_DEMO_PRODUCTION_PREVIEW !== "true") return "hosted-rehearsal";
  if ((mode === undefined || mode === "local-fixture") && !rehearsalSettings &&
      requestedFixture && aakash !== sparrow &&
      [aakash, sparrow].every(value => value === undefined || value === "false" || value === "true")) return "local-fixture";
  return "disabled";
}

export function rehearsalDatabaseUrl(value: string | undefined) {
  if (!value || !URL.canParse(value)) return null;
  const url = new URL(value);
  return ["postgres:", "postgresql:"].includes(url.protocol) && loopback.has(url.hostname) &&
    /^\/[a-z0-9_]+$/i.test(url.pathname) && !/(?:_test$|demo|prod)/i.test(url.pathname) &&
    url.username && url.password && !url.search && !url.hash ? url : null;
}
