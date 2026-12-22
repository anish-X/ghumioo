import { randomBytes, randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { sealTotpSecret } from "@/server/auth/operator-totp-crypto";
import { readOperatorTotpKeys } from "@/server/auth/operator-totp-keys";

// Domain suites control assurance age in their disposable database. The operator
// security suite exercises the actual QR enrollment and verification endpoints.
export async function seedOperatorTotpAssurance(
  app: { baseURL: string; admin: Pool; env: { OPERATOR_TOTP_KEYS?: string } },
  userId: string, verifiedSecondsAgo = 10,
  productionShapedOrigin?: "https://ghumioo.com",
) {
  const localOrigin = new URL(app.baseURL);
  const origin = new URL(productionShapedOrigin ?? app.baseURL);
  const key = readOperatorTotpKeys(app.env.OPERATOR_TOTP_KEYS)?.entries().next().value;
  if (localOrigin.hostname !== "localhost" || !key) throw new Error("Use the isolated localhost TOTP fixture.");
  const [keyId, encryptionKey] = key;
  const { rows: [current] } = await app.admin.query<{ sessionId: string; grantId: string; generation: number; credentialId: string | null }>(
    `SELECT s.id AS "sessionId", p.grant_id AS "grantId", u.decision_auth_generation AS generation, t.id AS "credentialId"
       FROM "session" s JOIN "user" u ON u.id = s."userId"
       JOIN platform_administrator p ON p.user_id = u.id
       LEFT JOIN operator_totp_credential t ON (t.user_id, t.grant_id) = (p.user_id, p.grant_id) AND t.revoked_at IS NULL
      WHERE s."userId" = $1 ORDER BY s."createdAt" DESC LIMIT 1`,
    [userId],
  );
  if (!current) throw new Error("Provision the operator fixture first.");
  const credentialId = current.credentialId ?? randomUUID();
  if (!current.credentialId) {
    const sealed = sealTotpSecret(randomBytes(20), encryptionKey, { id: credentialId, userId, grantId: current.grantId, origin: origin.origin });
    await app.admin.query(`INSERT INTO operator_totp_credential (id, user_id, grant_id, origin, key_id, sealed_secret, last_step)
      VALUES ($1, $2, $3, $4, $5, $6, 0)`, [credentialId, userId, current.grantId, origin.origin, keyId, sealed]);
  }
  await app.admin.query("DELETE FROM operator_assurance WHERE session_id = $1", [current.sessionId]);
  await app.admin.query(`INSERT INTO operator_assurance
      (session_id, user_id, grant_id, auth_generation, totp_credential_id, verified_at, expires_at, verification_origin)
    SELECT $1, $2, $3, $4, $5, v, v + interval '25 minutes', $7
      FROM (SELECT clock_timestamp() - make_interval(secs => $6) AS v) t`,
  [current.sessionId, userId, current.grantId, current.generation, credentialId, verifiedSecondsAgo, origin.origin]);
}
