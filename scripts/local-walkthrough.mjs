#!/usr/bin/env node
import { randomBytes } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const devStateDir = path.join(rootDir, ".local-development");
const devEnvFile = path.join(devStateDir, "environment");
const walkthroughDir = path.join(devStateDir, "walkthrough");
const walkthroughEnvFile = path.join(walkthroughDir, "environment");

const WALKTHROUGH_DB = "ghumioo_walkthrough_test";
const WALKTHROUGH_APP_PORT = 3010;
const WALKTHROUGH_SMTP_PORT = 1027;
const WALKTHROUGH_MAIL_UI_PORT = 8027;
const WALKTHROUGH_ORIGIN = `http://localhost:${WALKTHROUGH_APP_PORT}`;
const PG_PORT = 55432;

const forbiddenEnvKeys = [
  "RESEND_API_KEY",
  "SPARROW_SMS_TOKEN",
  "SPARROW_SMS_API_KEY",
  "GHUMIOO_LIVE_NOTIFICATION_DELIVERY",
  "GHUMIOO_HOSTED_NOTIFICATIONS",
  "VERCEL",
];

function parseEnvFile(filePath) {
  const out = {};
  const text = readFileSync(filePath, "utf8");
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    out[line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
  }
  return out;
}

function assertLoopbackTestUrl(label, rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid ${label}: must be a valid PostgreSQL URL.`);
  }
  if (!["127.0.0.1", "localhost"].includes(parsed.hostname)) {
    throw new Error(`Refused: ${label} must target a loopback host (127.0.0.1 or localhost).`);
  }
  const dbName = parsed.pathname.replace(/^\/+/, "");
  if (!/^[a-z0-9_]+_test$/i.test(dbName)) {
    throw new Error(`Refused: ${label} database "${dbName}" must end with "_test".`);
  }
  if (dbName.includes("demo") || dbName.includes("prod")) {
    throw new Error(`Refused: ${label} database "${dbName}" is not an isolated walkthrough database.`);
  }
  return { parsed, dbName };
}

function checkPortAvailable(port, host = "127.0.0.1") {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once("error", () => resolve(false));
    server.once("listening", () => {
      server.close(() => resolve(true));
    });
    server.listen(port, host);
  });
}

function sanitizeEnv(walkthroughEnv) {
  const env = { ...process.env };
  for (const key of ["TEST_PROVISION_DATABASE_URL", "TEST_DATABASE_URL", "TEST_MIGRATION_DATABASE_URL", "MIGRATION_DATABASE_URL"]) delete env[key];
  for (const key of forbiddenEnvKeys) {
    delete env[key];
  }
  for (const [key, value] of Object.entries(walkthroughEnv)) {
    env[key] = value;
  }
  return env;
}

function loadWalkthroughEnv() {
  if (!existsSync(walkthroughEnvFile)) {
    throw new Error(
      `Walkthrough environment is not initialized. Run "pnpm walkthrough:init" first.`,
    );
  }
  const mode = statSync(walkthroughEnvFile).mode & 0o777;
  if ((mode & 0o077) !== 0) {
    chmodSync(walkthroughEnvFile, 0o600);
  }
  const env = parseEnvFile(walkthroughEnvFile);
  const app = assertLoopbackTestUrl("DATABASE_URL", env.DATABASE_URL).parsed;
  const owner = assertLoopbackTestUrl("MIGRATION_DATABASE_URL", env.MIGRATION_DATABASE_URL).parsed;
  if ([app, owner].some(url => url.protocol !== "postgresql:" || url.host !== `127.0.0.1:${PG_PORT}`
      || url.pathname !== "/" + WALKTHROUGH_DB || url.search || url.hash) || app.username === owner.username
      || env.BETTER_AUTH_URL !== WALKTHROUGH_ORIGIN || env.SMTP_URL !== `smtp://127.0.0.1:${WALKTHROUGH_SMTP_PORT}`) {
    throw new Error("Walkthrough configuration must use the dedicated database, distinct roles and local services. Run walkthrough:init to refresh it.");
  }
  if (!env.BETTER_AUTH_SECRET || !env.AUTH_OTP_SECRET || env.BETTER_AUTH_SECRET === env.AUTH_OTP_SECRET) {
    throw new Error("Walkthrough secrets are missing or not independent. Re-initialize with pnpm walkthrough:init.");
  }
  if (env.GHUMIOO_LOCAL_DEMO !== "false") {
    throw new Error("Refused: walkthrough must keep GHUMIOO_LOCAL_DEMO=false.");
  }
  return env;
}

function extractTestRolesFromDevEnv() {
  if (!existsSync(devEnvFile)) {
    throw new Error(`Missing .local-development/environment. Run "pnpm dev:setup" first.`);
  }
  const devEnv = parseEnvFile(devEnvFile);
  const appUrl = new URL(devEnv.TEST_DATABASE_URL);
  const migUrl = new URL(devEnv.TEST_MIGRATION_DATABASE_URL);
  return {
    appUser: decodeURIComponent(appUrl.username),
    appPass: decodeURIComponent(appUrl.password),
    migUser: decodeURIComponent(migUrl.username),
    migPass: decodeURIComponent(migUrl.password),
  };
}

function ensurePostgresReady() {
  const status = execFileSync("pg_ctl", ["-D", path.join(devStateDir, "postgres"), "status"], {
    stdio: "pipe",
    encoding: "utf8",
  });
  return status;
}

function dbExists(dbName) {
  const out = execFileSync(
    "psql",
    [
      "-X",
      "-tAc",
      `SELECT 1 FROM pg_database WHERE datname = '${dbName}'`,
      "-h",
      devStateDir,
      "-p",
      String(PG_PORT),
      "-U",
      "ghumioo_local_admin",
      "-d",
      "postgres",
    ],
    { encoding: "utf8" },
  ).trim();
  return out === "1";
}

async function cmdInit(args) {
  const reset = args.includes("--reset");
  const confirmDrop = args.includes("--confirm-drop");

  if (reset && !confirmDrop) {
    throw new Error(
      `Refused: resetting existing walkthrough database "${WALKTHROUGH_DB}" requires explicit "--reset --confirm-drop".`,
    );
  }

  // Ensure .local-development PostgreSQL is initialized and running (does not touch .local-demo).
  try {
    ensurePostgresReady();
  } catch {
    console.log("[walkthrough] Starting .local-development PostgreSQL via scripts/setup-local.sh...");
    execFileSync("bash", ["scripts/setup-local.sh"], { cwd: rootDir, stdio: "inherit" });
  }

  const roles = extractTestRolesFromDevEnv();
  const exists = dbExists(WALKTHROUGH_DB);

  if (exists && reset && confirmDrop) {
    console.log(`[walkthrough] Dropping existing disposable database ${WALKTHROUGH_DB} (confirmed)...`);
    execFileSync(
      "psql",
      [
        "-X",
        "-v",
        "ON_ERROR_STOP=1",
        "-h",
        devStateDir,
        "-p",
        String(PG_PORT),
        "-U",
        "ghumioo_local_admin",
        "-d",
        "postgres",
        "-c",
        `DROP DATABASE IF EXISTS ${WALKTHROUGH_DB} WITH (FORCE);`,
      ],
      { stdio: "inherit" },
    );
  }

  if (!exists || (reset && confirmDrop)) {
    console.log(`[walkthrough] Creating disposable database ${WALKTHROUGH_DB}...`);
    execFileSync(
      "psql",
      [
        "-X",
        "-v",
        "ON_ERROR_STOP=1",
        "-h",
        devStateDir,
        "-p",
        String(PG_PORT),
        "-U",
        "ghumioo_local_admin",
        "-d",
        "postgres",
        "-c",
        `CREATE DATABASE ${WALKTHROUGH_DB} OWNER ${roles.migUser};`,
        "-c",
        `REVOKE ALL ON DATABASE ${WALKTHROUGH_DB} FROM PUBLIC; GRANT CONNECT ON DATABASE ${WALKTHROUGH_DB} TO ${roles.appUser};`,
      ],
      { stdio: "inherit" },
    );
  } else {
    console.log(`[walkthrough] Reusing existing disposable database ${WALKTHROUGH_DB} (pass --reset --confirm-drop to recreate).`);
  }

  mkdirSync(walkthroughDir, { recursive: true, mode: 0o700 });
  chmodSync(walkthroughDir, 0o700);

  let authSecret;
  let otpSecret;
  if (existsSync(walkthroughEnvFile) && !reset) {
    const existing = parseEnvFile(walkthroughEnvFile);
    authSecret = existing.BETTER_AUTH_SECRET || randomBytes(32).toString("hex");
    otpSecret = existing.AUTH_OTP_SECRET || randomBytes(32).toString("hex");
  } else {
    authSecret = randomBytes(32).toString("hex");
    otpSecret = randomBytes(32).toString("hex");
  }

  const migUrl = `postgresql://${encodeURIComponent(roles.migUser)}:${encodeURIComponent(roles.migPass)}@127.0.0.1:${PG_PORT}/${WALKTHROUGH_DB}`;
  const appUrl = `postgresql://${encodeURIComponent(roles.appUser)}:${encodeURIComponent(roles.appPass)}@127.0.0.1:${PG_PORT}/${WALKTHROUGH_DB}`;
  assertLoopbackTestUrl("MIGRATION_DATABASE_URL", migUrl);
  assertLoopbackTestUrl("DATABASE_URL", appUrl);

  const envLines = [
    `# Gitignored isolated Stage 1 local walkthrough configuration (permissions 0600)`,
    `# Never commit or print secret values.`,
    `DATABASE_URL=${appUrl}`,
    `MIGRATION_DATABASE_URL=${migUrl}`,
    `BETTER_AUTH_URL=${WALKTHROUGH_ORIGIN}`,
    `BETTER_AUTH_SECRET=${authSecret}`,
    `AUTH_OTP_SECRET=${otpSecret}`,
    `SMTP_URL=smtp://127.0.0.1:${WALKTHROUGH_SMTP_PORT}`,
    `AUTH_FROM_EMAIL=accounts@example.test`,
    `AUTH_LOCAL_TEST_MODE=true`,
    `GHUMIOO_LOCAL_DEMO=false`,
    `GHUMIOO_OTP_LOCAL_SIMULATION=true`,
    `GHUMIOO_OTP_PROVIDER=simulated`,
    `GHUMIOO_NOTIFICATION_WORKER_LOCAL_SIMULATION=true`,
    `GHUMIOO_NOTIFICATION_PROVIDER=simulated`,
    `GHUMIOO_NOTIFICATION_QUIET_HOURS_ENABLED=true`,
    `GHUMIOO_REAL_WORLD_MATCHING_TEST=automatic`,

    `TRAVEL_REQUEST_SUBMISSION_ENABLED=true`,
    `SUPPLIER_APPLICATION_SUBMISSION_ENABLED=true`,
    `OPPORTUNITY_ISOLATED_TEST_ENABLED=true`,
    `GHUMIOO_CHECKOUT_FIXTURES=true`,
    `GHUMIOO_TEST_PLATFORM_FIXTURES=false`,
  ];

  const tmpPath = `${walkthroughEnvFile}.tmp`;
  writeFileSync(tmpPath, `${envLines.join("\n")}\n`, { mode: 0o600 });
  chmodSync(tmpPath, 0o600);
  writeFileSync(walkthroughEnvFile, readFileSync(tmpPath), { mode: 0o600 });
  chmodSync(walkthroughEnvFile, 0o600);
  rmSync(tmpPath, { force: true });

  console.log(`[walkthrough] Applying migrations to ${WALKTHROUGH_DB}...`);
  execFileSync("node", ["scripts/migrate.mjs"], {
    cwd: rootDir,
    stdio: "inherit",
    env: { ...process.env, MIGRATION_DATABASE_URL: migUrl },
  });

  console.log(`[walkthrough] Applying least-privilege runtime grants to ${WALKTHROUGH_DB}...`);
  execFileSync(
    "psql",
    [
      "-X",
      "-q",
      "-h",
      "127.0.0.1",
      "-p",
      String(PG_PORT),
      "-U",
      roles.migUser,
      "-d",
      WALKTHROUGH_DB,
      "-v",
      "ON_ERROR_STOP=1",
      "-v",
      `runtime_role=${roles.appUser}`,
      "-f",
      "db/runtime-grants.sql",
    ],
    {
      cwd: rootDir,
      stdio: "inherit",
      env: { ...process.env, PGPASSWORD: roles.migPass },
    },
  );

  console.log(`[walkthrough] Ready.`);
  console.log(`  Database:    ${WALKTHROUGH_DB} (loopback 127.0.0.1:${PG_PORT}, isolated _test)`);
  console.log(`  Config file: .local-development/walkthrough/environment (mode 0600, gitignored)`);
  console.log(`  App URL:     ${WALKTHROUGH_ORIGIN}`);
  console.log(`  Mailbox URL: http://127.0.0.1:${WALKTHROUGH_MAIL_UI_PORT}/ (SMTP 127.0.0.1:${WALKTHROUGH_SMTP_PORT})`);
  console.log(`  Next steps (separate terminals, zero manual secret exports required):`);
  console.log(`    Terminal 1: pnpm walkthrough:mail`);
  console.log(`    Terminal 2: pnpm walkthrough:app`);
  console.log(`    Terminal 3: pnpm walkthrough:otp --email <synthetic-email>`);
  console.log(`    Terminal 4: pnpm walkthrough:worker --once  |  pnpm walkthrough:inspect`);
}

function runInherited(command, commandArgs, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, commandArgs, {
      cwd: rootDir,
      env,
      stdio: "inherit",
    });
    child.on("error", reject);
    child.on("exit", (code, signal) => {
      if (signal) process.kill(process.pid, signal);
      else resolve(code ?? 0);
    });
  });
}

async function cmdMail() {
  loadWalkthroughEnv();
  const smtpFree = await checkPortAvailable(WALKTHROUGH_SMTP_PORT, "127.0.0.1");
  const uiFree = await checkPortAvailable(WALKTHROUGH_MAIL_UI_PORT, "127.0.0.1");
  if (!smtpFree || !uiFree) {
    throw new Error(
      `Walkthrough mailbox ports (${WALKTHROUGH_SMTP_PORT}/${WALKTHROUGH_MAIL_UI_PORT}) are already in use. Stop the conflicting process before starting.`,
    );
  }
  const code = await runInherited("node", ["scripts/local-mail.mjs", "--walkthrough"], sanitizeEnv({}));
  process.exit(code);
}

async function cmdApp(args) {
  const env = loadWalkthroughEnv();
  const portFree = await checkPortAvailable(WALKTHROUGH_APP_PORT, "localhost");
  if (!portFree) {
    throw new Error(
      `Walkthrough application port ${WALKTHROUGH_APP_PORT} is already in use. Stop the conflicting process first.`,
    );
  }
  delete env.MIGRATION_DATABASE_URL;
  const code = await runInherited(
    process.execPath,
    ["node_modules/next/dist/bin/next", ...(args.includes("--built") ? ["start"] : ["dev", "--webpack"]), "--hostname", "localhost", "--port", String(WALKTHROUGH_APP_PORT)],
    sanitizeEnv(env),
  );
  process.exit(code);
}

async function cmdOtp(args) {
  const env = loadWalkthroughEnv();
  delete env.MIGRATION_DATABASE_URL;
  const code = await runInherited(
    "node",
    ["--import", "./scripts/register-ts-alias.mjs", "scripts/otp-inspect.mjs", ...args],
    sanitizeEnv(env),
  );
  process.exit(code);
}

async function cmdWorker(args) {
  const env = loadWalkthroughEnv();
  delete env.MIGRATION_DATABASE_URL;
  const code = await runInherited(
    "node",
    ["--import", "./scripts/register-ts-alias.mjs", "scripts/notification-worker.mjs", ...args],
    sanitizeEnv(env),
  );
  process.exit(code);
}

async function cmdInspect(args) {
  const env = loadWalkthroughEnv();
  delete env.MIGRATION_DATABASE_URL;
  const code = await runInherited(
    "node",
    ["--import", "./scripts/register-ts-alias.mjs", "scripts/notification-inspect.mjs", ...args],
    sanitizeEnv(env),
  );
  process.exit(code);
}

async function cmdStatus() {
  const initialized = existsSync(walkthroughEnvFile);
  const settings = initialized ? loadWalkthroughEnv() : null;
  let dbPresent = false;
  let pgRunning = false;
  try {
    ensurePostgresReady();
    pgRunning = true;
    dbPresent = dbExists(WALKTHROUGH_DB);
  } catch {
    pgRunning = false;
  }
  const appListening = !(await checkPortAvailable(WALKTHROUGH_APP_PORT, "localhost"));
  const mailListening = !(await checkPortAvailable(WALKTHROUGH_MAIL_UI_PORT, "127.0.0.1"));
  const perms = initialized ? (statSync(walkthroughEnvFile).mode & 0o777).toString(8).padStart(4, "0") : "none";

  console.log(
    JSON.stringify(
      {
        mode: "stage_1_local_walkthrough",
        database: WALKTHROUGH_DB,
        configInitialized: initialized,
        configMode: perms,
        postgresRunning: pgRunning,
        databaseExists: dbPresent,
        appUrl: WALKTHROUGH_ORIGIN,
        appListening,
        mailboxUrl: `http://127.0.0.1:${WALKTHROUGH_MAIL_UI_PORT}/`,
        mailListening,
        simulatedProviders: settings ? settings.GHUMIOO_NOTIFICATION_PROVIDER === "simulated" && settings.GHUMIOO_OTP_PROVIDER === "simulated" : null,
      },
      null,
      2,
    ),
  );
}

async function cmdCleanup(args) {
  const confirmDrop = args.includes("--confirm-drop");
  if (!confirmDrop) {
    throw new Error(
      `Refused: cleanup drops disposable database "${WALKTHROUGH_DB}" and removes .local-development/walkthrough/. Pass "--confirm-drop" to confirm.`,
    );
  }
  let pgRunning = false;
  try {
    ensurePostgresReady();
    pgRunning = true;
  } catch {
    pgRunning = false;
  }
  if (!pgRunning) throw new Error("Start the walkthrough database before cleanup so its removal can be verified.");
  if (dbExists(WALKTHROUGH_DB)) {
    console.log(`[walkthrough] Dropping disposable database ${WALKTHROUGH_DB}...`);
    execFileSync(
      "psql",
      [
        "-X",
        "-v",
        "ON_ERROR_STOP=1",
        "-h",
        devStateDir,
        "-p",
        String(PG_PORT),
        "-U",
        "ghumioo_local_admin",
        "-d",
        "postgres",
        "-c",
        `DROP DATABASE IF EXISTS ${WALKTHROUGH_DB} WITH (FORCE);`,
      ],
      { stdio: "inherit" },
    );
  }
  if (existsSync(walkthroughDir)) {
    rmSync(walkthroughDir, { recursive: true, force: true });
    console.log("[walkthrough] Removed .local-development/walkthrough/ configuration.");
  }
  console.log("[walkthrough] Cleanup complete. Shared PostgreSQL, dev:mail, and .local-demo were NOT stopped or modified.");
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  switch (command) {
    case "init":
      await cmdInit(rest);
      break;
    case "prepare":
    case "match": {
      const env = loadWalkthroughEnv();
      if (command === "match") delete env.MIGRATION_DATABASE_URL;
      process.exitCode = await runInherited(process.execPath,
        ["--import", "./scripts/register-ts-alias.mjs", "scripts/walkthrough-fixtures.mjs", command], sanitizeEnv(env));
      break;
    }
    case "enroll": {
      const env = loadWalkthroughEnv();
      process.exitCode = await runInherited(process.execPath,
        ["scripts/operator-security.mjs", "--test", "enroll", "operator@example.test"], sanitizeEnv(env));
      break;
    }
    case "mail":
      await cmdMail();
      break;
    case "app":
      await cmdApp(rest);
      break;
    case "otp":
      await cmdOtp(rest);
      break;
    case "worker":
      await cmdWorker(rest);
      break;
    case "inspect":
      await cmdInspect(rest);
      break;
    case "status":
      await cmdStatus();
      break;
    case "cleanup":
      await cmdCleanup(rest);
      break;
    default:
      console.error(
        "Usage: node scripts/local-walkthrough.mjs <init [--reset --confirm-drop] | mail | app [--built] | otp [args] | prepare | enroll | match | worker [args] | inspect [args] | status | cleanup --confirm-drop>",
      );
      process.exit(2);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
