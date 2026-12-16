import { readFoundationConfig } from "@/server/database/environment-config";

export function operatorEnvironment(settings?: ReturnType<typeof readFoundationConfig>, env = process.env) {
  const resolved = settings === undefined ? readFoundationConfig(env) : settings;
  if (resolved?.vercel && !resolved.staging && env.NODE_ENV === "production" &&
      env.VERCEL_TARGET_ENV === "production" && env.GHUMIOO_HOSTED_OPERATOR_WEBAUTHN === "true" &&
      resolved.origin.origin === "https://ghumioo.com") {
    return { mode: "webauthn", origin: resolved.origin, rpId: "ghumioo.com" } as const;
  }
  if (!resolved?.local || resolved.vercel) return;
  if (resolved.demo) {
    return { mode: "fixture", origin: resolved.origin, inProcessTest: false } as const;
  }
  if (resolved.isolatedTest && env.GHUMIOO_TEST_PLATFORM_FIXTURES === "true") {
    return {
      mode: "fixture",
      origin: resolved.origin,
      inProcessTest: env.VITEST === "true",
    } as const;
  }
  if (resolved.origin.hostname !== "localhost" || resolved.smtp?.protocol !== "smtp:" ||
      resolved.smtp.username || resolved.smtp.password ||
      !["localhost", "127.0.0.1", "[::1]"].includes(resolved.smtp.hostname)) return;
  const development = env.NODE_ENV === "development" && resolved.database.host === "127.0.0.1:55432" &&
    resolved.database.pathname === "/ghumioo_dev" && resolved.database.username === "ghumioo_app" &&
    !resolved.database.search && !resolved.database.hash;
  if (development || (resolved.isolatedTest && !resolved.database.search && !resolved.database.hash)) {
    return { mode: "webauthn", origin: resolved.origin, rpId: resolved.origin.hostname } as const;
  }
}
