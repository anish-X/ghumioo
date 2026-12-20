import { spawn, type ChildProcess } from "node:child_process";
import { createDecipheriv, hkdfSync, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { access } from "node:fs/promises";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { Pool } from "pg";
import { SMTPServer } from "smtp-server";
import type { OtpPurpose } from "@/features/accounts/otp-policy";
import { isolatedTestDatabase } from "./test-database";

function unsealTestSimulatedOtpPayload(
  challengeId: string,
  sealed: string,
  secret: string,
): { otp: string; phoneE164: string; purpose: OtpPurpose; issuedAt: string } {
  const key = Buffer.from(hkdfSync("sha256", secret, "", "ghumioo/otp/v1/sim-outbox", 32));
  const raw = Buffer.from(sealed, "base64url");
  const cipher = createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12));
  cipher.setAAD(Buffer.from(`otp-sim:${challengeId}`));
  cipher.setAuthTag(raw.subarray(12, 28));
  return JSON.parse(Buffer.concat([cipher.update(raw.subarray(28)), cipher.final()]).toString("utf8")) as {
    otp: string;
    phoneE164: string;
    purpose: OtpPurpose;
    issuedAt: string;
  };
}

const ipHeader = "x-ghumioo-test-client-ip";
export const fixturePassword = "Foundation fixture login 123!";
export const fixtureAddress = () => `phase4a-${randomUUID()}@example.test`;

export type FoundationTestOptions = {
  hostname?: "127.0.0.1" | "localhost";
  platformFixtures?: boolean;
  otpLocalSimulation?: boolean;
  operatorTotp?: boolean;
};

export type ProvisionOptions = {
  phone?: string;
  phoneCountry?: string;
  verifyPhone?: boolean;
};

export async function startFoundation(
  defaultPort: number,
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
  const port = defaultPort + Number(process.env.TEST_APP_PORT_OFFSET ?? 0);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid test application port.");
  const hostname = options?.hostname ?? "127.0.0.1";
  const platformFixtures = options?.platformFixtures ?? (hostname !== "localhost");
  const baseURL = `http://${hostname}:${port}`;
  await access(".next/BUILD_ID").catch(() => { throw new Error("Build the production test application before starting it."); });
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
    AUTH_OTP_SECRET: randomBytes(40).toString("hex"),
    GHUMIOO_OTP_LOCAL_SIMULATION: String(options?.otpLocalSimulation ?? true),
    GHUMIOO_OTP_PROVIDER: "simulated",
    SMTP_URL: `smtp://127.0.0.1:${address.port}`,
    AUTH_FROM_EMAIL: "accounts@example.test",
    AUTH_TRUSTED_IP_HEADER: useTrustedIp ? ipHeader : undefined,
    TRAVEL_REQUEST_SUBMISSION_ENABLED: String(enableSubmission),
    SUPPLIER_APPLICATION_SUBMISSION_ENABLED: String(enableSupplierSubmission),
    OPPORTUNITY_ISOLATED_TEST_ENABLED: String(enableTestOpportunities),
    GHUMIOO_ANONYMOUS_OFFER_FIXTURES: String(enableAnonymousOfferFixtures),
    GHUMIOO_TEST_PLATFORM_FIXTURES: String(platformFixtures),
    GHUMIOO_LOCAL_OPERATOR_TOTP: String(options?.operatorTotp ?? false),
    OPERATOR_TOTP_KEYS: options?.operatorTotp ? randomBytes(32).toString("hex") : undefined,
  };
  const admin = new Pool({ connectionString: maintenance, max: 4 });
  const app = new Pool({ connectionString: runtime, max: 2 });
  let child: ChildProcess | undefined;
  let output = "";

  async function stopApp() {
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
    const stopped = once(child, "exit");
    const force = setTimeout(() => child?.kill("SIGKILL"), 5_000);
    child.kill();
    try { await stopped; } finally { clearTimeout(force); }
  }

  async function launch() {
    output = "";
    child = spawn(process.execPath, [resolve("node_modules/next/dist/bin/next"), "start", "--hostname", hostname, "--port", String(port)], {
      env: {
        ...process.env,
        ...env,
        VITEST: undefined,
        MIGRATION_DATABASE_URL: undefined,
        TEST_PROVISION_DATABASE_URL: undefined,
        TEST_DATABASE_URL: undefined,
        TEST_MIGRATION_DATABASE_URL: undefined,
        SPARROW_SMS_TOKEN: undefined,
        SPARROW_SMS_API_KEY: undefined,
        RESEND_API_KEY: undefined,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    child.stdout?.on("data", (chunk) => { output = (output + chunk).slice(-6000); });
    child.stderr?.on("data", (chunk) => { output = (output + chunk).slice(-6000); });
    for (let attempt = 0; attempt < 80; attempt++) {
      // A private provider process must be running even if the port was previously used.
      if (child.exitCode !== null || child.signalCode !== null) break;
      const ready = await fetch(`${baseURL}/api/account/session`, { signal: AbortSignal.timeout(500) }).catch(() => null);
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
    const { rows: [encoding] } = await admin.query<{ server_encoding: string }>("SHOW server_encoding");
    if (encoding?.server_encoding !== "UTF8") {
      throw new Error("Provision the disposable test database from template0 with UTF8 encoding.");
    }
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

  const ipRange = randomBytes(2).readUInt16BE(0) << 8;
  let nextIp = 10;
  const headersFor = (ip: string): Record<string, string> => useTrustedIp ? { [ipHeader]: ip } : {};
  function newIp() {
    const address = ipRange + nextIp++;
    return `10.${(address >>> 16) & 255}.${(address >>> 8) & 255}.${address & 255}`;
  }

  function authPost(route: string, body: Record<string, string>, ip: string, session?: Headers) {
    const headers = new Headers(session);
    headers.set("Origin", baseURL);
    headers.set("Content-Type", "application/json");
    for (const [name, value] of Object.entries(headersFor(ip))) if (value) headers.set(name, value);
    return fetch(`${baseURL}/api/auth/${route}`, { headers, method: "POST", body: JSON.stringify(body), redirect: "manual" });
  }

  async function readSimulatedOtp(email: string, purpose: OtpPurpose = "verify_account_phone") {
    for (let attempt = 0; attempt < 40; attempt++) {
      const { rows: [row] } = await admin.query<{
        challenge_id: string;
        encrypted_payload: string | null;
      }>(
        `SELECT o.challenge_id, o.encrypted_payload
           FROM phone_otp_sim_outbox o
           JOIN phone_verification_challenge c ON c.id = o.challenge_id
           JOIN "user" u ON u.id = o.user_id
          WHERE u.email = lower($1) AND o.purpose = $2 AND c.status = 'active' AND o.encrypted_payload IS NOT NULL
          ORDER BY o.created_at DESC
          LIMIT 1`,
        [email, purpose],
      );
      if (row?.encrypted_payload) {
        return unsealTestSimulatedOtpPayload(row.challenge_id, row.encrypted_payload, env.AUTH_OTP_SECRET);
      }
      await delay(50);
    }
    throw new Error(`No active simulated OTP found for ${email} (${purpose}).`);
  }

  async function verifyPhone(email: string, session: Headers, ip: string, purpose: OtpPurpose = "verify_account_phone") {
    const requested = await authPost("request-phone-otp", { purpose }, ip, session);
    if (!requested.ok) {
      throw new Error(`Local OTP request failed with ${requested.status}: ${await requested.text()}`);
    }
    const simulated = await readSimulatedOtp(email, purpose);
    const verified = await authPost("verify-phone-otp", { purpose, code: simulated.otp }, ip, session);
    if (!verified.ok) {
      throw new Error(`Local OTP verification failed with ${verified.status}: ${await verified.text()}`);
    }
    return simulated;
  }

  // Separate from the explicit notification fixtures (3000+ and 6000+).
  // Each suite runs serially per database. Reserve locally before returning
  // so concurrent registrations within a suite also receive distinct numbers.
  let phoneSuffix = 3999;
  async function nextAvailableFixturePhone(): Promise<string> {
    const { rows } = await admin.query<{ phone: string }>(
      `SELECT phone_e164 AS phone FROM user_contact
       UNION SELECT pending_phone_e164 FROM user_contact WHERE pending_phone_e164 IS NOT NULL
       UNION SELECT phone_e164 FROM phone_verification_challenge`,
    );
    const used = new Set(rows.map(({ phone }) => phone));
    while (phoneSuffix < 5999) {
      const candidate = "+977980000" + String(++phoneSuffix);
      if (!used.has(candidate)) return candidate;
    }
    throw new Error("The disposable fixture phone range is exhausted. Use a fresh test database.");
  }

  async function provision(
    email = fixtureAddress(),
    name = "Phase 4A traveller",
    extra: Record<string, string> = {},
    provisionOptions: ProvisionOptions = {},
  ) {
    const ip = newIp();
    const phone = extra.phone ?? provisionOptions.phone ?? (await nextAvailableFixturePhone());
    const phoneCountry = extra.phoneCountry ?? provisionOptions.phoneCountry ?? "NP";
    const registration = await authPost(
      "sign-up/email",
      { email, name, phone, phoneCountry, password: fixturePassword, ...extra },
      ip,
    );
    if (!registration.ok) throw new Error(`Local registration failed with ${registration.status}.`);
    const link = await mailLink(email, "/verify-email");
    const verification = await authPost("complete-registration", { token: new URL(link).hash.slice(1), name, newPassword: fixturePassword }, ip);
    if (!verification.ok) {
      throw new Error(`Local email verification failed with ${verification.status}.`);
    }
    const signedIn = await signIn(email, ip);
    if (provisionOptions.verifyPhone !== false) {
      await verifyPhone(email, signedIn.session, ip, "verify_account_phone");
    }
    return { email, phone, ip, ...signedIn };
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
    headersFor, newIp, mailLink, readSimulatedOtp, verifyPhone, provision, signIn, fixturePhone: nextAvailableFixturePhone,
  };
}
