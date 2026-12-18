import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { runner } from "node-pg-migrate";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { isolatedTestDatabase } from "../support/test-database";
import { withUpgradeDatabase } from "../support/upgrade-database";

const migrationNames = readdirSync("db/migrations").filter(name => /^\d{3}_.+\.sql$/u.test(name))
  .sort().map(name => name.slice(0, -4));

async function ledger(owner: Pool) {
  const { rows } = await owner.query<{ name: string }>("SELECT name FROM ghumioo_migrations ORDER BY id");
  return rows.map(({ name }) => name);
}

async function checkRuntime(runtime: Pool) {
  const { rows: [encoding] } = await runtime.query("SHOW server_encoding");
  expect(encoding).toEqual({ server_encoding: "UTF8" });
  const { rows } = await runtime.query(`SELECT rolcreatedb, rolsuper, rolcreaterole, rolreplication, rolbypassrls
    FROM pg_roles WHERE rolname = current_user`);
  expect(rows).toEqual([{ rolcreatedb: false, rolsuper: false, rolcreaterole: false, rolreplication: false, rolbypassrls: false }]);
  await runtime.query("SELECT id FROM supplier_application");
  await runtime.query("UPDATE supplier_tour_revision SET state = state WHERE false");
  await runtime.query("UPDATE phone_verification_challenge SET status = status WHERE false");
  for (const sql of [
    "SELECT name FROM ghumioo_migrations",
    "DELETE FROM supplier_tour_revision WHERE false",
    "UPDATE supplier_tour_revision SET content = content WHERE false",
    "UPDATE phone_verification_challenge SET otp_digest = otp_digest WHERE false",
    "INSERT INTO platform_administrator (user_id) SELECT NULL WHERE false",
    "CREATE TABLE release_privilege_probe (id int)",
  ]) await expect(runtime.query(sql)).rejects.toMatchObject({ code: "42501" });
}

test("fresh schema has the exact ordered migration ledger and restricted runtime grants", async () => {
  const owner = new Pool({ connectionString: isolatedTestDatabase(process.env.TEST_MIGRATION_DATABASE_URL).href });
  const runtime = new Pool({ connectionString: isolatedTestDatabase(process.env.TEST_DATABASE_URL).href });
  try {
    expect(migrationNames.map(name => name.slice(0, 3))).toEqual(Array.from({ length: 42 }, (_, index) =>
      String(index + 1).padStart(3, "0")));
    expect(await ledger(owner)).toEqual(migrationNames);
    await checkRuntime(runtime);
  } finally {
    await Promise.all([owner.end(), runtime.end()]);
  }
});

test("039 upgrades through 042 once, preserving a historical account and its phone challenge", async () => {
  await withUpgradeDatabase(async (owner, runtime, url, runtimeRole) => {
    const migrate = (count?: number) => runner({
      databaseUrl: url.href, dir: "db/migrations", migrationsTable: "ghumioo_migrations", direction: "up",
      checkOrder: true, singleTransaction: true, count, log: () => {},
    });
    await migrate(39);
    expect(await ledger(owner)).toEqual(migrationNames.slice(0, 39));
    const name = "काठमाडौँ परीक्षण";
    await owner.query(`INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
      VALUES ('release-test', $1, 'upgrade@example.test', true, now(), now())`, [name]);
    await owner.query(`INSERT INTO user_contact (user_id, phone_e164) VALUES ('release-test', '+9779800003999')`);
    const addChallenge = `INSERT INTO phone_verification_challenge
      (user_id, purpose, phone_e164, otp_digest, auth_generation, phone_generation, created_at, resend_available_at, expires_at)
      VALUES ('release-test', $1, '+9779800003999', decode(repeat('00', 32),'hex'), 0, 0, now(), now(), now() + interval '5 minutes')`;
    await owner.query(addChallenge, ["verify_account_phone"]);

    await migrate(1);
    expect(await ledger(owner)).toEqual(migrationNames.slice(0, 40));
    await migrate(1);
    expect(await ledger(owner)).toEqual(migrationNames.slice(0, 41));
    await migrate();
    await migrate();
    expect(await ledger(owner)).toEqual(migrationNames);
    execFileSync("psql", ["-Xq", "-v", "ON_ERROR_STOP=1", "-h", url.hostname, "-p", url.port,
      "-U", decodeURIComponent(url.username), "-d", url.pathname.slice(1), "-v", `runtime_role=${runtimeRole}`,
      "-f", "db/runtime-grants.sql"],
    { env: { ...process.env, PGPASSWORD: decodeURIComponent(url.password) }, stdio: "pipe" });
    await checkRuntime(runtime);
    expect((await runtime.query('SELECT name FROM "user" WHERE id = $1', ["release-test"])).rows).toEqual([{ name }]);
    await runtime.query(addChallenge, ["verify_supplier_voice"]);
    await runtime.query("UPDATE user_contact SET phone_e164 = '+9779800003998' WHERE user_id = 'release-test'");
    const { rows } = await runtime.query("SELECT purpose, status FROM phone_verification_challenge ORDER BY purpose");
    expect(rows).toEqual([
      { purpose: "verify_account_phone", status: "active" },
      { purpose: "verify_supplier_voice", status: "invalidated" },
    ]);
  });
});
