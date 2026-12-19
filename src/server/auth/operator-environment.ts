import { readFoundationConfig } from "@/server/database/environment-config";

import { readOperatorTotpKeys } from "./operator-totp-keys";

function secureEnvironment(origin: URL, enableTotp: boolean, env: NodeJS.ProcessEnv) {
  return {
    mode: "webauthn",
    origin,
    rpId: origin.hostname,
    ...(enableTotp && readOperatorTotpKeys(env.OPERATOR_TOTP_KEYS) && { totp: true }),
  } as const;
}

export function operatorEnvironment(settings?: ReturnType<typeof readFoundationConfig>, env = process.env) {
  const resolved = settings === undefined ? readFoundationConfig(env) : settings;
  if (resolved?.vercel && !resolved.staging && env.NODE_ENV === "production" &&
      env.VERCEL_TARGET_ENV === "production" && env.GHUMIOO_HOSTED_OPERATOR_WEBAUTHN === "true" &&
      resolved.origin.origin === "https://ghumioo.com") {
    return secureEnvironment(resolved.origin, env.GHUMIOO_HOSTED_OPERATOR_TOTP === "true", env);
  }
  if (!resolved?.local || resolved.vercel) return;
  if (resolved.demo) {
    return { mode: "fixture", origin: resolved.origin, inProcessTest: false } as const;
  }
  if (resolved.isolatedTest && env.GHUMIOO_TEST_PLATFORM_FIXTURES === "true") {
    if (env.GHUMIOO_LOCAL_OPERATOR_TOTP === "true") return;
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
    return secureEnvironment(resolved.origin, env.GHUMIOO_LOCAL_OPERATOR_TOTP === "true", env);
  }
}
