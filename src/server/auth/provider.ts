import "server-only";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { database } from "@/server/database/connection";
import { foundationConfig } from "@/server/database/environment";
import { localDemo, localDemoPreview } from "@/server/database/environment-config";
import { hashPassword, verifyPassword } from "./password";

function createProvider(settings: NonNullable<ReturnType<typeof foundationConfig>>) {
  const pool = database();
  return betterAuth({
    appName: "Ghumioo",
    baseURL: settings.origin.origin,
    secret: settings.BETTER_AUTH_SECRET,
    database: pool,
    trustedOrigins: [settings.origin.origin],
    logger: { disabled: true },
    advanced: {
      ...(settings.demo && { cookiePrefix: settings.preview ? localDemoPreview.cookiePrefix : localDemo.cookiePrefix }),
      useSecureCookies: settings.origin.protocol === "https:",
      ipAddress: { ipAddressHeaders: [settings.AUTH_TRUSTED_IP_HEADER ?? "x-ghumioo-loopback"] },
    },
    verification: { storeIdentifier: "hashed" },
    session: { expiresIn: 7 * 24 * 60 * 60, disableSessionRefresh: true, cookieCache: { enabled: false } },
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      requireEmailVerification: true,
      password: { hash: hashPassword, verify: verifyPassword },
    },
    databaseHooks: {
      session: {
        create: {
          before: async (session) => {
            const result = await pool.query(
              'SELECT 1 FROM "user" WHERE id = $1 AND status = \'active\' AND "emailVerified"',
              [session.userId],
            );
            if (!result.rowCount) throw new APIError("UNAUTHORIZED", { message: "Sign-in failed." });
          },
        },
      },
    },
    rateLimit: { enabled: false }, // Public auth routes apply atomic PostgreSQL limits.
  });
}

let provider: ReturnType<typeof createProvider> | undefined;
export function authentication() {
  const settings = foundationConfig();
  return settings ? provider ??= createProvider(settings) : null;
}
