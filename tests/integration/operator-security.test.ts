import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { copyFile, mkdir, rm } from "node:fs/promises";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { POST as authRoutePost } from "@/app/api/auth/[...all]/route";
import { readOperatorTotpSecurity } from "@/server/auth/operator-totp";
import { database } from "@/server/database/connection";
import { operationsOverview } from "@/server/operations/overview";
import { reviewSupplier, setAccountStatus } from "@/server/organizations/administration";
import { changeQuotationOversight, readQuotationOversight } from "@/server/quotations/oversight";
import { readCheckoutOversight } from "@/server/checkout/orders";
import { homeDefaults } from "@/features/editorial/contract";
import { releaseEditorialRevision, saveEditorialDraft } from "@/server/editorial/content";
import { saveSupplierListingDraft } from "@/server/listings/supplier-drafts";
import { readListingReviewQueue, reviewSupplierListing, submitSupplierListing } from "@/server/listings/supplier-listing-review";
import { supplierCatalogueIdentity } from "@/features/listings/supplier-listing";
import { readOperatorNotificationDashboard, readOperatorNotificationJobDetail } from "@/server/notifications/diagnostics";
import { resolveAmbiguousNotification } from "@/server/notifications/worker";
import { createOpportunityGrant, revokeOpportunityGrant } from "@/server/opportunities/operations";
import { changeApplicantApplication, createApplication, listReviewApplications, readReviewApplication, reviewApplication, saveApplication } from "@/server/supplier-onboarding/applications";
import { openSupplierDocument, readSupplierDocuments, reviewSupplierDocument } from "@/server/supplier-onboarding/documents";
import { confirmSupplierVoiceCall, readSupplierVoiceCall, requestSupplierVoiceCode } from "@/server/supplier-onboarding/voice-verification";
import { blankApplication } from "@/features/supplier-onboarding/application";
import { fixtureAddress, startFoundation } from "../support/foundation";
import { fixtureTotpCode } from "../support/operator-totp";
import { approveFixtureSupplier, fixtureUserId } from "../support/opportunities";

let app: Awaited<ReturnType<typeof startFoundation>>;
let runtimePool: ReturnType<typeof database>;

beforeAll(async () => {
  app = await startFoundation(3127, true, true, true, true, true, {
    hostname: "localhost",
    platformFixtures: false,
    operatorTotp: true,
  });
  for (const [key, value] of Object.entries(app.env)) {
    if (value !== undefined) vi.stubEnv(key, value);
  }
  runtimePool = database();
});

afterAll(async () => {
  await Promise.all([runtimePool?.end(), app?.close()]);
  vi.unstubAllEnvs();
});

async function userIdFor(email: string) {
  const { rows: [user] } = await app.admin.query<{ id: string }>('SELECT id FROM "user" WHERE email = $1', [email]);
  if (!user) throw new Error(`Missing test user for ${email}`);
  return user.id;
}

function hostSession(session: Headers, hostOverride?: string | null) {
  const headers = new Headers(session);
  const url = new URL(app.baseURL);
  if (hostOverride === undefined) {
    headers.set("Host", url.host);
  } else if (hostOverride !== null) {
    headers.set("Host", hostOverride);
  }
  headers.set("Origin", app.baseURL);
  return headers;
}

async function operatorApi(
  session: Headers,
  body: Record<string, unknown>,
  options?: { ip?: string; origin?: string; host?: string | null; contentType?: string },
) {
  const url = new URL("/api/auth/operator", app.baseURL);
  const headers = new Headers(session);
  headers.set("Origin", options?.origin ?? app.baseURL);
  if (options?.host === undefined) {
    headers.set("Host", url.host);
  } else if (options.host !== null) {
    headers.set("Host", options.host);
  }
  headers.set("Content-Type", options?.contentType ?? "application/json");
  for (const [k, v] of Object.entries(app.headersFor(options?.ip ?? app.newIp()))) {
    if (v) headers.set(k, v);
  }
  const request = new Request(url, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  return authRoutePost(request, { params: Promise.resolve({ all: ["operator"] }) } as never);
}

function runOperatorCli(args: string[], connectionUrl = process.env.TEST_MIGRATION_DATABASE_URL!) {
  const output = execFileSync(process.execPath, ["scripts/operator-security.mjs", "--test", ...args], {
    env: {
      ...process.env,
      NODE_ENV: "development",
      VERCEL: undefined,
      GHUMIOO_LOCAL_DEMO: undefined,
      MIGRATION_DATABASE_URL: connectionUrl,
    },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  return output.trim().split("\n").at(-1)!.trim();
}

async function provisionGrantedOperator(name = "Phase 6.3A Operator") {
  const op = await app.provision(fixtureAddress(), name);
  const id = await userIdFor(op.email);
  const { rows: [grant] } = await app.admin.query<{ grant_id: string }>(
    "INSERT INTO platform_administrator (user_id) VALUES ($1) RETURNING grant_id",
    [id],
  );
  return { ...op, id, grantId: grant!.grant_id };
}

function validSupplierApplication(name = `Gandaki Partner ${randomUUID().slice(0, 8)}`) {
  return {
    ...blankApplication(),
    legalName: name,
    businessType: "Company" as const,
    relationship: "Owner" as const,
    description: "Regional transport services",
    contactName: "Partner Owner",
    contactEmail: "partner@example.test",
    phone: "+977 9801234567",
    address: "Pokhara, Nepal",
    capability: "Licensed tourist vehicles",
    categories: ["transport" as const],
    destinations: ["pokhara" as const],
    capacity: 24,
    evidenceAcknowledged: true,
    step: 4,
  };
}

async function beginTotp(session: Headers, code?: string) {
  const response = await operatorApi(session, { operation: "totp-begin", code });
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  return await response.json() as { enrollmentId: string; setupKey: string; qr: string };
}

test("TOTP bootstrap is owner-issued, factor-specific, session-bound, expiring and invalidated on identity or grant changes", async () => {
  const operator = await provisionGrantedOperator();
  const peer = await provisionGrantedOperator();
  const customer = await app.provision();
  const code = runOperatorCli(["enroll-totp", operator.email]);
  const begin = { operation: "totp-begin", code };
  expect((await operatorApi(customer.session, begin)).status).toBe(403);
  expect((await operatorApi(peer.session, begin)).status).toBe(400);
  const peerSetup = await beginTotp(peer.session, runOperatorCli(["enroll-totp", peer.email]));
  const cancel = { operation: "totp-cancel", enrollmentId: peerSetup.enrollmentId };
  expect((await operatorApi(peer.session, cancel)).status).toBe(200);
  expect((await operatorApi(peer.session, {
    operation: "totp-confirm", enrollmentId: peerSetup.enrollmentId, code: fixtureTotpCode(peerSetup.setupKey),
  })).status).toBe(409);
  expect((await operatorApi(operator.session, { operation: "begin-registration", code })).status).toBe(400);
  expect((await operatorApi(operator.session, begin, { origin: "https://ghumioo.com" })).status).toBe(403);
  expect((await operatorApi(operator.session, { ...begin, code: "a".repeat(43) })).status).toBe(400);

  const previous = await beginTotp(operator.session, code);
  const newest = await beginTotp(operator.session, code);
  const confirm = (setup: typeof newest) => ({
    operation: "totp-confirm", enrollmentId: setup.enrollmentId, code: fixtureTotpCode(setup.setupKey),
  });
  const alternate = (await app.signIn(operator.email, app.newIp())).session;
  expect((await operatorApi(alternate, confirm(newest))).status).toBe(409);
  expect((await operatorApi(operator.session, confirm(previous))).status).toBe(409);
  await expect(operationsOverview(hostSession(operator.session))).rejects.toMatchObject({ code: "operator_mfa" });

  await app.admin.query("UPDATE platform_administrator SET grant_id = gen_random_uuid() WHERE user_id = $1", [operator.id]);
  expect((await operatorApi(operator.session, confirm(newest))).status).toBe(409);
  expect((await operatorApi(operator.session, begin)).status).toBe(400);

  const changed = await beginTotp(operator.session, runOperatorCli(["enroll-totp", operator.email]));
  await app.admin.query('UPDATE "user" SET status = $2 WHERE id = $1', [operator.id, "suspended"]);
  await app.admin.query('UPDATE "user" SET status = $2 WHERE id = $1', [operator.id, "active"]);
  const stale = await app.admin.query("SELECT 1 FROM operator_enrollment_authorization WHERE user_id = $1", [operator.id]);
  expect(stale.rowCount).toBe(0);
  expect((await operatorApi(operator.session, confirm(changed))).status).toBe(409);

  const expired = runOperatorCli(["enroll-totp", operator.email]);
  await app.admin.query(
    "UPDATE operator_enrollment_authorization SET created_at = now() - interval '16 minutes', expires_at = now() - interval '1 minute' WHERE user_id = $1",
    [operator.id],
  );
  expect((await operatorApi(operator.session, { ...begin, code: expired })).status).toBe(400);
  expect((await operatorApi(operator.session, { ...begin, code: expired })).status).toBe(429);
  await app.admin.query('UPDATE "user" SET "emailVerified" = false WHERE id = $1', [operator.id]);
  expect((await operatorApi(operator.session, begin)).status).toBe(401);
  await app.admin.query('UPDATE "user" SET status = $2 WHERE id = $1', [peer.id, "suspended"]);
  expect((await operatorApi(peer.session, begin)).status).toBe(401);
});

test("TOTP confirmation, six-digit verification and recovery codes survive concurrent PostgreSQL requests exactly once", async () => {
  const operator = await provisionGrantedOperator();
  const customer = await app.provision();
  const bootstrap = runOperatorCli(["enroll-totp", operator.email]);
  const setup = await beginTotp(operator.session, bootstrap);
  expect(setup.qr.startsWith("data:image/gif;base64,")).toBe(true);
  const current = Math.floor(Date.now() / 30_000);
  const previousCode = fixtureTotpCode(setup.setupKey, current - 1);
  const confirm = { operation: "totp-confirm", enrollmentId: setup.enrollmentId, code: previousCode };
  const confirmation = await Promise.all([operatorApi(operator.session, confirm), operatorApi(operator.session, confirm)]);
  expect(confirmation.map((result) => result.status).sort()).toEqual([200, 409]);
  const enrolled = await confirmation.find((result) => result.ok)!.json() as { recoveryCodes: string[] };
  expect(enrolled.recoveryCodes.length).toBe(10);
  expect(Object.keys(enrolled)).toEqual(["recoveryCodes"]);
  await expect(operationsOverview(hostSession(operator.session))).rejects.toMatchObject({ code: "operator_mfa" });
  expect((await operatorApi(operator.session, { operation: "totp-verify", code: previousCode })).status).toBe(400);
  expect((await operatorApi(operator.session, { operation: "totp-begin", code: bootstrap })).status).toBe(400);

  const second = (await app.signIn(operator.email, app.newIp())).session;
  const third = (await app.signIn(operator.email, app.newIp())).session;
  const attempt = { operation: "totp-verify", code: fixtureTotpCode(setup.setupKey, current) };
  const sessions = [operator.session, second];
  const verified = await Promise.all(sessions.map((session) => operatorApi(session, attempt)));
  expect(verified.map((result) => result.status).sort()).toEqual([200, 400]);
  const assured = hostSession(sessions[verified.findIndex((result) => result.ok)]!);
  const passwordOnly = hostSession(sessions[verified.findIndex((result) => !result.ok)]!);
  await expect(operationsOverview(passwordOnly)).rejects.toMatchObject({ code: "operator_mfa" });
  await expect(operationsOverview(assured)).resolves.toBeDefined();
  await expect(setAccountStatus(assured, { email: customer.email, status: "suspended" })).resolves.toBeUndefined();
  expect((await operatorApi(assured, { operation: "begin-registration" })).status).toBe(400);

  const enabled = process.env.GHUMIOO_LOCAL_OPERATOR_TOTP;
  const keyring = process.env.OPERATOR_TOTP_KEYS;
  try {
    vi.stubEnv("GHUMIOO_LOCAL_OPERATOR_TOTP", "false");
    await expect(operationsOverview(assured)).rejects.toMatchObject({ code: "operator_mfa" });
    expect((await operatorApi(assured, attempt)).status).toBe(404);
    vi.stubEnv("GHUMIOO_LOCAL_OPERATOR_TOTP", enabled);
    vi.stubEnv("OPERATOR_TOTP_KEYS", undefined);
    await expect(operationsOverview(assured)).rejects.toMatchObject({ code: "operator_mfa" });
    vi.stubEnv("OPERATOR_TOTP_KEYS", "invalid");
    await expect(operationsOverview(assured)).rejects.toMatchObject({ code: "operator_mfa" });
    expect((await operatorApi(assured, attempt)).status).toBe(404);
  } finally {
    vi.stubEnv("GHUMIOO_LOCAL_OPERATOR_TOTP", enabled);
    vi.stubEnv("OPERATOR_TOTP_KEYS", keyring);
  }

  const firstRecovery = { operation: "totp-recover", code: enrolled.recoveryCodes[0] };
  const recoverySessions = [passwordOnly, hostSession(third)];
  const recovered = await Promise.all(recoverySessions.map((session) => operatorApi(session, firstRecovery)));
  expect(recovered.map((result) => result.status).sort()).toEqual([200, 400]);
  const recoveredSession = recoverySessions[recovered.findIndex((result) => result.ok)]!;
  expect(await readOperatorTotpSecurity(recoveredSession)).toMatchObject({ verified: false, recoveryVerified: true });
  await expect(operationsOverview(recoveredSession)).rejects.toMatchObject({ code: "operator_mfa" });
  await expect(setAccountStatus(recoveredSession, { email: customer.email, status: "active" })).rejects.toMatchObject({ reason: "recent" });
  for (const operation of ["totp-begin", "totp-regenerate"]) {
    expect((await operatorApi(recoveredSession, { operation })).status).toBe(400);
  }
  const events = await app.admin.query("SELECT action, metadata FROM audit_event WHERE actor_id = $1 AND action LIKE 'operator.totp%'", [operator.id]);
  expect(events.rows.map(({ action }) => action).sort()).toEqual([
    "operator.totp_enrolled", "operator.totp_recovery_used", "operator.totp_verified",
  ]);
  expect(events.rows.every(({ metadata }) => Object.keys(metadata).length === 0)).toBe(true);

  await app.admin.query(`UPDATE operator_assurance SET verified_at = now() - interval '7 minutes',
    expires_at = now() + interval '15 minutes' WHERE user_id = $1`, [operator.id]);
  await expect(setAccountStatus(assured, { email: customer.email, status: "active" })).rejects.toMatchObject({ reason: "recent" });
  await app.admin.query(`UPDATE operator_assurance SET verified_at = now() - interval '31 minutes',
    expires_at = now() - interval '1 minute' WHERE user_id = $1`, [operator.id]);
  await expect(operationsOverview(assured)).rejects.toMatchObject({ code: "operator_mfa" });

  const offlineCode = runOperatorCli(["recover-totp", operator.email, `--confirm-recover=${operator.email}`]);
  await expect(operationsOverview(assured)).rejects.toMatchObject({ code: "unauthenticated" });
  const newSession = (await app.signIn(operator.email, app.newIp())).session;
  await expect(operationsOverview(hostSession(newSession))).rejects.toMatchObject({ code: "operator_mfa" });
  const replacement = await beginTotp(newSession, offlineCode);
  expect(replacement.setupKey !== setup.setupKey).toBe(true);
  const counts = await app.admin.query(`SELECT count(*)::int AS count FROM operator_totp_recovery r JOIN operator_totp_credential c
    ON c.id = r.credential_id WHERE c.user_id = $1`, [operator.id]);
  expect(counts.rows[0]?.count).toBe(0);

  await confirmAndVerify(newSession, replacement);
  await expect(setAccountStatus(hostSession(newSession), { email: customer.email, status: "active" })).resolves.toBeUndefined();
  await app.admin.query("DELETE FROM platform_administrator WHERE user_id = $1", [operator.id]);
  await expect(operationsOverview(hostSession(newSession))).rejects.toMatchObject({ code: "forbidden" });
});

async function confirmAndVerify(session: Headers, setup: Awaited<ReturnType<typeof beginTotp>>) {
  const step = Math.floor(Date.now() / 30_000);
  const confirmation = await operatorApi(session, { operation: "totp-confirm",
    enrollmentId: setup.enrollmentId, code: fixtureTotpCode(setup.setupKey, step - 1) });
  expect(confirmation.status).toBe(200);
  const { recoveryCodes } = await confirmation.json() as { recoveryCodes: string[] };
  expect((await operatorApi(session, { operation: "totp-verify", code: fixtureTotpCode(setup.setupKey, step) })).status).toBe(200);
  return { recoveryCodes, step };
}

test("historical WebAuthn never authorizes operations, and TOTP replacement revokes old assurance and credentials", async () => {
  const operator = await provisionGrantedOperator();
  const session = hostSession(operator.session);
  const { rows: [history] } = await app.admin.query<{ id: string }>(
    `INSERT INTO operator_credential (credential_id, user_id, grant_id, public_key, signature_counter, device_type, backed_up)
     VALUES ($1, $2, $3, decode('aa','hex'), 1, 'singleDevice', false) RETURNING id`,
    [randomUUID(), operator.id, operator.grantId],
  );
  await app.admin.query(`INSERT INTO operator_assurance
    (session_id, user_id, grant_id, auth_generation, credential_id, verified_at, expires_at)
    SELECT s.id, u.id, $2, u.decision_auth_generation, $3, now(), now() + interval '30 minutes'
      FROM "session" s JOIN "user" u ON s."userId" = u.id WHERE u.id = $1`, [operator.id, operator.grantId, history!.id]);
  await expect(operationsOverview(session)).rejects.toMatchObject({ code: "operator_mfa" });
  expect((await operatorApi(session, { operation: "begin-authentication" })).status).toBe(400);
  expect((await operatorApi(session, { operation: "totp-begin" })).status).toBe(400);
  const setup = await beginTotp(session, runOperatorCli(["enroll-totp", operator.email]));
  const { recoveryCodes } = await confirmAndVerify(session, setup);
  const otherSession = hostSession((await app.signIn(operator.email, app.newIp())).session);
  expect((await operatorApi(otherSession, { operation: "totp-recover", code: recoveryCodes[0] })).status).toBe(200);
  expect((await operatorApi(otherSession, { operation: "totp-begin" })).status).toBe(400);
  expect((await operatorApi(session, { operation: "totp-regenerate" })).status).toBe(200);
  expect(await readOperatorTotpSecurity(otherSession)).toMatchObject({ recoveryVerified: false });
  expect((await operatorApi(otherSession, { operation: "totp-recover", code: recoveryCodes[1] })).status).toBe(400);

  const replacement = await beginTotp(session);
  await confirmAndVerify(session, replacement);
  await expect(operationsOverview(otherSession)).rejects.toMatchObject({ code: "unauthenticated" });
  const { rows } = await app.admin.query<{ id: string; revoked: boolean }>(
    "SELECT id, revoked_at IS NOT NULL AS revoked FROM operator_totp_credential WHERE user_id = $1 ORDER BY created_at",
    [operator.id],
  );
  expect(rows.map(row => row.revoked)).toEqual([true, false]);
  expect((await app.admin.query("SELECT 1 FROM operator_credential WHERE id = $1", [history!.id])).rowCount).toBe(1);
  await expect(operationsOverview(session)).resolves.toBeDefined();
  await app.admin.query("UPDATE operator_totp_credential SET revoked_at = clock_timestamp() WHERE id = $1", [rows[1]!.id]);
  await expect(operationsOverview(session)).rejects.toMatchObject({ code: "operator_mfa" });
});

async function operatorSessions() {
  const operator = await provisionGrantedOperator();
  const setup = await beginTotp(operator.session, runOperatorCli(["enroll-totp", operator.email]));
  const { recoveryCodes, step } = await confirmAndVerify(operator.session, setup);
  const [passwordOnly, recoverySession] = await Promise.all([
    app.signIn(operator.email, app.newIp()), app.signIn(operator.email, app.newIp()),
  ]);
  expect((await operatorApi(recoverySession.session, { operation: "totp-recover", code: recoveryCodes[0] })).status).toBe(200);
  const totp = hostSession(operator.session);
  return { operator, totp, passwordOnly: hostSession(passwordOnly.session), recovery: hostSession(recoverySession.session),
    reverify: async () => {
      const nextStep = Math.max(step + 1, Math.floor(Date.now() / 30_000));
      expect((await operatorApi(totp, { operation: "totp-verify", code: fixtureTotpCode(setup.setupKey, nextStep) })).status).toBe(200);
    },
  };
}

test("supplier voice authorizes the exact proof with recent TOTP and leaves denied attempts untouched", async () => {
  const { operator, totp, passwordOnly, recovery, reverify } = await operatorSessions();
  const [applicant, other] = await Promise.all([
    app.provision(undefined, undefined, {}, { verifyPhone: false }),
    app.provision(undefined, undefined, {}, { verifyPhone: false }),
  ]);
  const [application, otherApplication, selfApplication] = await Promise.all([
    createApplication(applicant.session), createApplication(other.session), createApplication(totp),
  ]);
  const nomination = "GHUMIOO_SUPPLIER_VOICE_PILOT_APPLICATION_ID";
  const previous = process.env[nomination];
  vi.stubEnv(nomination, application);
  try {
    await expect(requestSupplierVoiceCode(other.session, application)).rejects.toMatchObject({ code: "missing" });
    const code = await requestSupplierVoiceCode(applicant.session, application);
    const call = await readSupplierVoiceCall(totp);
    expect(call).toMatchObject({ state: "pending", phone: applicant.phone });
    if (call?.state !== "pending") throw new Error("Expected pending fixture voice proof.");
    const proof = { challenge: call.id, code, called: "on" };
    const auditCount = () => app.admin.query(
      "SELECT action FROM audit_event WHERE resource_id = $1 ORDER BY id", [call.id],
    ).then(result => result.rows);
    const originalAudit = await auditCount();

    for (const session of [passwordOnly, recovery]) {
      await expect(readSupplierVoiceCall(session)).rejects.toMatchObject({ code: "operator_mfa" });
      await expect(confirmSupplierVoiceCall(session, proof)).rejects.toMatchObject({ code: "operator_mfa" });
    }
    await app.admin.query(`UPDATE operator_assurance SET verified_at = now() - interval '6 minutes', expires_at = now() + interval '23 minutes'
      WHERE user_id = $1 AND NOT recovery`, [operator.id]);
    await expect(confirmSupplierVoiceCall(totp, proof)).rejects.toMatchObject({ code: "operator_mfa", reason: "recent" });
    await reverify();

    const applicantId = await userIdFor(applicant.email);
    const otherId = await userIdFor(other.email);
    const organization = await approveFixtureSupplier(app.admin, otherId, "Voice conflict fixture", [
      { category: "transport", destinations: ["pokhara"] },
    ]);
    await app.admin.query("INSERT INTO organization_membership (organization_id, user_id, role) VALUES ($1, $2, 'member')",
      [organization, operator.id]);
    await expect(readSupplierVoiceCall(totp)).rejects.toMatchObject({ code: "forbidden" });
    await expect(confirmSupplierVoiceCall(totp, proof)).rejects.toMatchObject({ code: "forbidden" });
    await app.admin.query("DELETE FROM organization_membership WHERE organization_id = $1 AND user_id = $2", [organization, operator.id]);

    for (const wrongNomination of [otherApplication, selfApplication]) {
      vi.stubEnv(nomination, wrongNomination);
      expect(await readSupplierVoiceCall(totp)).toBeNull();
      await expect(confirmSupplierVoiceCall(totp, proof)).rejects.toMatchObject({ code: "missing" });
    }
    vi.stubEnv(nomination, application);
    await expect(confirmSupplierVoiceCall(totp, { ...proof, challenge: randomUUID() })).rejects.toMatchObject({ code: "missing" });
    expect((await app.admin.query(`SELECT c.status, c.attempts, p.phone_verified_at AS verified
      FROM phone_verification_challenge c JOIN user_contact p USING (user_id) WHERE c.id = $1 AND p.user_id = $2`,
    [call.id, applicantId])).rows).toEqual([{ status: "active", attempts: 0, verified: null }]);
    expect(await auditCount()).toEqual(originalAudit);
    await expect(confirmSupplierVoiceCall(totp, proof)).resolves.toBeNull();
    expect(await readSupplierVoiceCall(totp)).toEqual({ state: "verified" });
  } finally {
    vi.stubEnv(nomination, previous);
  }
}, 45_000);

test("listing review allows TOTP summaries, details and decisions with the existing freshness and tenant checks", async () => {
  const { operator, totp, passwordOnly, recovery } = await operatorSessions();
  const [owner, outsider] = await Promise.all([app.provision(), app.provision()]);
  const organization = await approveFixtureSupplier(app.admin, await fixtureUserId(app.admin, owner.email), "Listing factor fixture", [
    { category: "tours-experiences", destinations: ["pokhara"] },
  ]);
  const listing = randomUUID();
  const photo = "/images/supplier-tours/operator-factor-fixture.webp";
  const enabled = process.env.GHUMIOO_SUPPLIER_TOURS_ENABLED;
  vi.stubEnv("GHUMIOO_SUPPLIER_TOURS_ENABLED", "true");
  await mkdir("public/images/supplier-tours", { recursive: true });
  await copyFile("src/data/fixtures/listings/bhaktapur-pottery.webp", `public${photo}`);
  try {
    const draft = {
      title: "Synthetic factor policy tour", description: "A synthetic walk through the listing review workflow.",
      destination: "pokhara", priceNpr: "1500", dates: [new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10)],
      photos: [{ src: photo, alt: "Synthetic fixture photo" }], durationMinutes: "120", maxGuests: "5", activity: "scenic",
      meetingPoint: "Public trail entrance", itinerary: "Guided fixture walk", inclusions: "Local guide", exclusions: "Meals",
    };
    const otherOrg = await approveFixtureSupplier(app.admin, await userIdFor(outsider.email), "Separate listing tenant", [
      { category: "tours-experiences", destinations: ["pokhara"] },
    ]);
    await saveSupplierListingDraft(owner.session, organization, listing, 0, "tours-experiences", draft);
    await expect(submitSupplierListing(outsider.session, organization, listing, 1)).rejects.toMatchObject({ code: "missing" });
    await expect(submitSupplierListing(outsider.session, otherOrg, listing, 1)).rejects.toMatchObject({ code: "conflict" });
    await submitSupplierListing(owner.session, organization, listing, 1);
    const path = supplierCatalogueIdentity("tours-experiences", listing, draft.title);
    await app.restart();
    const visible = async () => (await fetch(app.baseURL + `/listings/${path.id}/${path.slug}`)).status;
    const reviewPath = "/operations/foundation/tour-listings";
    const requestReview = (session: Headers, path: string) =>
      fetch(app.baseURL + path, { headers: session, redirect: "manual" });
    const queue = await requestReview(totp, reviewPath);
    expect(queue.status).toBe(200);
    const queueHtml = await queue.text();
    expect(queueHtml).toContain(draft.title);
    expect(queueHtml).not.toContain(draft.itinerary);
    const detailPath = `${reviewPath}?listing=${listing}`;
    const blocked = await requestReview(passwordOnly, detailPath);
    expect(blocked.status).toBe(307);
    expect(new URL(blocked.headers.get("location")!, app.baseURL).searchParams.get("next")).toBe(detailPath);
    expect(await (await requestReview(totp, detailPath)).text()).toContain(draft.itinerary);
    const summary = await readListingReviewQueue(totp, undefined, "tours-experiences");
    expect(summary.selected).toBeUndefined();
    expect(summary.rows.find(row => row.id === listing)).toEqual({
      id: listing, title: draft.title, supplier: "Listing factor fixture", category: "tours-experiences", eligible: true, state: "submitted",
    });
    await expect(readListingReviewQueue(recovery, listing, undefined)).rejects.toMatchObject({ code: "operator_mfa" });
    await expect(readListingReviewQueue(recovery, undefined, undefined)).rejects.toMatchObject({ code: "operator_mfa" });
    await expect(readListingReviewQueue(totp, randomUUID(), undefined)).rejects.toMatchObject({ code: "missing" });
    expect((await readListingReviewQueue(totp, listing, undefined)).selected).toMatchObject({ version: 1, content: { itinerary: draft.itinerary } });
    for (const session of [passwordOnly, recovery]) {
      for (const decision of ["published", "returned", "withdrawn"]) {
        await expect(reviewSupplierListing(session, listing, 1, decision, "Needs corrected details"))
          .rejects.toMatchObject({ code: "operator_mfa", reason: "recent" });
      }
    }
    await expect(reviewSupplierListing(hostSession(owner.session), listing, 1, "published", "")).rejects.toMatchObject({ code: "forbidden" });
    await expect(reviewSupplierListing(totp, randomUUID(), 1, "published", "")).rejects.toMatchObject({ code: "missing" });
    await expect(reviewSupplierListing(totp, listing, 2, "published", "")).rejects.toMatchObject({ code: "conflict" });
    await app.admin.query("INSERT INTO organization_membership (organization_id, user_id, role, status) VALUES ($1, $2, 'member', 'revoked')",
      [organization, operator.id]);
    expect((await readListingReviewQueue(totp, undefined, undefined)).rows.some(row => row.id === listing)).toBe(false);
    await expect(reviewSupplierListing(totp, listing, 1, "published", "")).rejects.toMatchObject({ code: "forbidden" });
    await app.admin.query("DELETE FROM organization_membership WHERE organization_id = $1 AND user_id = $2", [organization, operator.id]);
    expect((await app.admin.query("SELECT state, feedback FROM supplier_tour_revision WHERE listing_id = $1", [listing])).rows)
      .toEqual([{ state: "submitted", feedback: "" }]);
    expect((await app.admin.query("SELECT action FROM audit_event WHERE resource_id = $1 ORDER BY id", [listing])).rows.map(row => row.action))
      .toEqual(["supplier_listing.draft_created", "supplier_listing.submitted"]);

    await reviewSupplierListing(totp, listing, 1, "returned", "Needs corrected details");
    await saveSupplierListingDraft(owner.session, organization, listing, 1, "tours-experiences", { ...draft, itinerary: "Updated guided walk" });
    await submitSupplierListing(owner.session, organization, listing, 2);
    await reviewSupplierListing(totp, listing, 2, "published", "");
    expect(await visible()).toBe(200);
    await reviewSupplierListing(totp, listing, 2, "withdrawn", "");
    expect(await visible()).toBe(404);
  } finally {
    vi.stubEnv("GHUMIOO_SUPPLIER_TOURS_ENABLED", enabled);
    await rm(`public${photo}`, { force: true });
  }
}, 60_000);

test("sensitive services and commercial oversight require TOTP alongside resource capabilities", async () => {
  const { operator, totp, passwordOnly, recovery } = await operatorSessions();
  const applicant = await app.provision();
  const application = await createApplication(applicant.session);
  await saveApplication(applicant.session, application, 1, validSupplierApplication());
  await changeApplicantApplication(applicant.session, application, "submit", 2);
  const organization = await approveFixtureSupplier(app.admin, await userIdFor(applicant.email), "Eligibility factor fixture", [
    { category: "transport", destinations: ["pokhara"] },
  ], { eligible: false });
  const flags = {
    GHUMIOO_SUPPLIER_DOCUMENT_FIXTURES: "true", GHUMIOO_WEBSITE_CONTENT_BUILD_ENABLED: "true",
    GHUMIOO_WEBSITE_CONTENT_FIXTURES: "true", GHUMIOO_NOTIFICATION_WORKER_LOCAL_SIMULATION: "true",
    GHUMIOO_NOTIFICATION_PROVIDER: "simulated", GHUMIOO_GEO_FIXTURES: "automatic",
    GHUMIOO_AUTO_QUOTATION_FIXTURES: "true", GHUMIOO_CHECKOUT_FIXTURES: "true",
  };
  const previous = Object.fromEntries(Object.keys(flags).map(flag => [flag, process.env[flag]]));
  for (const [flag, value] of Object.entries(flags)) vi.stubEnv(flag, value);
  try {
    const reviewQueue = await listReviewApplications(totp, { search: "", status: "submitted", offset: 0 });
    expect(reviewQueue.rows.find(row => row.id === application)).toEqual({
      id: application, status: "submitted", updatedAt: expect.any(Date), businessName: expect.any(String),
    });
    await expect(listReviewApplications(recovery, { search: "", status: "", offset: 0 }))
      .rejects.toMatchObject({ code: "operator_mfa" });

    const id = randomUUID();
    const deniedActions: Record<string, (session: Headers) => Promise<unknown>> = {
      "supplier application details": session => readReviewApplication(session, application),
      "supplier review start": session => reviewApplication(session, application, { action: "begin_review", version: 3, feedback: "" }),
      "supplier corrections": session => reviewApplication(session, application, { action: "request_corrections", version: 4, feedback: "Check fixture details." }),
      "supplier approval": session => reviewApplication(session, application, { action: "approve", version: 4, feedback: "Approved fixture." }),
      "supplier rejection": session => reviewApplication(session, application, { action: "reject", version: 4, feedback: "Rejected fixture." }),
      "supplier eligibility": session => reviewSupplier(session, organization, { verification: "verified", eligibility: "eligible" }),
      "supplier document manifests": session => readSupplierDocuments(session, application, true),
      "supplier document download": session => openSupplierDocument(session, application, id),
      "supplier document decisions": session => reviewSupplierDocument(session, application, id, { decision: "approved" }),
      "editorial drafts": session => saveEditorialDraft(session, "home", 0, homeDefaults),
      "editorial publication": session => releaseEditorialRevision(session, "home", { action: "published", expected: 1, version: 1 }),
      "editorial restoration": session => releaseEditorialRevision(session, "home", { action: "restored", expected: 2, version: 1 }),
      "notification inspection": session => readOperatorNotificationDashboard(session),
      "notification job detail": session => readOperatorNotificationJobDetail(session, id),
      "notification resolution": session => resolveAmbiguousNotification(session, { jobId: id, decision: "mark_failed_terminal", note: "Synthetic notification job" }),
      "opportunity issuance": session => createOpportunityGrant(session, { requestId: id, organizationId: organization, revision: 1, category: "transport" }),
      "opportunity revocation": session => revokeOpportunityGrant(session, id, id),
      "quotation oversight": session => readQuotationOversight(session, {}),
      "quotation decisions": session => changeQuotationOversight(session, { id, version: 1, sequence: 0, action: "hold", reason: null }),
      "payment-order oversight": session => readCheckoutOversight(session),
    };
    for (const session of [passwordOnly, recovery]) {
      for (const [label, execute] of Object.entries(deniedActions)) {
        await expect(execute(session), label).rejects.toMatchObject({ code: "operator_mfa" });
      }
    }
    await reviewApplication(totp, application, { action: "begin_review", version: 3, feedback: "" });
    await expect(readSupplierDocuments(totp, application, true)).resolves.toBeDefined();
    await reviewSupplier(totp, organization, { verification: "verified", eligibility: "eligible" });
    await app.admin.query(`INSERT INTO notification_operator (user_id, auth_generation, can_inspect, can_resolve_ambiguous)
      SELECT id, decision_auth_generation, true, false FROM "user" WHERE id = $1`, [operator.id]);
    await expect(readOperatorNotificationDashboard(totp)).resolves.toMatchObject({ capabilities: { canInspect: true } });
    await expect(readQuotationOversight(totp, {})).rejects.toMatchObject({ code: "missing" });

    const generation = await app.admin.query('SELECT decision_auth_generation AS generation FROM "user" WHERE id = $1', [operator.id]);
    await app.admin.query("INSERT INTO consumer_checkout_staff (user_id, auth_generation) VALUES ($1, $2)",
      [operator.id, generation.rows[0]!.generation]);
    await expect(readCheckoutOversight(totp)).resolves.toEqual([]);
    const keyring = process.env.OPERATOR_TOTP_KEYS;
    vi.stubEnv("OPERATOR_TOTP_KEYS", undefined);
    try {
      await expect(readCheckoutOversight(totp)).rejects.toMatchObject({ code: "operator_mfa" });
    } finally {
      vi.stubEnv("OPERATOR_TOTP_KEYS", keyring);
    }
  } finally {
    for (const [flag, value] of Object.entries(previous)) vi.stubEnv(flag, value);
  }
}, 55_000);
