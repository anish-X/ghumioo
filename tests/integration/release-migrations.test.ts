import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import { runner } from "node-pg-migrate";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { submittedFixture } from "../support/opportunities";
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
    "SELECT metadata FROM audit_event LIMIT 1",
    "DELETE FROM supplier_tour_revision WHERE false",
    "UPDATE supplier_tour_revision SET content = content WHERE false",
    "UPDATE phone_verification_challenge SET otp_digest = otp_digest WHERE false",
    "INSERT INTO platform_administrator (user_id) SELECT NULL WHERE false",
    "CREATE TABLE release_privilege_probe (id int)",
    "INSERT INTO operator_enrollment_authorization (user_id) SELECT NULL WHERE false",
    "UPDATE operator_totp_credential SET sealed_secret = sealed_secret WHERE false",
    "UPDATE operator_totp_credential SET grant_id = grant_id WHERE false",
    "DELETE FROM operator_totp_credential WHERE false",
    "UPDATE operator_totp_recovery SET digest = digest WHERE false",
  ]) await expect(runtime.query(sql)).rejects.toMatchObject({ code: "42501" });
}

test("fresh schema has the exact ordered migration ledger and restricted runtime grants", async () => {
  const owner = new Pool({ connectionString: isolatedTestDatabase(process.env.TEST_MIGRATION_DATABASE_URL).href });
  const runtime = new Pool({ connectionString: isolatedTestDatabase(process.env.TEST_DATABASE_URL).href });
  try {
    expect(migrationNames.map(name => name.slice(0, 3))).toEqual(Array.from({ length: 49 }, (_, index) =>
      String(index + 1).padStart(3, "0")));
    expect(await ledger(owner)).toEqual(migrationNames);
    await checkRuntime(runtime);
    expect((await runtime.query(`SELECT public.hosted_tours_geographic_evidence(
      gen_random_uuid(),1,'unapproved',1,repeat('a',64),'kathmandu',1) AS eligible`)).rows).toEqual([{ eligible: false }]);
    await expect(runtime.query("SELECT public.provision_hosted_tours_pilot_authority('unapproved',1,repeat('a',64))"))
      .rejects.toMatchObject({ code: "42501" });
    const { rows } = await runtime.query(`SELECT
      has_column_privilege(current_user,'travel_opportunity_consent','hosted_tours_generation','INSERT') AS binding,
      has_table_privilege(current_user,'consumer_package_scope','INSERT') AS scope,
      has_table_privilege(current_user,'hosted_tours_package_scope_grant','SELECT') AS grants,
      has_function_privilege(current_user,'public.provision_hosted_tours_package_scope_grant(integer,text)','EXECUTE') AS provision,
      has_function_privilege(current_user,'public.revoke_hosted_tours_package_scope_grant(integer,text)','EXECUTE') AS revoke,
      has_function_privilege(current_user,'public.materialize_hosted_tours_package_scope(uuid,integer,text,text,integer,text,text,integer)','EXECUTE') AS materialize`);
    expect(rows).toEqual([{ binding: false, scope: false, grants: false, provision: false, revoke: false, materialize: true }]);
    const matching = await runtime.query(`SELECT
      has_table_privilege(current_user,'hosted_tours_matching_grant','SELECT') AS grants,
      has_function_privilege(current_user,'public.provision_hosted_tours_matching_grant(integer,text)','EXECUTE') AS provision,
      has_function_privilege(current_user,'public.revoke_hosted_tours_matching_grant(integer,text)','EXECUTE') AS revoke,
      has_function_privilege(current_user,'public.admit_hosted_tours_match(uuid,integer,text,text,integer,text)','EXECUTE') AS admit,
      has_function_privilege(current_user,'public.claim_hosted_tours_match(text,integer,text)','EXECUTE') AS claim,
      has_function_privilege(current_user,'public.finish_hosted_tours_match(uuid,uuid,text,integer,text,jsonb)','EXECUTE') AS finish,
      row_security_active('public.geographic_match_job') AS jobs_protected,
      row_security_active('public.geographic_match_candidate') AS candidates_protected`);
    expect(matching.rows).toEqual([{ grants: false, provision: false, revoke: false, admit: true,
      claim: true, finish: true, jobs_protected: true, candidates_protected: true }]);
    const issuance = await runtime.query(`SELECT
      has_table_privilege(current_user,'hosted_tours_issuance_grant','SELECT') AS grants,
      has_function_privilege(current_user,'public.provision_hosted_tours_issuance_grant(integer,text)','EXECUTE') AS provision,
      has_function_privilege(current_user,'public.revoke_hosted_tours_issuance_grant(integer,text)','EXECUTE') AS revoke,
      has_function_privilege(current_user,'public.issue_hosted_tours_opportunity(uuid,integer,uuid,uuid,uuid,uuid,integer,text,text,integer,text)','EXECUTE') AS issue,
      has_function_privilege(current_user,'public.read_hosted_tours_opportunities(uuid,uuid,text,text,integer,text)','EXECUTE') AS recipient_read,
      row_security_active('public.supplier_opportunity') AS opportunities_protected`);
    expect(issuance.rows).toEqual([{ grants: false, provision: false, revoke: false, issue: true, recipient_read: true, opportunities_protected: true }]);
  } finally {
    await Promise.all([owner.end(), runtime.end()]);
  }
});

test("039 upgrades through 043 once, preserving a historical account and its phone challenge", async () => {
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

test("048 rejects a nonexistent package opportunity through the runtime foreign key", async () => {
  await withUpgradeDatabase(async (owner, runtime, url, runtimeRole) => {
    await runner({
      databaseUrl: url.href, dir: "db/migrations", migrationsTable: "ghumioo_migrations", direction: "up",
      checkOrder: true, singleTransaction: true, count: 48, log: () => {},
    });
    expect(await ledger(owner)).toEqual(migrationNames.slice(0, 48));
    execFileSync("psql", ["-Xq", "-v", "ON_ERROR_STOP=1", "-h", url.hostname, "-p", url.port,
      "-U", decodeURIComponent(url.username), "-d", url.pathname.slice(1), "-v", `runtime_role=${runtimeRole}`,
      "-f", "db/runtime-grants.sql"],
    { env: { ...process.env, PGPASSWORD: decodeURIComponent(url.password) }, stdio: "pipe" });

    const actor = "fixture-quotation-048";
    await owner.query(`INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
      VALUES ($1, 'Historical fixture user', 'package-048@example.test', true, now(), now())`, [actor]);
    const organization = randomUUID();
    await owner.query("INSERT INTO organization (id, type, display_name) VALUES ($1, 'supplier', 'Historical fixture supplier')",
      [organization]);
    const request = await submittedFixture(owner, actor, [{ category: "tours-experiences", quantity: 1 }]);
    await owner.query(`INSERT INTO travel_opportunity_consent (request_id, revision, policy_version, granted_by, expires_at)
      VALUES ($1, 1, 'travel-opportunity-package-v1', $2, clock_timestamp() + interval '1 day')`, [request, actor]);
    expect((await owner.query("SELECT 1 FROM consumer_package_scope WHERE (request_id, revision) = ($1, 1)", [request])).rowCount)
      .toBe(1);

    const missingOpportunity = randomUUID();
    expect((await runtime.query("SELECT row_security_active('public.consumer_package_quotation') AS active")).rows)
      .toEqual([{ active: false }]);
    await expect(runtime.query(`INSERT INTO consumer_package_quotation
        (opportunity_id, organization_id, request_id, request_revision, created_by)
        VALUES ($1, $2, $3, 1, $4)`, [missingOpportunity, organization, request, actor])).rejects.toMatchObject({
      code: "23503", constraint: "consumer_package_quotation_opportunity_id_organization_id__fkey",
    });
    expect((await owner.query("SELECT 1 FROM consumer_package_quotation WHERE opportunity_id = $1", [missingOpportunity])).rowCount)
      .toBe(0);
  });
});

test("the production-shaped ledger upgrades 040 to 043 without installing either fixture migration", async () => {
  await withUpgradeDatabase(async (owner, runtime, url, runtimeRole) => {
    const options = {
      databaseUrl: url.href, dir: "db/migrations", migrationsTable: "ghumioo_migrations", direction: "up" as const,
      checkOrder: true, singleTransaction: true, log: () => {},
    };
    await runner({ ...options, count: 40 });
    await owner.query(`INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
      VALUES ('historical-operator', 'Historical operator', 'historical@example.test', true, now(), now())`);
    await owner.query("INSERT INTO platform_administrator (user_id) VALUES ('historical-operator')");
    await owner.query(`INSERT INTO operator_credential (credential_id, user_id, grant_id, public_key, signature_counter, device_type, backed_up)
      SELECT 'migration-fixture', user_id, grant_id, decode('aa','hex'), 1, 'singleDevice', false FROM platform_administrator`);
    const migrateProduction = () => execFileSync(process.execPath, ["scripts/migrate.mjs", "--operator-totp-release"],
      { env: { ...process.env, MIGRATION_DATABASE_URL: url.href }, stdio: "pipe" });
    migrateProduction();
    migrateProduction();
    expect(await ledger(owner)).toEqual([...migrationNames.slice(0, 40), "043_operator_totp"]);
    execFileSync("psql", ["-Xq", "-v", "ON_ERROR_STOP=1", "-h", url.hostname, "-p", url.port,
      "-U", decodeURIComponent(url.username), "-d", url.pathname.slice(1), "-v", `runtime_role=${runtimeRole}`,
      "-f", "db/runtime-grants.sql"],
    { env: { ...process.env, PGPASSWORD: decodeURIComponent(url.password) }, stdio: "pipe" });
    await checkRuntime(runtime);
    expect((await runtime.query("SELECT credential_id, signature_counter FROM operator_credential")).rows)
      .toEqual([{ credential_id: "migration-fixture", signature_counter: "1" }]);
    expect((await runtime.query(`SELECT to_regclass('public.supplier_application_document') AS documents,
      to_regclass('public.website_content_revision') AS editorial,
      to_regclass('public.operator_totp_credential') IS NOT NULL AS totp,
      to_regprocedure('public.hosted_tours_geographic_evidence(uuid,integer,text,integer,text,text,integer)') AS geography,
      to_regclass('public.hosted_tours_package_scope_grant') AS package_scope_grants`)).rows)
      .toEqual([{ documents: null, editorial: null, totp: true, geography: null, package_scope_grants: null }]);
  });
});
