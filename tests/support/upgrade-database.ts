import { randomUUID } from "node:crypto";
import { Client, escapeIdentifier, Pool } from "pg";
import { isolatedTestDatabase } from "./test-database";

export async function withUpgradeDatabase(
  run: (owner: Pool, runtime: Pool, migrationUrl: URL, runtimeName: string) => Promise<void>,
) {
  const provision = isolatedTestDatabase(process.env.TEST_PROVISION_DATABASE_URL);
  const migration = isolatedTestDatabase(process.env.TEST_MIGRATION_DATABASE_URL);
  const app = isolatedTestDatabase(process.env.TEST_DATABASE_URL);
  if ([migration, app].some(url => url.host !== provision.host || url.pathname !== provision.pathname) ||
      /demo|prod/i.test(provision.pathname) || new Set([provision.username, migration.username, app.username]).size !== 3) {
    throw new Error("Supply three distinct roles on the same disposable loopback _test database.");
  }
  const admin = new Client({ connectionString: provision.href });
  const name = "ghumioo_hist034_" + randomUUID().replaceAll("-", "") + "_test";
  const runtimeName = decodeURIComponent(app.username);
  migration.pathname = app.pathname = "/" + name;
  const owner = new Pool({ connectionString: migration.href, max: 2 });
  const runtime = new Pool({ connectionString: app.href, max: 2 });
  await admin.connect();
  try {
    const roles = await admin.query<{ allowed: boolean }>(
      `SELECT rolcreatedb AND NOT (rolsuper OR rolcreaterole OR rolreplication OR rolbypassrls) AS allowed
         FROM pg_roles WHERE rolname = current_user`,
    );
    if (!roles.rows[0]?.allowed) throw new Error("Use a dedicated non-superuser disposable test provisioner.");
    await admin.query(`CREATE DATABASE ${name} OWNER ${escapeIdentifier(decodeURIComponent(migration.username))}
      TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C'`);
    // Cleanup is armed only after this invocation successfully created its own child.
    try {
      await admin.query(`REVOKE ALL ON DATABASE ${name} FROM PUBLIC`);
      await admin.query(`GRANT CONNECT ON DATABASE ${name} TO ${escapeIdentifier(runtimeName)}`);
      await run(owner, runtime, migration, runtimeName);
    } finally {
      await Promise.all([owner.end(), runtime.end()]);
      await admin.query(`DROP DATABASE ${name}`);
    }
  } finally {
    await admin.end();
  }
}
