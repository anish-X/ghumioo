import "./register-ts-alias.mjs";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { Client } from "pg";
import { provisionDemoGeography } from "./local-demo-geography.mjs";
import { createDemoAccounts, seedDemo } from "./local-demo-seed.mjs";

const { localDemo, localDemoPreview, readFoundationConfig } = await import("../src/server/database/environment-config.ts");
process.chdir(fileURLToPath(new URL("../", import.meta.url)));
process.umask(0o077);
const state = resolve(".local-demo");
const cluster = resolve(state, "postgres");
const settingsPath = resolve(state, "settings.json");
const credentialsPath = resolve(state, "accounts.json");
const host = new URL(localDemo.origin);
const dbAddress = new URL(`postgresql://${localDemo.databaseHost}${localDemo.databasePath}`);
const dbName = dbAddress.pathname.slice(1);
const dbAdmin = "ghumioo_demo_cluster_admin";
const [action, ...args] = process.argv.slice(2);
if (process.env.NODE_ENV === "production" || (action === "reviewer" ? args.length < 2 || args.length > 3 :
  args.length !== 0 || !["init", "migrate", "start", "build-preview", "preview", "status", "credentials", "stop-db", "geography"].includes(action))) {
  throw new Error("Use a development shell and a documented demo command.");
}

function readPrivate(file) {
  const stat = statSync(file);
  if (!stat.isFile() || stat.uid !== process.getuid() || stat.mode & 0o077) {
    throw new Error("Demo settings and credentials must be private files owned by the current user.");
  }
  return JSON.parse(readFileSync(file, "utf8"));
}

function createPrivate(file, value) {
  if (!existsSync(file)) writeFileSync(file, JSON.stringify(value, null, 2) + "\n", { flag: "wx", mode: 0o600 });
}

function privateState() {
  const stat = statSync(state);
  if (!stat.isDirectory() || stat.uid !== process.getuid() || stat.mode & 0o077) {
    throw new Error("The local demo directory must be owned by the current user with permissions 700.");
  }
}

function pgRunning() {
  return spawnSync("pg_ctl", ["-D", cluster, "status"], { stdio: "ignore" }).status === 0;
}

function startDatabase() {
  if (pgRunning()) return;
  const socketDir = state.replaceAll("'", "'\"'\"'");
  execFileSync("pg_ctl", ["-D", cluster, "-l", resolve(state, "postgres.log"), "-w", "start", "-o",
    `-h ${dbAddress.hostname} -p ${dbAddress.port} -k '${socketDir}'`], { stdio: "inherit" });
}

function configuration() {
  const settings = readPrivate(settingsPath);
  for (const value of Object.values(settings)) {
    if (typeof value !== "string" || !/^[0-9a-f]{64}$/.test(value)) throw new Error("Invalid local demo settings.");
  }
  const runtime = new URL(dbAddress);
  runtime.username = localDemo.runtimeRole;
  runtime.password = settings.runtimePassword;
  const migration = new URL(dbAddress);
  migration.username = localDemo.migrationRole;
  migration.password = settings.migrationPassword;
  const env = {
    NODE_ENV: "development",
    GHUMIOO_LOCAL_DEMO: "true",
    GHUMIOO_DEMO_PRODUCTION_PREVIEW: "false",
    AUTH_LOCAL_TEST_MODE: "false",
    OPPORTUNITY_ISOLATED_TEST_ENABLED: "false",
    TRAVEL_REQUEST_SUBMISSION_ENABLED: "false",
    SUPPLIER_APPLICATION_SUBMISSION_ENABLED: "false",
    DATABASE_URL: runtime.href,
    BETTER_AUTH_URL: localDemo.origin,
    BETTER_AUTH_SECRET: settings.sessionSecret,
    AUTH_MAIL_KEY: settings.mailKey,
    AUTH_FROM_EMAIL: "accounts@ghumioo.example.test",
    AUTH_VERIFICATION_MINUTES: "60",
    AUTH_TRUSTED_IP_HEADER: "",
    SMTP_URL: localDemo.smtp,
    MIGRATION_DATABASE_URL: "",
    TEST_DATABASE_URL: "",
    TEST_MIGRATION_DATABASE_URL: "",
  };
  readFoundationConfig(env);
  return { env, settings, runtime, migration };
}

function runPreview(build) {
  if (!existsSync(resolve(state, "initialized"))) throw new Error("Run pnpm demo:init first.");
  const { env } = configuration();
  Object.assign(env, {
    NODE_ENV: "production",
    GHUMIOO_DEMO_PRODUCTION_PREVIEW: "true",
    BETTER_AUTH_URL: localDemoPreview.origin,
    GHUMIOO_GEO_FIXTURES: "automatic",
    GHUMIOO_AUTO_QUOTATION_FIXTURES: "true",
    GHUMIOO_HOTEL_QUOTATION_FIXTURES: "true",
  });
  readFoundationConfig(env);
  const preview = new URL(localDemoPreview.origin);
  createPrivate(resolve(state, "preview-tsconfig.json"), {
    extends: "../tsconfig.json",
    include: ["../next-env.d.ts", "../src/**/*.ts", "../src/**/*.tsx", "preview/types/**/*.ts"],
  });
  if (!build) {
    startDatabase();
    console.log(`Production preview on ${preview.origin}/login. The regular demo supplies the worker and mailbox.`);
  }
  const nextArgs = build ? ["build", "--webpack"] : ["start", "--hostname", preview.hostname, "--port", preview.port];
  const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", ...nextArgs], {
    env: { ...process.env, ...env }, stdio: "inherit",
  });
  const stop = () => child.kill("SIGTERM");
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  return new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", (code, signal) => {
      process.removeListener("SIGINT", stop);
      process.removeListener("SIGTERM", stop);
      if (code) reject(new Error(`Demo preview process exited with status ${code}.`));
      else if (signal && build) reject(new Error(`Demo preview build ended with ${signal}.`));
      else resolve();
    });
  });
}

function migrate({ env, settings, migration }) {
  execFileSync(process.execPath, ["scripts/migrate.mjs"], {
    env: { ...process.env, ...env, MIGRATION_DATABASE_URL: migration.href }, stdio: "inherit",
  });
  execFileSync("psql", ["-X", "-q", "-v", "ON_ERROR_STOP=1", "-h", dbAddress.hostname, "-p", dbAddress.port,
    "-U", migration.username, "-d", dbName, "-v", `runtime_role=${localDemo.runtimeRole}`, "-f", "db/runtime-grants.sql"], {
    env: { ...process.env, PGPASSWORD: settings.migrationPassword }, stdio: "inherit",
  });
}

async function initialize() {
  mkdirSync(state, { recursive: true, mode: 0o700 });
  privateState();
  if (!existsSync(resolve(cluster, "PG_VERSION"))) {
    execFileSync("initdb", ["--no-locale", "--encoding=UTF8", "-U", dbAdmin,
      "--auth-local=trust", "--auth-host=scram-sha-256", "-D", cluster], { stdio: "inherit" });
  }
  createPrivate(settingsPath, Object.fromEntries(["runtimePassword", "migrationPassword", "sessionSecret", "mailKey"]
    .map((key) => [key, randomBytes(32).toString("hex")])));
  createPrivate(credentialsPath, createDemoAccounts());
  const { env, settings, migration } = configuration();
  startDatabase();

  // The Unix socket is inside the private demo directory. No dev/test server is a provisioning target.
  execFileSync("psql", ["-X", "-q", "-v", "ON_ERROR_STOP=1", "-h", state, "-p", dbAddress.port, "-U", dbAdmin, "-d", "postgres"], {
    input: `
SELECT 'CREATE ROLE ${localDemo.runtimeRole} LOGIN' WHERE NOT EXISTS
  (SELECT FROM pg_roles WHERE rolname = '${localDemo.runtimeRole}') \\gexec
SELECT 'CREATE ROLE ${localDemo.migrationRole} LOGIN' WHERE NOT EXISTS
  (SELECT FROM pg_roles WHERE rolname = '${localDemo.migrationRole}') \\gexec
ALTER ROLE ${localDemo.runtimeRole} PASSWORD '${settings.runtimePassword}';
ALTER ROLE ${localDemo.migrationRole} PASSWORD '${settings.migrationPassword}';
SELECT 'CREATE DATABASE ${dbName} OWNER ${localDemo.migrationRole}' WHERE NOT EXISTS
  (SELECT FROM pg_database WHERE datname = '${dbName}') \\gexec
REVOKE ALL ON DATABASE ${dbName} FROM PUBLIC;
GRANT CONNECT ON DATABASE ${dbName} TO ${localDemo.runtimeRole};
`,
    stdio: ["pipe", "inherit", "pipe"],
  });
  migrate({ env, settings, migration });
  await seedDemo(migration.href, readPrivate(credentialsPath));
  writeFileSync(resolve(state, "tsconfig.json"), JSON.stringify({
    extends: "../tsconfig.json",
    include: ["../next-env.d.ts", "../src/**/*.ts", "../src/**/*.tsx", "next/dev/types/**/*.ts"],
  }, null, 2) + "\n");
  writeFileSync(resolve(state, "initialized"), "");
  chmodSync(state, 0o700);
  console.log("Demo database ready. Run pnpm demo:credentials and pnpm demo:start.");
}

async function runApp() {
  if (!existsSync(resolve(state, "initialized"))) throw new Error("Run pnpm demo:init first.");
  const mode = process.env.GHUMIOO_GEO_FIXTURES ?? "automatic";
  if (!["automatic", "shadow", "legacy"].includes(mode)) throw new Error("Use automatic, shadow or legacy demo mode.");
  const config = configuration();
  const { env, runtime } = config;
  env.GHUMIOO_GEO_FIXTURES = mode;
  env.GHUMIOO_AUTO_QUOTATION_FIXTURES = String(mode === "automatic" && process.env.GHUMIOO_AUTO_QUOTATION_FIXTURES !== "false");
  env.GHUMIOO_HOTEL_QUOTATION_FIXTURES = String(env.GHUMIOO_AUTO_QUOTATION_FIXTURES === "true" && process.env.GHUMIOO_HOTEL_QUOTATION_FIXTURES !== "false");
  if (await fetch(localDemo.inbox, { signal: AbortSignal.timeout(500) }).then(() => true).catch(() => false)) {
    throw new Error("The demo mailbox is already running. Stop the previous demo before starting another.");
  }
  startDatabase();
  migrate(config);
  if (mode !== "legacy") await provisionDemoGeography(config.migration.href, readPrivate(credentialsPath));
  const client = new Client({ connectionString: runtime.href, connectionTimeoutMillis: 5000 });
  await client.connect();
  try {
    const { rows: [check] } = await client.query(`SELECT current_database() AS db,
      to_regclass('supplier_quotation_revision') IS NOT NULL
        AND to_regclass('customer_quotation_selection') IS NOT NULL
        AND to_regclass('travel_request_replacement') IS NOT NULL
        AND to_regclass('anonymous_offer_version') IS NOT NULL
        AND to_regclass('marketplace_notice_delivery') IS NOT NULL AS ready,
      has_table_privilege(current_user, 'audit_event', 'SELECT') AS audit_read,
      has_table_privilege(current_user, 'negotiation_entry', 'SELECT') AS legacy_read`);
    if (check.db !== dbName || !check.ready || check.audit_read || check.legacy_read) throw new Error("Demo schema is unavailable or the runtime role is misconfigured. Run pnpm demo:migrate for an existing demo.");
  } finally {
    await client.end();
  }

  const children = [];
  const stop = () => {
    for (const child of children) child.kill("SIGTERM");
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  function launch(args) {
    const child = spawn(process.execPath, args, { env: { ...process.env, ...env }, stdio: "inherit" });
    children.push(child);
    return new Promise((resolve, reject) => {
      child.once("error", reject);
      child.once("exit", (code, signal) => resolve({ code, signal }));
    });
  }

  try {
    const mailbox = launch(["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "scripts/local-mail.mjs", "--demo"]);
    const ready = (async () => {
      for (let attempt = 0; attempt < 50; attempt++) {
        const response = await fetch(localDemo.inbox, { signal: AbortSignal.timeout(500) }).catch(() => null);
        if (response?.ok && (await response.text()).includes("Ghumioo demo mailbox")) return;
        await delay(100);
      }
      throw new Error("The demo mailbox is unavailable. Check ports 1026 and 8026.");
    })();
    const startup = await Promise.race([mailbox, ready]);
    if (startup) throw new Error("The demo mailbox could not start.");
    console.log(`Demo mode ${mode}. Anonymous auto-publication ${env.GHUMIOO_AUTO_QUOTATION_FIXTURES === "true" ? "enabled" : "closed"}. Open ${localDemo.origin}/login. Demo mail: ${localDemo.inbox}`);
    const server = launch(["node_modules/next/dist/bin/next", "dev", "--webpack", "--hostname", host.hostname, "--port", host.port]);
    const stopped = await Promise.race([server, mailbox]);
    if (stopped.code) process.exitCode = stopped.code;
  } finally {
    stop();
  }
}

async function showStatus() {
  const { runtime } = configuration();
  const status = async (url) => fetch(url, { signal: AbortSignal.timeout(10_000) })
    .then(response => response.status).catch(() => "unavailable");
  const [app, mail] = await Promise.all([status(localDemo.origin + "/login"), status(localDemo.inbox)]);
  console.log(`Sign-in ${app} · Mailbox ${mail} · Demo PostgreSQL ${pgRunning() ? "running" : "stopped"}`);
  if (!pgRunning()) return;
  const client = new Client({ connectionString: runtime.href, connectionTimeoutMillis: 3000 });
  await client.connect();
  try {
    const { rows: [schema] } = await client.query(`SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE
      table_schema = 'public' AND table_name = 'travel_request_service' AND column_name = 'matching_location') AS "Service location migration"`);
    console.table([schema]);
    if (!schema["Service location migration"]) return;
    const { rows: [counts] } = await client.query(`SELECT
      (SELECT count(*)::int FROM supplier_operating_location WHERE approved_at IS NOT NULL AND revoked_at IS NULL) AS "Approved branches",
      (SELECT count(*)::int FROM geographic_fixture_operator a JOIN "user" u ON u.id = a.user_id
       AND u.decision_auth_generation = a.auth_generation WHERE u.status = 'active' AND u."emailVerified") AS "Active fixture operators",
      (SELECT count(*)::int FROM geographic_match_job WHERE status IN ('queued','matching')) AS "Pending matches",
      (SELECT count(*)::int FROM geographic_match_job WHERE policy = 'service-50000-wgs84-fixture-v2' AND status = 'matched') AS "Matched service runs",
      (SELECT count(*)::int FROM marketplace_notice_delivery WHERE state IN ('queued','retry','sending')) AS "Pending deliveries"`);
    console.table([counts]);
  } finally {
    await client.end();
  }
}

async function configureReviewer([requestId, category, decision = "grant"]) {
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(requestId) ||
      !["transport", "bus-rentals"].includes(category) || !["grant", "revoke"].includes(decision)) {
    throw new Error("Use pnpm demo:reviewer <request UUID> <transport|bus-rentals> [grant|revoke].");
  }
  const operator = readPrivate(credentialsPath).find(({ key }) => key === "operator");
  if (!operator || !operator.email.endsWith("@ghumioo.example.test")) throw new Error("The synthetic reviewer account is missing.");
  const { migration } = configuration();
  startDatabase();
  const client = new Client({ connectionString: migration.href });
  await client.connect();
  try {
    const result = decision === "grant" ? await client.query(
      `INSERT INTO anonymous_offer_reviewer (user_id, request_id, request_revision, category_id, auth_generation)
       SELECT u.id, q.id, q.revision, l.category_id, u.decision_auth_generation
       FROM travel_request q JOIN travel_request_service l ON (l.request_id, l.revision) = (q.id, q.revision)
       JOIN "user" u ON u.email = $3 AND u.status = 'active' AND u."emailVerified" AND u.id <> q.customer_id
       WHERE q.id = $1 AND l.category_id = $2 AND q.status = 'submitted'
       ON CONFLICT (user_id, request_id, request_revision, category_id) DO UPDATE
         SET revoked_at = NULL, assigned_at = statement_timestamp(), auth_generation = EXCLUDED.auth_generation`,
      [requestId, category, operator.email],
    ) : await client.query(
      `UPDATE anonymous_offer_reviewer a SET revoked_at = statement_timestamp() FROM "user" u
       WHERE a.request_id = $1 AND a.category_id = $2 AND u.email = $3 AND u.id = a.user_id AND a.revoked_at IS NULL`,
      [requestId, category, operator.email],
    );
    if (!result.rowCount) throw new Error("No eligible fixture reviewer assignment matched that service line.");
    console.log(decision === "grant" ? "Assigned the demo operator to the current submitted service line." : "Revoked the demo operator’s assignment for that service line.");
  } finally {
    await client.end();
  }
}

try {
  if (action === "init") await initialize();
  else {
    privateState();
    if (action === "migrate") {
      if (!existsSync(resolve(state, "initialized"))) throw new Error("Run pnpm demo:init first.");
      const config = configuration();
      startDatabase();
      migrate(config);
      console.log("Demo schema and runtime grants are current.");
    }
    if (action === "start") await runApp();
    if (action === "build-preview" || action === "preview") await runPreview(action === "build-preview");
    if (action === "status") await showStatus();
    if (action === "geography") {
      if (!existsSync(resolve(state, "initialized"))) throw new Error("Run pnpm demo:init first.");
      startDatabase();
      await provisionDemoGeography(configuration().migration.href, readPrivate(credentialsPath), true);
    }
    if (action === "reviewer") await configureReviewer(args);
    if (action === "credentials") {
      const accounts = readPrivate(credentialsPath);
      console.table(accounts.map(({ key, email, password }) => ({ role: key, email, password })));
    }
    if (action === "stop-db" && pgRunning()) execFileSync("pg_ctl", ["-D", cluster, "-w", "stop", "-m", "fast"], { stdio: "inherit" });
  }
} catch (error) {
  // Subprocess arguments and SQL input may contain credentials.
  console.error(error.cmd || error.code ? "The local demo command failed. Check the documented prerequisites and local service ports." : error.message);
  process.exitCode = 1;
}
