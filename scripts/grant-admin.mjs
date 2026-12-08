import { Client } from "pg";

const local = process.argv[2] === "--local";
const email = process.argv[local ? 3 : 2]?.trim().toLowerCase();
const connectionString = process.env.MIGRATION_DATABASE_URL;
if (!email || !connectionString || !URL.canParse(connectionString) || !["postgres:", "postgresql:"].includes(new URL(connectionString).protocol)) {
  throw new Error("Set MIGRATION_DATABASE_URL and pass the email of an already verified account.");
}

if (local) {
  const target = new URL(connectionString);
  const runtime = URL.canParse(process.env.DATABASE_URL ?? "") ? new URL(process.env.DATABASE_URL) : null;
  if (process.env.NODE_ENV === "production" || target.hostname !== "127.0.0.1" ||
    target.port !== "55432" || target.pathname !== "/ghumioo_dev" || target.username !== "ghumioo_migrator" ||
    runtime?.host !== target.host || runtime.pathname !== target.pathname || runtime.username !== "ghumioo_app") {
    throw new Error("Local reviewer provisioning requires the project-owned development database from pnpm dev:setup.");
  }
}

const client = new Client({ connectionString });
await client.connect();
try {
  await client.query("BEGIN");
  const { rows: [user] } = await client.query(
    'SELECT id FROM "user" WHERE email = $1 AND "emailVerified" AND status = \'active\' FOR UPDATE',
    [email],
  );
  if (!user) throw new Error("An active, verified account is required.");
  const grant = await client.query(
    "INSERT INTO platform_administrator (user_id) VALUES ($1) ON CONFLICT DO NOTHING",
    [user.id],
  );
  if (grant.rowCount) {
    await client.query(
      "INSERT INTO audit_event (action, resource_type, resource_id) VALUES ('platform.administrator_bootstrapped', 'user', $1)",
      [user.id],
    );
  }
  await client.query("COMMIT");
  console.log(grant.rowCount ? "Platform administrator granted." : "Platform administrator grant already exists.");
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  await client.end();
}
