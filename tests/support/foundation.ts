import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { Pool } from "pg";
import { SMTPServer } from "smtp-server";
import { isolatedTestDatabase } from "./test-database";

const ipHeader = "x-ghumioo-test-client-ip";
export const fixturePassword = "Foundation fixture login 123!";
export const fixtureAddress = () => `phase4a-${randomUUID()}@example.test`;

export type FoundationTestOptions = {
  hostname?: "127.0.0.1" | "localhost";
  platformFixtures?: boolean;
};

export async function startFoundation(
  port: number,
  useTrustedIp = false,
  enableSubmission = false,
  enableSupplierSubmission = false,
  enableTestOpportunities = false,
  enableAnonymousOfferFixtures = false,
  options?: FoundationTestOptions,
) {
  const runtime = process.env.TEST_DATABASE_URL;
  const maintenance = process.env.TEST_MIGRATION_DATABASE_URL;
  if (!runtime || !maintenance) throw new Error("Set TEST_DATABASE_URL and TEST_MIGRATION_DATABASE_URL for the dedicated PostgreSQL test database.");
  const appDatabase = isolatedTestDatabase(runtime);
  const ownerDatabase = isolatedTestDatabase(maintenance);
  if (ownerDatabase.host !== appDatabase.host || ownerDatabase.pathname !== appDatabase.pathname ||
      decodeURIComponent(appDatabase.username) === decodeURIComponent(ownerDatabase.username)) {
    throw new Error("Use the same loopback _test database with separate runtime and migration roles.");
  }
  const hostname = options?.hostname ?? "127.0.0.1";
  const platformFixtures = options?.platformFixtures ?? (hostname !== "localhost");
  const baseURL = `http://${hostname}:${port}`;
  const mail = new Map<string, string[]>();
  const smtp = new SMTPServer({
    disabledCommands: ["AUTH", "STARTTLS"],
    onData(stream, session, callback) {
      let content = "";
      stream.setEncoding("utf8");
      stream.on("data", (chunk) => { content += chunk; });
      stream.on("end", () => {
        for (const { address } of session.envelope.rcptTo) {
          mail.set(address, [...mail.get(address) ?? [], content]);
        }
        callback();
      });
      stream.on("error", callback);
    },
  });
  const smtpListener = smtp.listen(0, "127.0.0.1");
  await once(smtpListener, "listening");
  const address = smtpListener.address();
  if (!address || typeof address === "string") throw new Error("The test SMTP listener could not start.");
  const env = {
    DATABASE_URL: runtime,
    GHUMIOO_LOCAL_DEMO: "false",
    GHUMIOO_DEMO_PRODUCTION_PREVIEW: "false",
    AUTH_LOCAL_TEST_MODE: "true",
    BETTER_AUTH_URL: baseURL,
    BETTER_AUTH_SECRET: randomBytes(40).toString("hex"),
    SMTP_URL: `smtp://127.0.0.1:${address.port}`,
    AUTH_FROM_EMAIL: "accounts@example.test",
    AUTH_TRUSTED_IP_HEADER: useTrustedIp ? ipHeader : undefined,
    TRAVEL_REQUEST_SUBMISSION_ENABLED: String(enableSubmission),
    SUPPLIER_APPLICATION_SUBMISSION_ENABLED: String(enableSupplierSubmission),
    OPPORTUNITY_ISOLATED_TEST_ENABLED: String(enableTestOpportunities),
    GHUMIOO_ANONYMOUS_OFFER_FIXTURES: String(enableAnonymousOfferFixtures),
    GHUMIOO_TEST_PLATFORM_FIXTURES: String(platformFixtures),
  };
  const admin = new Pool({ connectionString: maintenance, max: 4 });
  const app = new Pool({ connectionString: runtime, max: 2 });
  let child: ChildProcess | undefined;
  let output = "";

  async function stopApp() {
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
    const stopped = once(child, "exit");
    child.kill();
    await stopped;
  }

  async function launch() {
    child = spawn(process.execPath, [resolve("node_modules/next/dist/bin/next"), "start", "--hostname", hostname, "--port", String(port)], {
      env: {
        ...process.env,
        ...env,
        VITEST: undefined,
        MIGRATION_DATABASE_URL: undefined,
        TEST_DATABASE_URL: undefined,
        TEST_MIGRATION_DATABASE_URL: undefined,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    child.stdout?.on("data", (chunk) => { output = (output + chunk).slice(-6000); });
    child.stderr?.on("data", (chunk) => { output = (output + chunk).slice(-6000); });
    for (let attempt = 0; attempt < 80; attempt++) {
      // A private provider process must be running even if the port was previously used.
      if (child.exitCode !== null || child.signalCode !== null) break;
      const ready = await fetch(`${baseURL}/api/account/session`).catch(() => null);
      if (ready?.ok && output.includes("Ready")) return;
      await delay(100);
    }
    throw new Error(`The production test server did not start.\n${output}`);
  }

  async function close() {
    await stopApp();
    await Promise.all([admin.end(), app.end(), new Promise<void>((done) => smtp.close(() => done()))]);
  }

  try {
    await admin.query("SELECT 1 FROM ghumioo_migrations");
    await app.query('SELECT 1 FROM "user"');
    await launch();
  } catch (error) {
    await close();
    throw error;
  }

  async function mailLink(email: string, route: string, except?: string) {
    const linkPattern = new RegExp(`http:\\/\\/(?:127\\.0\\.0\\.1|localhost):[0-9]+\\/[^\\s<"]+`, "g");
    for (let attempt = 0; attempt < 100; attempt++) {
      const content = (mail.get(email) ?? []).slice().reverse().join("\n").replace(/=\r?\n/g, "")
        .replace(/=([0-9A-F]{2})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
      const link = content.match(linkPattern)?.find((value) => value !== except && new URL(value).pathname.includes(route));
      if (link) return link;
      await delay(100);
    }
    throw new Error(`No local mail arrived for ${route}.`);
  }

  const [subnetA, subnetB] = randomBytes(2);
  let nextIp = 10;
  const headersFor = (ip: string): Record<string, string> => useTrustedIp ? { [ipHeader]: ip } : {};
  const newIp = () => `10.${subnetA}.${subnetB}.${nextIp++}`;

  function authPost(route: string, body: Record<string, string>, ip: string, session?: Headers) {
    const headers = new Headers(session);
    headers.set("Origin", baseURL);
    headers.set("Content-Type", "application/json");
    for (const [name, value] of Object.entries(headersFor(ip))) if (value) headers.set(name, value);
    return fetch(`${baseURL}/api/auth/${route}`, { headers, method: "POST", body: JSON.stringify(body), redirect: "manual" });
  }

  async function provision(email = fixtureAddress(), name = "Phase 4A traveller", extra: Record<string, string> = {}) {
    const ip = newIp();
    const registration = await authPost("sign-up/email", { email, name, password: fixturePassword, ...extra }, ip);
    if (!registration.ok) throw new Error(`Local registration failed with ${registration.status}.`);
    const link = await mailLink(email, "/verify-email");
    const verification = await authPost("complete-registration", { token: new URL(link).hash.slice(1), name, newPassword: fixturePassword }, ip);
    if (!verification.ok) {
      throw new Error(`Local email verification failed with ${verification.status}.`);
    }
    return { email, ip, ...await signIn(email, ip) };
  }

  async function signIn(email: string, ip: string, password = fixturePassword) {
    const login = await authPost("sign-in/email", { email, password }, ip);
    const sessionCookie = login.headers.getSetCookie().find((cookie) => cookie.startsWith("better-auth.session_token="));
    if (!login.ok || !sessionCookie) throw new Error(`Local sign-in failed with ${login.status}.`);
    const session = new Headers({ Cookie: sessionCookie.split(";")[0] ?? "" });
    return { login, session };
  }

  return {
    env, baseURL, admin, app, close, restart: async () => { await stopApp(); await launch(); }, authPost,
    headersFor, newIp, mailLink, provision, signIn,
  };
}
