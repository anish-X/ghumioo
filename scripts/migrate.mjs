import { runner } from "node-pg-migrate";

const databaseUrl = process.env.MIGRATION_DATABASE_URL;
if (!databaseUrl || !URL.canParse(databaseUrl) || !["postgres:", "postgresql:"].includes(new URL(databaseUrl).protocol)) {
  throw new Error("Set MIGRATION_DATABASE_URL to a PostgreSQL migration connection.");
}
if (process.argv.length !== 2) throw new Error("Only forward migrations are supported.");

await runner({
  databaseUrl,
  dir: "db/migrations",
  migrationsTable: "ghumioo_migrations",
  direction: "up",
  checkOrder: true,
  singleTransaction: true,
  log: console.log,
});
