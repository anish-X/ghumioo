import "server-only";
import { createHash } from "node:crypto";
import {
  generateAuthenticationOptions, generateRegistrationOptions,
  verifyAuthenticationResponse, verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { decodeClientDataJSON } from "@simplewebauthn/server/helpers";
import type { PoolClient } from "pg";
import { z } from "zod";
import { audit } from "@/server/database/audit";
import { currentOperator, FoundationError, operatorAssurance, readOperatorAssurance, withActor, type Actor, type OperatorIdentity } from "./authorization";
import { allowAuthAttempt } from "./limiter";

const encoded = (max: number) => z.string().min(1).max(max).regex(/^[A-Za-z0-9_-]+$/);
const credentialId = encoded(1400);
const credentialFields = {
  id: credentialId,
  rawId: credentialId,
  type: z.literal("public-key"),
  authenticatorAttachment: z.enum(["platform", "cross-platform"]).optional(),
  clientExtensionResults: z.object({}).transform(() => ({})),
};
const matchingCredentialIds = ({ id, rawId }: { id: string; rawId: string }) => id === rawId;
const resultFields = { ceremonyId: z.uuid() };
const clientData = { clientDataJSON: encoded(4096) };
export const operatorCommandInput = z.discriminatedUnion("operation", [
  z.object({ operation: z.literal("begin-registration"), code: encoded(43).length(43).optional() }),
  z.object({ operation: z.literal("begin-authentication") }),
  z.object({
    operation: z.literal("finish-registration"),
    ...resultFields,
    credential: z.object({
      ...credentialFields,
      response: z.object({ ...clientData, attestationObject: encoded(16000) }),
    }).refine(matchingCredentialIds, "Credential identifiers must match."),
  }),
  z.object({
    operation: z.literal("finish-authentication"),
    ...resultFields,
    credential: z.object({
      ...credentialFields,
      response: z.object({
        ...clientData,
        authenticatorData: encoded(4096),
        signature: encoded(4096),
        userHandle: encoded(128).nullish(),
      }),
    }).refine(matchingCredentialIds, "Credential identifiers must match."),
  }),
  z.object({ operation: z.literal("revoke-credential"), id: z.uuid() }),
]);
export type OperatorCommand = z.infer<typeof operatorCommandInput>;
type SecureOperator = Extract<OperatorIdentity, { mode: "webauthn" }>;
type Ceremony = { challenge: string; authorizationId: string | null };
type StoredCredential = { id: string; credentialId: string; publicKey: Buffer; counter: string; deviceType: "singleDevice" | "multiDevice" };
const challengeSeconds = 120;
export const maxOperatorCredentials = 5;
export const recommendedOperatorCredentials = 2;
const algorithms = [-7, -257]; // ES256 and RS256
const denied = { code: "ENROLLMENT_UNAVAILABLE" } as const;
const reverify = { code: "RECENT_VERIFICATION_REQUIRED" } as const;
const invalid = { code: "VERIFICATION_FAILED" } as const;
const expired = { code: "CHALLENGE_UNAVAILABLE" } as const;
const success = { ok: true } as const;

function digest(value: string) {
  return createHash("sha256").update(value).digest();
}

function userHandle(actor: Actor) {
  return digest(`ghumioo/webauthn/operator/${actor.id}`);
}

async function credentials(client: PoolClient, actor: Actor, operator: SecureOperator, lock = false) {
  const { rows } = await client.query<{
    id: string;
    credentialId: string;
    deviceType: "singleDevice" | "multiDevice";
    backedUp: boolean;
    createdAt: Date;
  }>(
    `SELECT id, credential_id AS "credentialId", device_type AS "deviceType", backed_up AS "backedUp", created_at AS "createdAt"
       FROM operator_credential
      WHERE user_id = $1 AND grant_id = $2 AND revoked_at IS NULL
      ORDER BY created_at, id
      ${lock ? "FOR UPDATE" : ""}`,
    [actor.id, operator.grantId],
  );
  return rows;
}

async function enrollmentAuthorization(client: PoolClient, actor: Actor, operator: SecureOperator, code: string) {
  const { rows: [authorization] } = await client.query<{ id: string }>(
    `SELECT id FROM operator_enrollment_authorization
     WHERE user_id = $1 AND grant_id = $2 AND auth_generation = $3 AND secret_digest = $4 AND expires_at > clock_timestamp()`,
    [actor.id, operator.grantId, operator.generation, digest(code)],
  );
  return authorization?.id;
}

async function startCeremony(
  client: PoolClient,
  actor: Actor,
  operator: SecureOperator,
  kind: "register" | "authenticate",
  challenge: string,
  authorizationId?: string,
) {
  await client.query("DELETE FROM operator_ceremony WHERE session_id = $1", [operator.sessionId]);
  const { rows: [ceremony] } = await client.query<{ id: string }>(
    `INSERT INTO operator_ceremony (session_id, user_id, grant_id, auth_generation, kind, challenge, authorization_id, created_at, expires_at)
     SELECT $1, $2, $3, $4, $5, $6, $7, issued_at, issued_at + make_interval(secs => $8)
       FROM (SELECT clock_timestamp() AS issued_at) t
     RETURNING id`,
    [operator.sessionId, actor.id, operator.grantId, operator.generation, kind, challenge, authorizationId ?? null, challengeSeconds],
  );
  if (!ceremony) throw new Error("Operator ceremony insert returned no row.");
  return ceremony.id;
}

async function consumeCeremony(client: PoolClient, operator: SecureOperator, id: string, kind: "register" | "authenticate") {
  const { rows: [ceremony] } = await client.query<Ceremony>(
    `DELETE FROM operator_ceremony WHERE session_id = $1 AND id = $2 AND grant_id = $3 AND auth_generation = $4
       AND kind = $5 AND expires_at > clock_timestamp() RETURNING challenge, authorization_id AS "authorizationId"`,
    [operator.sessionId, id, operator.grantId, operator.generation, kind],
  );
  return ceremony;
}

const verification = (operator: SecureOperator, ceremony: Ceremony) => ({
  expectedChallenge: ceremony.challenge,
  expectedOrigin: operator.origin.origin,
  expectedRPID: operator.rpId,
  requireUserVerification: true,
});

function topLevel(clientData: string) {
  try {
    const { crossOrigin, topOrigin } = decodeClientDataJSON(clientData);
    return (crossOrigin === undefined || crossOrigin === false) && topOrigin === undefined;
  } catch {
    return false;
  }
}

async function hasTotp(client: PoolClient, actor: Actor, operator: SecureOperator) {
  if (!operator.totp) return false;
  const { rowCount } = await client.query(
    "SELECT 1 FROM operator_totp_credential WHERE user_id = $1 AND grant_id = $2 AND revoked_at IS NULL", [actor.id, operator.grantId],
  );
  return Boolean(rowCount);
}

export function readOperatorSecurity(headers: Headers) {
  return withActor(headers, async (client, actor) => {
    const operator = await currentOperator(client, actor);
    if (operator?.mode !== "webauthn") throw new FoundationError("missing", "Operator security is unavailable.");
    const enrolled = await credentials(client, actor, operator);
    const assurance = await readOperatorAssurance(client, operator);
    const totpEnrolled = await hasTotp(client, actor, operator);
    return {
      verified: Boolean(assurance && assurance.factor !== "recovery"),
      recent: Boolean(assurance?.recent),
      factor: assurance?.factor ?? null,
      assuranceExpiresAt: assurance?.expiresAt ?? null,
      recommendedMinimum: recommendedOperatorCredentials,
      maximum: maxOperatorCredentials,
      totpEnabled: Boolean(operator.totp),
      totpEnrolled,
      credentials: enrolled.map(({ id, deviceType, backedUp, createdAt }) => ({
        id,
        deviceType,
        backedUp,
        createdAt,
      })),
    };
  });
}

export function executeOperatorCommand(headers: Headers, command: OperatorCommand) {
  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    const operator = await currentOperator(client, actor);
    if (operator?.mode !== "webauthn") return { code: "FORBIDDEN" } as const;
    if (!await allowAuthAttempt(`operator-${command.operation}`, "account", actor.id, 8, 60, client) ||
        !await allowAuthAttempt("operator", "account", actor.id, 60, 3600, client)) return { code: "RATE_LIMITED" } as const;

    switch (command.operation) {
      case "begin-registration": {
        const enrolled = await credentials(client, actor, operator);
        if (enrolled.length >= maxOperatorCredentials) return { code: "CREDENTIAL_LIMIT" } as const;
        const hasFactor = enrolled.length > 0 || await hasTotp(client, actor, operator);
        const authorizationId = command.code && !hasFactor
          ? await enrollmentAuthorization(client, actor, operator, command.code) : undefined;
        if (!hasFactor && !authorizationId) return denied;
        if (hasFactor && !await operatorAssurance(client, operator, "recent", "webauthn")) return reverify;
        const options = await generateRegistrationOptions({
          rpName: "Ghumioo", rpID: operator.rpId, userID: new Uint8Array(userHandle(actor)),
          userName: actor.email, userDisplayName: actor.name, timeout: challengeSeconds * 1000,
          attestationType: "none", supportedAlgorithmIDs: algorithms,
          authenticatorSelection: { userVerification: "required", residentKey: "preferred" },
          excludeCredentials: enrolled.map(({ credentialId: id }) => ({ id })),
        });
        const ceremonyId = await startCeremony(client, actor, operator, "register", options.challenge, authorizationId);
        return { ceremonyId, options };
      }
      case "begin-authentication": {
        const enrolled = await credentials(client, actor, operator);
        if (!enrolled.length) return denied;
        const options = await generateAuthenticationOptions({
          rpID: operator.rpId, userVerification: "required", timeout: challengeSeconds * 1000,
          allowCredentials: enrolled.map(({ credentialId: id }) => ({ id })),
        });
        const ceremonyId = await startCeremony(client, actor, operator, "authenticate", options.challenge);
        return { ceremonyId, options };
      }
      case "finish-registration": {
        const ceremony = await consumeCeremony(client, operator, command.ceremonyId, "register");
        if (!ceremony) return expired;
        const enrolled = await credentials(client, actor, operator, true);
        const hasFactor = enrolled.length > 0 || await hasTotp(client, actor, operator);
        if (enrolled.length >= maxOperatorCredentials || Boolean(ceremony.authorizationId) === hasFactor) return denied;
        if (!ceremony.authorizationId && !await operatorAssurance(client, operator, "recent", "webauthn")) return reverify;
        if (!topLevel(command.credential.response.clientDataJSON)) return invalid;
        const result = await verifyRegistrationResponse({
          response: command.credential, ...verification(operator, ceremony), expectedType: "webauthn.create",
          requireUserPresence: true, supportedAlgorithmIDs: algorithms,
        }).catch(() => null);
        if (!result?.verified || result.registrationInfo.fmt !== "none" ||
            result.registrationInfo.credential.id !== command.credential.id) return invalid;
        await assertSessionCurrent();
        const { registrationInfo: { credential, credentialDeviceType, credentialBackedUp } } = result;
        if (ceremony.authorizationId) {
          const authorization = await client.query(
            `DELETE FROM operator_enrollment_authorization WHERE id = $1 AND user_id = $2
             AND grant_id = $3 AND auth_generation = $4 AND expires_at > clock_timestamp()`,
            [ceremony.authorizationId, actor.id, operator.grantId, operator.generation],
          );
          if (!authorization.rowCount) return denied;
        }
        const { rows: [stored] } = await client.query<{ id: string }>(
          `INSERT INTO operator_credential (credential_id, user_id, grant_id, public_key, signature_counter, device_type, backed_up)
           VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (credential_id) DO NOTHING RETURNING id`,
          [credential.id, actor.id, operator.grantId, Buffer.from(credential.publicKey), credential.counter, credentialDeviceType, credentialBackedUp],
        );
        if (!stored) return invalid;
        await audit(client, actor, { type: "operator", action: "credential_enrolled", id: stored.id });
        return success;
      }
      case "finish-authentication": {
        const ceremony = await consumeCeremony(client, operator, command.ceremonyId, "authenticate");
        if (!ceremony) return expired;
        const { rows: [stored] } = await client.query<StoredCredential>(
          `SELECT id, credential_id AS "credentialId", public_key AS "publicKey", signature_counter AS counter, device_type AS "deviceType"
           FROM operator_credential
           WHERE user_id = $1 AND grant_id = $2 AND credential_id = $3 AND revoked_at IS NULL
           FOR UPDATE`,
          [actor.id, operator.grantId, command.credential.id],
        );
        const { userHandle: handle, ...assertion } = command.credential.response;
        if (!stored || (handle && handle !== userHandle(actor).toString("base64url")) || !topLevel(assertion.clientDataJSON)) return invalid;
        const result = await verifyAuthenticationResponse({
          response: { ...command.credential, response: assertion }, ...verification(operator, ceremony), expectedType: "webauthn.get",
          credential: {
            id: stored.credentialId,
            publicKey: new Uint8Array(stored.publicKey),
            // Synchronized copies can report independent counters. Keep the high-water mark without blocking a valid copy.
            counter: stored.deviceType === "multiDevice" ? 0 : Number(stored.counter),
          },
        }).catch(() => null);
        if (!result?.verified || result.authenticationInfo.credentialDeviceType !== stored.deviceType) return invalid;
        await assertSessionCurrent();
        await client.query(
          "UPDATE operator_credential SET signature_counter = greatest(signature_counter, $2), backed_up = $3 WHERE id = $1",
          [stored.id, result.authenticationInfo.newCounter, result.authenticationInfo.credentialBackedUp],
        );
        await client.query("DELETE FROM operator_assurance WHERE session_id = $1", [operator.sessionId]);
        await client.query(
          `INSERT INTO operator_assurance (session_id, user_id, grant_id, auth_generation, credential_id, verified_at, expires_at
             ${operator.totp ? ", verification_origin" : ""})
           SELECT $1, $2, $3, $4, $5, verified_at, verified_at + interval '30 minutes'${operator.totp ? ", $6" : ""}
             FROM (SELECT clock_timestamp() AS verified_at) t`,
          [operator.sessionId, actor.id, operator.grantId, operator.generation, stored.id,
            ...(operator.totp ? [operator.origin.origin] : [])],
        );
        await audit(client, actor, { type: "operator", action: "strong_authentication", id: stored.id });
        return success;
      }
      case "revoke-credential": {
        if (!await operatorAssurance(client, operator, "recent", "webauthn")) return reverify;
        const { rows: [target] } = await client.query<{ id: string; revokedAt: Date | null }>(
          `SELECT id, revoked_at AS "revokedAt" FROM operator_credential
            WHERE id = $1 AND user_id = $2 AND grant_id = $3 FOR UPDATE`,
          [command.id, actor.id, operator.grantId],
        );
        if (!target) return { code: "FORBIDDEN" } as const;
        if (target.revokedAt) {
          await assertSessionCurrent();
          return success;
        }
        const enrolled = await credentials(client, actor, operator, true);
        if (enrolled.length <= 1) {
          if (await allowAuthAttempt("operator-last-credential-audit", "account", actor.id, 1, 3600, client)) {
            await audit(client, actor, { type: "operator", action: "last_credential_removal_blocked", id: command.id });
          }
          return { code: "LAST_CREDENTIAL" } as const;
        }
        await assertSessionCurrent();
        await client.query("UPDATE operator_credential SET revoked_at = clock_timestamp() WHERE id = $1", [command.id]);
        await client.query("DELETE FROM operator_ceremony WHERE user_id = $1", [actor.id]);
        await client.query("DELETE FROM operator_assurance WHERE user_id = $1", [actor.id]);
        if (operator.totp) await client.query("DELETE FROM operator_totp_pending WHERE user_id = $1", [actor.id]);
        await audit(client, actor, { type: "operator", action: "credential_revoked", id: command.id });
        return success;
      }
    }
  }, { lockIdentity: true });
}
