import "server-only";
import { database } from "@/server/database/connection";
import { foundationConfig } from "@/server/database/environment";
import { FoundationConfigError } from "@/server/database/environment-config";
import { productionMailMode } from "@/server/email/production-mail";
import { emailCanaryEnabled } from "@/server/email/staging-canary";

export async function accountAvailability(host: string | null) {
  try {
    const settings = foundationConfig();
    if (!settings) {
      if (process.env.VERCEL === "1") console.warn("Marketplace account readiness: DATABASE_URL is unset.");
      return { enabled: false } as const;
    }
    if (host !== settings.origin.host) {
      return { enabled: false, canonical: settings.origin.origin } as const;
    }
    await database().query(`SELECT transactional_email.application_origin FROM "user", "session", account, "rateLimit", auth_challenge, transactional_email WHERE false`);
    const registrationEnabled = settings.emailCanaryRequired
      ? Boolean(settings.registrationEnabled && settings.emailCanary?.policy.allowVerify && await emailCanaryEnabled(settings.emailCanary.policy))
      : settings.productionMail ? settings.registrationEnabled && await productionMailMode() !== "closed"
      : settings.registrationEnabled;
    return { enabled: true, registrationEnabled } as const;
  } catch (error) {
    if (error instanceof FoundationConfigError) {
      console.warn("Marketplace account configuration rejected.", { reason: error.message });
    } else {
      const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
      const reason = code === "42501" ? "database_grants"
        : code === "42P01" || code === "42703" ? "database_schema"
        : code === "28P01" || code === "28000" ? "database_login"
        : "database_or_runtime";
      console.error("Marketplace account readiness check failed.", { reason });
    }
    return { enabled: false } as const;
  }
}
