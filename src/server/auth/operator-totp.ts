import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import qrcode from "qrcode-generator";
import { z } from "zod";
import { audit } from "@/server/database/audit";
import { queueMail } from "@/server/email/outbox";
import { currentOperator, operatorAssurance, readOperatorAssurance, withActor, type OperatorIdentity } from "./authorization";
import { allowAuthAttempt } from "./limiter";
import {
  generateRecoveryCodes, matchingTotpStep, openTotpSecret, recoveryDigest, sealTotpSecret, totpSetupKey, totpUri,
} from "./operator-totp-crypto";
import { readOperatorTotpKeys } from "./operator-totp-keys";

const digits = z.string().regex(/^[0-9]{6}$/);
export const operatorTotpCommandInput = z.discriminatedUnion("operation", [
  z.object({ operation: z.literal("totp-begin"), code: z.string().regex(/^[A-Za-z0-9_-]{43}$/).optional() }),
  z.object({ operation: z.literal("totp-confirm"), enrollmentId: z.uuid(), code: digits }),
  z.object({ operation: z.literal("totp-cancel"), enrollmentId: z.uuid() }),
  z.object({ operation: z.literal("totp-verify"), code: digits }),
  z.object({ operation: z.literal("totp-recover"), code: z.string().regex(/^[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{8}){3}$/) }),
  z.object({ operation: z.literal("totp-regenerate") }),
]);

type Command = z.infer<typeof operatorTotpCommandInput>;
type Stored = { id: string; origin: string; keyId: string; sealed: Buffer; lastStep: string };
type Pending = Pick<Stored, "id" | "keyId" | "sealed"> & { authorizationId: string | null };
type SecureOperator = Exclude<OperatorIdentity, { mode: "fixture" }>;

const denied = { code: "ENROLLMENT_UNAVAILABLE" } as const;
const invalid = { code: "VERIFICATION_FAILED" } as const;
const recent = { code: "RECENT_VERIFICATION_REQUIRED" } as const;
const success = { ok: true } as const;

async function storeRecoveryCodes(client: PoolClient, credentialId: string) {
  const codes = generateRecoveryCodes();
  await client.query(
    `INSERT INTO operator_totp_recovery (credential_id, digest)
     SELECT $1, digest FROM unnest($2::bytea[]) AS digest`,
    [credentialId, codes.map(recoveryDigest)],
  );
  return codes;
}

async function revokeTotp(client: PoolClient, userId: string, credentialId: string) {
  await client.query("UPDATE operator_totp_credential SET revoked_at = clock_timestamp() WHERE id = $1", [credentialId]);
  await client.query("DELETE FROM operator_totp_recovery WHERE credential_id = $1", [credentialId]);
  await client.query("DELETE FROM operator_assurance WHERE user_id = $1", [userId]);
  await client.query("DELETE FROM operator_ceremony WHERE user_id = $1", [userId]);
  await client.query("DELETE FROM operator_totp_pending WHERE user_id = $1", [userId]);
  await client.query("DELETE FROM operator_enrollment_authorization WHERE user_id = $1", [userId]);
}

async function storeAssurance(
  client: PoolClient, userId: string, operator: SecureOperator, credentialId: string, recovery: boolean,
) {
  await client.query("DELETE FROM operator_assurance WHERE session_id = $1", [operator.sessionId]);
  await client.query(
    `INSERT INTO operator_assurance
       (session_id, user_id, grant_id, auth_generation, totp_credential_id, verified_at, expires_at, recovery, verification_origin)
     SELECT $1, $2, $3, $4, $5, t.at, t.at + interval '30 minutes', $6, $7 FROM (SELECT clock_timestamp() AS at) t`,
    [operator.sessionId, userId, operator.grantId, operator.generation, credentialId, recovery, operator.origin.origin],
  );
}

export function readOperatorTotpSecurity(headers: Headers) {
  return withActor(headers, async (client, actor) => {
    const operator = await currentOperator(client, actor);
    if (operator?.mode !== "totp") return null;
    if (!operator.totp) return { available: false } as const;
    const assurance = await readOperatorAssurance(client, operator);
    const { rowCount } = await client.query(
      "SELECT 1 FROM operator_totp_credential WHERE user_id = $1 AND grant_id = $2 AND revoked_at IS NULL",
      [actor.id, operator.grantId],
    );
    return {
      available: true,
      enrolled: Boolean(rowCount),
      verified: Boolean(assurance && !assurance.recovery),
      recent: Boolean(assurance?.recent),
      recoveryVerified: Boolean(assurance?.recovery),
    } as const;
  });
}

export function executeOperatorTotpCommand(headers: Headers, command: Command, source: string) {
  return withActor(headers, async (client, actor, assertSessionCurrent) => {
    const operator = await currentOperator(client, actor);
    const keys = readOperatorTotpKeys(process.env.OPERATOR_TOTP_KEYS);
    const sealingKey = keys?.entries().next().value;
    if (!operator || operator.mode === "fixture" || !operator.totp || !keys || !sealingKey) return { code: "FORBIDDEN" } as const;
    if (!await allowAuthAttempt("operator-totp", "ip", source, 30, 60, client) ||
        !await allowAuthAttempt(command.operation, "account", actor.id, 6, 60, client) ||
        !await allowAuthAttempt("operator-totp", "account", actor.id, 35, 3600, client)) {
      return { code: "RATE_LIMITED" } as const;
    }

    const { grantId, sessionId, generation } = operator;
    const origin = operator.origin.origin;
    const binding = [actor.id, grantId, sessionId, generation, origin];
    const context = { userId: actor.id, grantId, origin };
    const { rows: [active] } = await client.query<Stored>(
      `SELECT id, origin, key_id AS "keyId", sealed_secret AS sealed, last_step AS "lastStep"
         FROM operator_totp_credential WHERE user_id = $1 AND grant_id = $2 AND revoked_at IS NULL`,
      [actor.id, grantId],
    );
    const notify = async () => {
      const notification = randomUUID();
      await queueMail(client, "operator_authenticator_activity", {
        to: actor.email, link: new URL("/account/security", origin).href,
      }, new Date(Date.now() + 60 * 60_000), notification);
      return notification;
    };

    switch (command.operation) {
      case "totp-begin": {
        let authorizationId: string | undefined;
        if (active) {
          if (!await operatorAssurance(client, operator, "recent")) return recent;
        } else {
          if (!command.code) return denied;
          const digest = createHash("sha256").update("ghumioo/operator-totp-enrollment/v1:").update(command.code).digest();
          const { rows: [authorization] } = await client.query<{ id: string }>(
            `SELECT id FROM operator_enrollment_authorization WHERE user_id = $1 AND grant_id = $2
              AND auth_generation = $3 AND factor = 'totp' AND secret_digest = $4 AND expires_at > clock_timestamp()`,
            [actor.id, grantId, generation, digest],
          );
          if (!authorization) return denied;
          authorizationId = authorization.id;
        }
        const id = randomUUID();
        const secret = randomBytes(20);
        const [keyId, key] = sealingKey;
        const sealed = sealTotpSecret(secret, key, { ...context, id });
        const setupKey = totpSetupKey(secret);
        const qr = qrcode(0, "M");
        qr.addData(totpUri(actor.email, setupKey));
        qr.make();
        await assertSessionCurrent();
        await client.query("DELETE FROM operator_totp_pending WHERE user_id = $1", [actor.id]);
        const { rows: [pending] } = await client.query<{ expiresAt: Date }>(
          `INSERT INTO operator_totp_pending
             (user_id, grant_id, session_id, auth_generation, origin, id, authorization_id, key_id, sealed_secret, created_at, expires_at)
           SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9, t.at, LEAST(t.at + interval '5 minutes', a.expires_at)
             FROM (SELECT clock_timestamp() AS at) t
             LEFT JOIN operator_enrollment_authorization a ON a.id = $7
            WHERE $7::uuid IS NULL OR a.expires_at > t.at
           RETURNING expires_at AS "expiresAt"`,
          [...binding, id, authorizationId ?? null, keyId, sealed],
        );
        if (!pending) return denied;
        return { enrollmentId: id, setupKey, qr: qr.createDataURL(5), expiresAt: pending.expiresAt.toISOString() };
      }
      case "totp-cancel":
        await client.query(
          `DELETE FROM operator_totp_pending WHERE user_id = $1 AND grant_id = $2 AND session_id = $3
             AND auth_generation = $4 AND origin = $5 AND id = $6`,
          [...binding, command.enrollmentId],
        );
        return success;
      case "totp-confirm": {
        const { rows: [pending] } = await client.query<Pending>(
          `SELECT id, key_id AS "keyId", sealed_secret AS sealed, authorization_id AS "authorizationId"
             FROM operator_totp_pending WHERE user_id = $1 AND grant_id = $2 AND session_id = $3
              AND auth_generation = $4 AND origin = $5 AND id = $6 AND expires_at > clock_timestamp()`,
          [...binding, command.enrollmentId],
        );
        if (!pending) return { code: "CHALLENGE_UNAVAILABLE" } as const;
        if (pending.authorizationId) {
          if (active) return denied;
        } else if (!await operatorAssurance(client, operator, "recent")) {
          return recent;
        }
        const secret = openTotpSecret(pending.sealed, keys.get(pending.keyId), { ...context, id: pending.id });
        const step = secret && matchingTotpStep(secret, command.code, Date.now());
        if (step === undefined) return invalid;
        await assertSessionCurrent();
        const consumed = await client.query(
          "DELETE FROM operator_totp_pending WHERE id = $1 AND expires_at > clock_timestamp()", [pending.id],
        );
        if (!consumed.rowCount) return { code: "CHALLENGE_UNAVAILABLE" } as const;
        if (pending.authorizationId) {
          const authorized = await client.query(
            `DELETE FROM operator_enrollment_authorization WHERE id = $1 AND user_id = $2 AND grant_id = $3
               AND auth_generation = $4 AND factor = 'totp' AND expires_at > clock_timestamp()`,
            [pending.authorizationId, actor.id, grantId, generation],
          );
          if (!authorized.rowCount) return denied;
        }
        if (active) {
          await revokeTotp(client, actor.id, active.id);
          await client.query('DELETE FROM "session" WHERE "userId" = $1 AND id <> $2', [actor.id, sessionId]);
        } else {
          await client.query("DELETE FROM operator_assurance WHERE session_id = $1", [sessionId]);
        }
        await client.query(
          `INSERT INTO operator_totp_credential (id, user_id, grant_id, origin, key_id, sealed_secret, last_step)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [pending.id, actor.id, grantId, origin, pending.keyId, pending.sealed, step],
        );
        const recoveryCodes = await storeRecoveryCodes(client, pending.id);
        await audit(client, actor, { type: "operator", action: active ? "totp_replaced" : "totp_enrolled", id: pending.id });
        return { recoveryCodes, notification: await notify() };
      }
      case "totp-verify":
      case "totp-recover": {
        if (!active || active.origin !== origin) return invalid;
        const secret = openTotpSecret(active.sealed, keys.get(active.keyId), { ...context, id: active.id });
        if (!secret) return invalid;
        await assertSessionCurrent();
        const recovery = command.operation === "totp-recover";
        if (recovery) {
          const consumed = await client.query("DELETE FROM operator_totp_recovery WHERE credential_id = $1 AND digest = $2",
            [active.id, recoveryDigest(command.code)]);
          if (!consumed.rowCount) return invalid;
        } else {
          const step = matchingTotpStep(secret, command.code, Date.now(), Number(active.lastStep));
          if (step === undefined) return invalid;
          const consumed = await client.query(
            "UPDATE operator_totp_credential SET last_step = $2 WHERE id = $1 AND revoked_at IS NULL AND last_step < $2",
            [active.id, step],
          );
          if (!consumed.rowCount) return invalid;
        }
        await storeAssurance(client, actor.id, operator, active.id, recovery);
        await audit(client, actor, { type: "operator", action: recovery ? "totp_recovery_used" : "totp_verified", id: active.id });
        return recovery ? { ...success, notification: await notify() } : success;
      }
      case "totp-regenerate": {
        if (!active || active.origin !== origin) return denied;
        if (!await operatorAssurance(client, operator, "recent")) return recent;
        await assertSessionCurrent();
        await client.query("DELETE FROM operator_totp_recovery WHERE credential_id = $1", [active.id]);
        await client.query("DELETE FROM operator_assurance WHERE totp_credential_id = $1 AND recovery", [active.id]);
        const recoveryCodes = await storeRecoveryCodes(client, active.id);
        await audit(client, actor, { type: "operator", action: "totp_recovery_regenerated", id: active.id });
        return { recoveryCodes, notification: await notify() };
      }
    }
  }, { lockIdentity: true });
}
