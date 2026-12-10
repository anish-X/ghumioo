import { Client } from "pg";

const loopbackHosts = new Set(["127.0.0.1", "localhost", "[::1]"]);
const scope = process.argv[2];
const action = process.argv[3];
const email = process.argv[4]?.trim().toLowerCase();

if (process.env.NODE_ENV === "production" || process.env.VERCEL === "1" || process.env.GHUMIOO_LOCAL_DEMO === "true") {
  throw new Error("Hosted, production and persistent demo environments are disabled for local geographic operator grants.");
}
if ((scope !== "--local" && scope !== "--test") || (action !== "grant" && action !== "revoke") ||
    !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  throw new Error("Usage: node scripts/geo-operator.mjs <--local|--test> <grant|revoke> <operator-email>");
}

const connectionString = process.env.MIGRATION_DATABASE_URL;
if (!connectionString || !URL.canParse(connectionString)) {
  throw new Error("Set MIGRATION_DATABASE_URL to the verified local migration owner connection.");
}
const target = new URL(connectionString);
if (!["postgres:", "postgresql:"].includes(target.protocol) || !loopbackHosts.has(target.hostname) ||
    !target.username || target.search || target.hash || target.pathname === "/ghumioo_demo") {
  throw new Error("Geographic operator maintenance requires a bare loopback PostgreSQL migration URL.");
}
if (scope === "--local" && (target.hostname !== "127.0.0.1" || target.port !== "55432" || target.pathname !== "/ghumioo_dev" || target.username !== "ghumioo_migrator")) {
  throw new Error("Local geographic operator maintenance requires the project-owned development database.");
}
if (scope === "--test" && !/^\/[a-z0-9_]+_test$/i.test(target.pathname)) {
  throw new Error("Test geographic operator maintenance requires a dedicated loopback _test database.");
}

const client = new Client({ connectionString });
await client.connect();
try {
  await client.query("BEGIN");
  const { rows: [user] } = await client.query(
    `SELECT u.id, u.decision_auth_generation AS generation
       FROM public."user" u
       JOIN public.platform_administrator p ON p.user_id = u.id
      WHERE u.email = $1 AND u."emailVerified" AND u.status = 'active'
      FOR UPDATE OF u`,
    [email],
  );
  if (!user) throw new Error("Account must be an active, verified platform administrator.");

  if (action === "grant") {
    await client.query(
      `INSERT INTO public.geographic_location_operator (user_id, auth_generation)
       VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE SET auth_generation = excluded.auth_generation, granted_at = clock_timestamp()`,
      [user.id, user.generation],
    );
    console.log(`Granted local geographic location verification authority to ${email}.`);
  } else {
    await client.query(`DELETE FROM public.geographic_location_operator WHERE user_id = $1`, [user.id]);
    console.log(`Revoked local geographic location verification authority from ${email}.`);
  }
  await client.query("COMMIT");
} catch (error) {
  await client.query("ROLLBACK").catch(() => {});
  throw error;
} finally {
  await client.end();
}
