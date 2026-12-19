import { createHash, randomBytes } from "node:crypto";
import { Client } from "pg";

const loopbackHosts = new Set(["127.0.0.1", "localhost", "[::1]"]);
const scope = process.argv[2];
const command = process.argv[3];
const totp = command === "enroll-totp" || command === "recover-totp";
const operation = totp ? command.replace("-totp", "") : command;
const email = process.argv[4]?.trim().toLowerCase();
const confirmFlag = process.argv[5];
const hosted = scope === "--production";

if (process.env.NODE_ENV === "production" || process.env.VERCEL === "1" || process.env.GHUMIOO_LOCAL_DEMO === "true") {
  throw new Error("Hosted, production and persistent demo environments are disabled for local operator security maintenance.");
}

if ((!hosted && scope !== "--local" && scope !== "--test") || (operation !== "enroll" && operation !== "recover") ||
    !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  throw new Error(
    "Usage: node scripts/operator-security.mjs <--local|--test|--production> <enroll|recover|enroll-totp|recover-totp> <operator-email> [confirmation]",
  );
}

if (operation === "enroll" && (hosted
  ? process.argv.length !== 6 || confirmFlag !== `--confirm-enroll=${email}`
  : process.argv.length !== 5)) {
  throw new Error(hosted ? "Production enrollment requires --confirm-enroll=<operator-email>."
    : "Bootstrap enrollment accepts no extra arguments.");
}

if (operation === "recover") {
  if (process.argv.length !== 6 || confirmFlag !== `--confirm-recover=${email}`) {
    throw new Error("Offline recovery requires explicit confirmation: --confirm-recover=<operator-email>.");
  }
}

const connectionString = process.env.MIGRATION_DATABASE_URL;
if (!connectionString || !URL.canParse(connectionString)) {
  throw new Error("Set MIGRATION_DATABASE_URL to the verified direct migration owner connection.");
}

const target = new URL(connectionString);
if (!["postgres:", "postgresql:"].includes(target.protocol) || target.hash || !target.username) {
  throw new Error("Operator security maintenance requires a PostgreSQL migration URL.");
}
if (hosted) {
  if (target.hostname !== "ep-muddy-bar-bian8sh3.c-5.ap-southeast-1.aws.neon.tech" ||
      (target.port && target.port !== "5432") || target.pathname !== "/neondb" ||
      target.username !== "neondb_owner" || !target.password || target.search !== "?sslmode=verify-full" ||
      process.env.DATABASE_URL || process.env.NODE_TLS_REJECT_UNAUTHORIZED === "0") {
    throw new Error("Use the direct TLS-verified production owner URL from an owner-only shell without DATABASE_URL.");
  }
} else if (!loopbackHosts.has(target.hostname) || target.search || target.pathname === "/ghumioo_demo") {
  throw new Error("Operator security maintenance requires a bare loopback PostgreSQL migration URL.");
}

if (scope === "--local") {
  const runtime = URL.canParse(process.env.DATABASE_URL ?? "") ? new URL(process.env.DATABASE_URL) : null;
  if (target.hostname !== "127.0.0.1" || target.port !== "55432" || target.pathname !== "/ghumioo_dev" ||
      target.username !== "ghumioo_migrator" ||
      (runtime && (runtime.host !== target.host || runtime.pathname !== target.pathname || runtime.username !== "ghumioo_app"))) {
    throw new Error("Local operator security maintenance requires the project-owned development database from pnpm dev:setup.");
  }
} else if (!hosted && !/^\/[a-z0-9_]+_test$/i.test(target.pathname)) {
  throw new Error("Test operator security maintenance requires a dedicated loopback _test database.");
}

const expectedDatabase = target.pathname.slice(1);
const expectedUser = decodeURIComponent(target.username);
const enrollmentCode = randomBytes(32).toString("base64url");
const secretDigest = createHash("sha256").update(totp ? "ghumioo/operator-totp-enrollment/v1:" : "").update(enrollmentCode).digest();

const client = new Client({ connectionString });
await client.connect();
try {
  await client.query(`BEGIN;
    SET LOCAL statement_timeout = '10s';
    SET LOCAL lock_timeout = '5s';
    SET LOCAL idle_in_transaction_session_timeout = '15s'`);

  const { rows: [authority] } = await client.query(
    `SELECT current_database() AS database,
            current_user AS role,
            pg_catalog.pg_get_userbyid(c.relowner) AS owner,
            has_table_privilege(current_user, 'public.operator_enrollment_authorization', 'INSERT') AS writable
       FROM pg_catalog.pg_class c
       JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = 'operator_enrollment_authorization'`,
  );
  if (!authority || authority.database !== expectedDatabase || authority.role !== expectedUser ||
      authority.owner !== authority.role || !authority.writable) {
    throw new Error("Operator security maintenance requires the migration owner role on the verified target database.");
  }

  // Canonical lock order: user (FOR UPDATE) -> platform_administrator (FOR UPDATE) -> operator_credential (FOR UPDATE).
  const { rows: [user] } = await client.query(
    `SELECT id, decision_auth_generation AS generation
       FROM public."user"
      WHERE email = $1 AND "emailVerified" AND status = 'active'
      FOR UPDATE`,
    [email],
  );
  if (!user) {
    throw new Error("An active, verified operator account is required.");
  }

  const { rows: [grant] } = await client.query(
    `SELECT grant_id AS id FROM public.platform_administrator WHERE user_id = $1 FOR UPDATE`,
    [user.id],
  );
  if (!grant) {
    throw new Error("Account does not hold a platform administrator grant. Provision authority separately first.");
  }

  const { rows: activeCredentials } = await client.query(
    `SELECT id FROM public.operator_credential WHERE user_id = $1 AND grant_id = $2 AND revoked_at IS NULL FOR UPDATE`,
    [user.id, grant.id],
  );

  const { rows: [schema] } = await client.query(
    "SELECT to_regclass('public.operator_totp_credential') IS NOT NULL AS totp",
  );
  if (totp && !schema.totp) throw new Error("TOTP maintenance requires the administrator TOTP migration.");

  if (operation === "enroll") {
    const activeTotp = schema.totp && (await client.query(
      "SELECT 1 FROM public.operator_totp_credential WHERE user_id = $1 AND grant_id = $2 AND revoked_at IS NULL FOR UPDATE",
      [user.id, grant.id],
    )).rowCount;
    if (activeCredentials.length || activeTotp) {
      throw new Error(
        "Operator already has active authenticators. Verify an existing factor to add one, or run deliberate offline recovery.",
      );
    }
  }
  let revokedCredentials = 0;
  let revokedSessions = 0;
  if (operation === "recover") {
    await client.query(`SELECT id FROM public.operator_credential WHERE user_id = $1 FOR UPDATE`, [user.id]);
    revokedCredentials = (await client.query(
      `UPDATE public.operator_credential SET revoked_at = clock_timestamp() WHERE user_id = $1 AND revoked_at IS NULL`,
      [user.id],
    )).rowCount ?? 0;
    if (schema.totp) {
      revokedCredentials += (await client.query(
        `UPDATE public.operator_totp_credential SET revoked_at = clock_timestamp() WHERE user_id = $1 AND revoked_at IS NULL`,
        [user.id],
      )).rowCount ?? 0;
      await client.query(`DELETE FROM public.operator_totp_recovery r USING public.operator_totp_credential c
        WHERE r.credential_id = c.id AND c.user_id = $1`, [user.id]);
      await client.query("DELETE FROM public.operator_totp_pending WHERE user_id = $1", [user.id]);
    }
    await client.query(`DELETE FROM public.operator_assurance WHERE user_id = $1`, [user.id]);
    await client.query(`DELETE FROM public.operator_ceremony WHERE user_id = $1`, [user.id]);
    await client.query(`DELETE FROM public.operator_enrollment_authorization WHERE user_id = $1`, [user.id]);
    revokedSessions = (await client.query(`DELETE FROM public."session" WHERE "userId" = $1`, [user.id])).rowCount ?? 0;
    const { rows: removedChallenges } = await client.query(
      `DELETE FROM public.auth_challenge WHERE purpose IN ('reset', 'change_email') AND subject = $1 RETURNING id`,
      [user.id],
    );
    if (removedChallenges.length > 0) {
      await client.query(
        `DELETE FROM public.transactional_email WHERE source_id = ANY($1::uuid[]) AND status = 'queued'`,
        [removedChallenges.map(({ id }) => id)],
      );
    }
  }
  await client.query("DELETE FROM public.operator_ceremony WHERE user_id = $1", [user.id]);
  await client.query("DELETE FROM public.operator_enrollment_authorization WHERE user_id = $1", [user.id]);
  const { rows: [authorization] } = await client.query(
    `INSERT INTO public.operator_enrollment_authorization (user_id, grant_id, auth_generation, secret_digest, created_at, expires_at
       ${schema.totp ? ", factor" : ""})
     SELECT $1, $2, $3, $4, issued_at, issued_at + interval '15 minutes'${schema.totp ? ", $5" : ""}
       FROM (SELECT clock_timestamp() AS issued_at) t
     RETURNING id, expires_at AS "expiresAt"`,
    [user.id, grant.id, user.generation, secretDigest, ...(schema.totp ? [totp ? "totp" : "webauthn"] : [])],
  );
  await client.query(
    `INSERT INTO public.audit_event (actor_id, action, resource_type, resource_id, metadata)
     VALUES (NULL, $2, 'user', $1, $3)`,
    [user.id, operation === "recover" ? "operator.offline_recovery_reset" : "operator.enrollment_authorized", {
      authorizationId: authorization.id,
      grantId: grant.id,
      factor: totp ? "totp" : "webauthn",
      ...(operation === "recover" && { revokedCredentials, revokedSessions }),
    }],
  );
  await client.query("COMMIT");
  const prefix = operation === "recover" ? "Offline operator recovery completed. " : "";
  console.log(`${prefix}One-time operator enrollment authorization (expires ${authorization.expiresAt.toISOString()}):`);
  console.log(enrollmentCode);
} catch (error) {
  await client.query("ROLLBACK").catch(() => {});
  throw error;
} finally {
  await client.end();
}
