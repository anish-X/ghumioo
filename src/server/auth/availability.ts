import "server-only";
import { database } from "@/server/database/connection";
import { foundationConfig } from "@/server/database/environment";

export async function accountAvailability(host: string | null) {
  try {
    const settings = foundationConfig();
    if (!settings) return { enabled: false } as const;
    if (settings.local && host !== settings.origin.host) {
      return { enabled: false, canonical: settings.origin.origin } as const;
    }
    await database().query(`SELECT transactional_email.application_origin FROM "user", "session", auth_challenge, transactional_email WHERE false`);
    return { enabled: true } as const;
  } catch {
    console.error("Marketplace account readiness check failed.");
    return { enabled: false } as const;
  }
}
