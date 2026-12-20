import "server-only";
import { getSessionCookie } from "better-auth/cookies";
import type { PoolClient } from "pg";
import { cache } from "react";
import { transaction } from "@/server/database/connection";
import { authentication } from "./provider";
import { foundationConfig } from "@/server/database/environment";
import { localDemo, localDemoPreview } from "@/server/database/environment-config";
import { operatorEnvironment } from "./operator-environment";
import { readOperatorTotpKeys } from "./operator-totp-keys";

export class FoundationError extends Error {
  constructor(
    readonly code:
      | "unauthenticated"
      | "forbidden"
      | "missing"
      | "invalid"
      | "conflict"
      | "limited"
      | "operator_mfa"
      | "contact_verification_required",
    message: string,
    readonly reason?: "required" | "recent",
    readonly factor?: OperatorFactorRequirement,
  ) {
    super(message);
  }
}

export interface Actor {
  id: string;
  name: string;
  email: string;
}

export type OperatorAssuranceLevel = "current" | "recent";
export type OperatorFactorRequirement = "webauthn" | "webauthn-or-totp";
export type PlatformAccessOptions = { assurance?: OperatorAssuranceLevel; factor?: OperatorFactorRequirement };
type OperatorFactor = "webauthn" | "totp" | "recovery";

const actorSessions = new WeakMap<Actor, {
  client: PoolClient;
  id: string;
  generation: number;
  host: string | null;
  inProcessHeaders: boolean;
}>();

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
    const { rows: [identity] } = await client.query<Actor & { generation: number }>(
      `SELECT u.id, u.name, u.email, u.decision_auth_generation AS generation
         FROM "user" u JOIN "session" s ON s."userId" = u.id
        WHERE u.id = $1 AND s.id = $2 AND s."expiresAt" > clock_timestamp()
          AND u.status = 'active' AND u."emailVerified"
        ${options?.lockIdentity ? "FOR UPDATE OF u FOR SHARE OF s" : "FOR SHARE OF u, s"}`,
      [userId, sessionId],
    );
    if (!identity) throw new FoundationError("unauthenticated", "Sign in to continue.");
    const { generation, ...actor } = identity;
    actorSessions.set(actor, {
      client,
      id: sessionId,
      generation,
      host: headers.get("host"),
      inProcessHeaders: headers.constructor === Headers,
    });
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

export function actorSessionMeta(client: PoolClient, actor: Actor) {
  const session = actorSessions.get(actor);
  if (!session || session.client !== client) return null;
  return { sessionId: session.id, generation: session.generation };
}

export async function currentOperator(client: PoolClient, actor: Actor) {
  const environment = operatorEnvironment();
  const session = actorSessions.get(actor);
  if (!environment || session?.client !== client) return;
  const hostMatches = session.host === environment.origin.host ||
    (environment.mode === "fixture" && environment.inProcessTest && session.inProcessHeaders && session.host === null);
  if (!hostMatches) return;
  const { rows: [grant] } = await client.query<{ id: string | null }>(
    `SELECT lock_platform_operator($1) AS id FROM "session"
     WHERE id = $2 AND "userId" = $1 AND "expiresAt" > clock_timestamp()`, [actor.id, session.id],
  );
  if (grant?.id) return { ...environment, grantId: grant.id, sessionId: session.id, generation: session.generation };
}

export type OperatorIdentity = NonNullable<Awaited<ReturnType<typeof currentOperator>>>;

export async function readOperatorAssurance(
  client: PoolClient,
  operator: OperatorIdentity,
) {
  const dual = operator.mode !== "fixture" && operator.totp;
  const params: unknown[] = [operator.sessionId, operator.grantId, operator.generation];
  const { rows: [assurance] } = await client.query<{ expiresAt: Date; recent: boolean; factor: OperatorFactor }>(
    dual ? `SELECT a.expires_at AS "expiresAt",
               CASE WHEN a.recovery THEN 'recovery' WHEN w.id IS NOT NULL THEN 'webauthn' ELSE 'totp' END AS factor,
               NOT a.recovery AND a.verified_at > clock_timestamp() - interval '5 minutes' AS recent
             FROM operator_assurance a
             LEFT JOIN operator_credential w ON w.id = a.credential_id
             LEFT JOIN operator_totp_credential t ON t.id = a.totp_credential_id
            WHERE a.session_id = $1 AND a.grant_id = $2 AND a.auth_generation = $3
              AND a.expires_at > clock_timestamp()
              AND (a.verification_origin IS NULL OR a.verification_origin = $4)
              AND ((w.id IS NOT NULL AND w.revoked_at IS NULL)
                OR (t.id IS NOT NULL AND t.revoked_at IS NULL AND t.origin = $4 AND t.key_id = ANY($5::text[])))`
      : `SELECT a.expires_at AS "expiresAt", 'webauthn' AS factor,
                a.verified_at > clock_timestamp() - interval '5 minutes' AS recent
           FROM operator_assurance a JOIN operator_credential c ON c.id = a.credential_id
          WHERE a.session_id = $1 AND a.grant_id = $2 AND a.auth_generation = $3
            AND c.revoked_at IS NULL AND a.expires_at > clock_timestamp()`,
    dual ? [...params, operator.origin.origin, [...(readOperatorTotpKeys(process.env.OPERATOR_TOTP_KEYS)?.keys() ?? [])]]
      : params,
  );
  return assurance;
}

export async function operatorAssurance(
  client: PoolClient,
  operator: OperatorIdentity,
  level: OperatorAssuranceLevel = "current",
  factor: OperatorFactorRequirement = "webauthn",
) {
  const assurance = await readOperatorAssurance(client, operator);
  return Boolean(assurance && (level === "current" || assurance.recent) &&
    (assurance.factor === "webauthn" || (factor === "webauthn-or-totp" && assurance.factor === "totp")));
}

export async function hasPlatformAccess(client: PoolClient, actor: Actor, factor?: OperatorFactorRequirement) {
  const operator = await currentOperator(client, actor);
  return Boolean(operator && (operator.mode === "fixture" || await operatorAssurance(client, operator, "current", factor)));
}

export async function requirePlatformAccess(
  client: PoolClient,
  actor: Actor,
  options?: PlatformAccessOptions,
) {
  if (typeof options === "function") {
    throw new TypeError("Pass an explicit PlatformAccessOptions object to requirePlatformAccess.");
  }
  const assurance = options?.assurance ?? "current";
  const operator = await currentOperator(client, actor);
  if (!operator) throw new FoundationError("forbidden", "This operation requires platform administrator access.");
  const factor = operator.mode !== "fixture" && operator.totp && options?.factor === "webauthn-or-totp"
    ? "webauthn-or-totp" : "webauthn";
  if (operator.mode !== "fixture" && !await operatorAssurance(client, operator, assurance, factor)) {
    const authenticator = factor === "webauthn" ? "your passkey or security key" : "your passkey or authenticator app";
    throw new FoundationError(
      "operator_mfa",
      assurance === "recent"
        ? `Verify with ${authenticator} again to continue.`
        : `Verify with ${authenticator} to continue.`,
      assurance === "recent" ? "recent" : "required",
      factor,
    );
  }
}

export function operatorMfaEnabled() {
  const environment = operatorEnvironment();
  return Boolean(environment && environment.mode !== "fixture");
}

export async function requireOperatorOversightAccess(
  client: PoolClient,
  actor: Actor,
  options?: PlatformAccessOptions,
) {
  if (operatorMfaEnabled()) {
    await requirePlatformAccess(client, actor, options);
  }
}

export async function requireUnconflictedOperator(
  client: PoolClient,
  actor: Actor,
  targetOrganizationId?: string | null,
) {
  const { rowCount } = await client.query(
    `SELECT 1 FROM organization_membership
      WHERE user_id = $1 AND (status = 'active' OR ($2::uuid IS NOT NULL AND organization_id = $2))
      LIMIT 1`,
    [actor.id, targetOrganizationId ?? null],
  );
  if (rowCount) {
    throw new FoundationError("forbidden", "Supplier organization affiliation prevents performing this platform operation.");
  }
}
