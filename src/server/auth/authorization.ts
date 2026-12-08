import "server-only";
import { getSessionCookie } from "better-auth/cookies";
import type { PoolClient } from "pg";
import { cache } from "react";
import { transaction } from "@/server/database/connection";
import { authentication } from "./provider";
import { foundationConfig } from "@/server/database/environment";
import { localDemo, localDemoPreview } from "@/server/database/environment-config";

export class FoundationError extends Error {
  constructor(readonly code: "unauthenticated" | "forbidden" | "missing" | "invalid" | "conflict" | "limited", message: string) {
    super(message);
  }
}

export interface Actor {
  id: string;
  name: string;
  email: string;
}

// React only shares this lookup within the current render. The transaction
// below still checks live account and session state for every operation.
const resolveSession = cache(async (headers: Headers) => {
  const auth = authentication();
  const demo = process.env.GHUMIOO_LOCAL_DEMO === "true" ? foundationConfig() : null;
  const cookie = demo?.preview ? localDemoPreview.cookiePrefix : localDemo.cookiePrefix;
  if (!auth || !getSessionCookie(headers, demo ? { cookiePrefix: cookie } : undefined)) {
    throw new FoundationError("unauthenticated", "Sign in to continue.");
  }
  if (demo && headers.get("host") !== demo.origin.host) {
    throw new FoundationError("forbidden", "Use the local demo origin.");
  }

  const session = await auth.api.getSession({ headers, query: { disableCookieCache: true, disableRefresh: true } });
  if (!session) throw new FoundationError("unauthenticated", "Sign in to continue.");
  return { userId: session.user.id, sessionId: session.session.id };
});

export async function withActor<T>(
  headers: Headers, work: (client: PoolClient, actor: Actor, assertSessionCurrent: () => Promise<void>) => Promise<T>,
  options?: { lockIdentity: boolean },
) {
  const { userId, sessionId } = await resolveSession(headers);
  return transaction(async (client) => {
    const { rows: [actor] } = await client.query<Actor>(
      `SELECT u.id, u.name, u.email
         FROM "user" u JOIN "session" s ON s."userId" = u.id
        WHERE u.id = $1 AND s.id = $2 AND s."expiresAt" > clock_timestamp()
          AND u.status = 'active' AND u."emailVerified"
        ${options?.lockIdentity ? "FOR UPDATE OF u FOR SHARE OF s" : "FOR SHARE OF u, s"}`,
      [userId, sessionId],
    );
    if (!actor) throw new FoundationError("unauthenticated", "Sign in to continue.");
    return work(client, actor, async () => {
      const { rowCount } = await client.query(
        `SELECT 1 FROM "session" WHERE id = $1 AND "userId" = $2 AND "expiresAt" > clock_timestamp()`, [sessionId, actor.id],
      );
      if (!rowCount) throw new FoundationError("unauthenticated", "Sign in to continue.");
    });
  });
}

export async function currentActor(headers: Headers) {
  try {
    return await withActor(headers, async (_client, actor) => actor);
  } catch (error) {
    if (error instanceof FoundationError && error.code === "unauthenticated") return null;
    throw error;
  }
}

export async function hasPlatformAccess(client: PoolClient, actor: Actor) {
  // Public operations stay closed until a phishing-resistant MFA gate is deployed.
  if (!foundationConfig()?.local) return false;
  const { rowCount } = await client.query("SELECT 1 FROM platform_administrator WHERE user_id = $1", [actor.id]);
  return rowCount === 1;
}

export async function requirePlatformAccess(client: PoolClient, actor: Actor) {
  if (!await hasPlatformAccess(client, actor)) throw new FoundationError("forbidden", "This operation requires platform administrator access.");
}
