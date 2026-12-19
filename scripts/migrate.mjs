import { readdir } from "node:fs/promises";
import { runner } from "node-pg-migrate";
import { Client } from "pg";

const databaseUrl = process.env.MIGRATION_DATABASE_URL;
if (!databaseUrl || !URL.canParse(databaseUrl) || !["postgres:", "postgresql:"].includes(new URL(databaseUrl).protocol)) {
  throw new Error("Set MIGRATION_DATABASE_URL to a PostgreSQL migration connection.");
}
const release = process.argv[2] === "--operator-totp-release" && process.argv.length === 3;
if (!release && process.argv.length !== 2) {
  throw new Error("Use the normal forward migration or the explicitly selected --operator-totp-release.");
}

const dir = "db/migrations";
const migrationsTable = "ghumioo_migrations";
const totpMigration = "043_operator_totp";
if (release) {
  const names = (await readdir(dir)).filter((name) => /^0[0-4][0-9]_.+\.sql$/.test(name)).sort();
  const baseline = names.filter((name) => Number(name.slice(0, 3)) <= 40).map((name) => name.slice(0, -4));
  const connection = new Client({ connectionString: databaseUrl });
  await connection.connect();
  try {
    const { rows } = await connection.query("SELECT name FROM public.ghumioo_migrations ORDER BY id");
    const validLength = rows.length === 40 || (rows.length === 41 && rows[40].name === totpMigration);
    if (!validLength || baseline.length !== 40 || baseline.some((name, index) => rows[index]?.name !== name)) {
      throw new Error("The operator TOTP release requires the exact 001–040 ledger or its completed 043 upgrade.");
    }
  } finally {
    await connection.end();
  }
}

await runner({
  databaseUrl,
  dir,
  migrationsTable,
  direction: "up",
  checkOrder: true,
  singleTransaction: true,
  ...(release && {
    file: totpMigration,
    ignorePattern: "(?:041_supplier_document_fixtures|042_website_content_fixtures)\\.sql",
  }),
  log: console.log,
});
