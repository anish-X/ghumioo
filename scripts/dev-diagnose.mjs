import "./register-ts-alias.mjs";
import { createRequire } from "node:module";
const { loadEnvConfig } = createRequire(import.meta.resolve("next/package.json"))("@next/env");
import { smtpTransport } from "../src/server/email/transport.ts";
import { Client } from "pg";

const { readFoundationConfig } = await import("../src/server/database/environment-config.ts");
const report = (message) => console.log(message);
const fail = (message) => { report(message); process.exitCode = 1; };
const { loadedEnvFiles } = loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
report(`Next.js development environment files: ${loadedEnvFiles.map(({ path }) => path).join(", ") || "none"}`);
let config;
try {
  config = readFoundationConfig(process.env);
} catch (error) {
  // The shared parser builds messages only from field names and fixed rules.
  fail(error.message);
}
if (!config) {
  if (!process.env.DATABASE_URL) fail("Accounts are disabled because DATABASE_URL is missing.");
  process.exit();
}

report(`Canonical application origin: ${config.origin.origin}`);
const client = new Client({ connectionString: config.database.href, connectionTimeoutMillis: 3_000, statement_timeout: 3_000 });
try {
  await client.connect();
  const { rows: [readiness] } = await client.query(`
    SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'transactional_email' AND column_name = 'application_origin') AS mail_scope,
           r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolbypassrls
           OR has_schema_privilege(current_user, 'public', 'CREATE') AS elevated,
           NOT EXISTS (
             SELECT FROM (VALUES ('"user"'), ('"session"'), ('verification'), ('"rateLimit"'),
               ('customer_profile'), ('organization_membership'), ('auth_challenge'), ('transactional_email')) AS expected(name)
              WHERE to_regclass(name) IS NULL OR NOT has_table_privilege(current_user, to_regclass(name), 'SELECT')
           ) AS readable
      FROM pg_roles r WHERE rolname = current_user`);
  if (readiness.elevated) fail("Database connected with a privileged role. Configure the restricted runtime role.");
  if (!readiness.readable || !readiness.mail_scope) fail("Database connected. Apply the foundation migrations and runtime grants.");
  if (!readiness.elevated && readiness.readable && readiness.mail_scope) report("Database connection, foundation tables and runtime role checks passed.");
} catch {
  fail("Database connection failed. Check the local service, runtime credentials and TLS settings.");
} finally {
  await client.end();
}

try {
  const port = config.smtp.port || (config.smtp.protocol === "smtps:" ? "465" : "25");
  report(`SMTP endpoint: ${config.smtp.hostname}:${port} (${config.smtp.protocol === "smtps:" ? "implicit TLS" : "local plaintext"})`);
  report(`Sender configuration passed syntax validation: ${config.AUTH_FROM_EMAIL}`);
  const transport = smtpTransport(config.smtp);
  await transport.verify();
  report("SMTP connection passed. Send a verification email to confirm delivery.");
} catch {
  fail("SMTP connection failed. Start the local mailbox or check the configured SMTP credentials.");
}

if (config.local && config.smtp.hostname === "127.0.0.1" && config.smtp.port === "1025") {
  const inbox = "http://127.0.0.1:8025/";
  const reachable = await fetch(inbox, { signal: AbortSignal.timeout(2_000) }).then((response) => response.ok).catch(() => false);
  if (reachable) report(`Local inbox reachable: ${inbox}`);
  else fail(`Local inbox unreachable: ${inbox}. Start pnpm dev:mail.`);
}

try {
  const response = await fetch(new URL("/login", config.origin), {
    redirect: "manual", signal: AbortSignal.timeout(5_000),
  });
  if (!response.ok || (await response.text()).includes("Account services are currently unavailable.")) {
    fail("The running application did not serve the configured sign-in form. Restart pnpm dev and check its origin.");
  } else {
    report("Sign-in is reachable on the configured application origin.");
  }
} catch {
  fail("The canonical application origin is unreachable. Start pnpm dev and check its hostname and port.");
}
