import { execFileSync } from "node:child_process";
import { generateKeyPairSync, randomUUID } from "node:crypto";
import { copyFile, mkdir, rm } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { POST as authRoutePost } from "@/app/api/auth/[...all]/route";
import { readProfile } from "@/server/accounts/profile";
import { readOperatorSecurity } from "@/server/auth/operator-commands";
import { database } from "@/server/database/connection";
import { readGeographicOperations, revokeFixtureLocation } from "@/server/geographic-matching/workspaces";
import { operationsOverview } from "@/server/operations/overview";
import { createSupplierOrganization, platformDirectory, readPlatformSupplier, reviewSupplier, setAccountStatus, setOrganizationStatus } from "@/server/organizations/administration";
import { changeQuotationOversight, readInternalQuotation, readQuotationOversight } from "@/server/quotations/oversight";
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
import { fixtureAddress, fixturePassword, startFoundation } from "../support/foundation";
import { fixtureTotpCode } from "../support/operator-totp";
import { approveFixtureSupplier, fixtureUserId } from "../support/opportunities";
import { buildAuthenticationResponse, buildRegistrationResponse, createSoftwareAuthenticator, type SoftwareAuthenticatorKey } from "../support/webauthn-authenticator";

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

async function enrollAuthenticator(
  session: Headers,
  options?: { code?: string; key?: SoftwareAuthenticatorKey },
) {
  const key = options?.key ?? createSoftwareAuthenticator();
  const beginRes = await operatorApi(session, {
    operation: "begin-registration",
    ...(options?.code ? { code: options.code } : {}),
  });
  expect(beginRes.status).toBe(200);
  const beginBody = await beginRes.json() as { ceremonyId: string; options: { challenge: string } };
  const url = new URL(app.baseURL);
  const credential = buildRegistrationResponse(key, {
    challenge: beginBody.options.challenge,
    origin: url.origin,
    rpId: url.hostname,
  });
  const finishRes = await operatorApi(session, {
    operation: "finish-registration",
    ceremonyId: beginBody.ceremonyId,
    credential,
  });
  expect(finishRes.status).toBe(200);
  expect(await finishRes.json()).toEqual({ ok: true });
  return key;
}

async function authenticateSession(session: Headers, key: SoftwareAuthenticatorKey, counter?: number) {
  const beginRes = await operatorApi(session, { operation: "begin-authentication" });
  expect(beginRes.status).toBe(200);
  const beginBody = await beginRes.json() as { ceremonyId: string; options: { challenge: string } };
  const url = new URL(app.baseURL);
  const credential = buildAuthenticationResponse(key, {
    challenge: beginBody.options.challenge,
    origin: url.origin,
    rpId: url.hostname,
    counter,
  });
  const finishRes = await operatorApi(session, {
    operation: "finish-authentication",
    ceremonyId: beginBody.ceremonyId,
    credential,
  });
  expect(finishRes.status).toBe(200);
  expect(await finishRes.json()).toEqual({ ok: true });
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

describe("Phase 6.3A WebAuthn authentication, enrollment, authorization, recovery and concurrency", () => {
  test("blocks password-only operator sessions, enforces exact-session assurance, and does not extend expiry on reads", async () => {
    const op = await provisionGrantedOperator();
    const owner = await app.provision();
    const secondSession = (await app.signIn(op.email, app.newIp())).session;

    // Missing or manipulated Host header is denied in webauthn mode even in-process
    await expect(operationsOverview(op.session)).rejects.toMatchObject({ code: "forbidden" });
    await expect(operationsOverview(hostSession(op.session, "evil.localhost:3127"))).rejects.toMatchObject({ code: "forbidden" });
    expect((await operatorApi(op.session, { operation: "begin-authentication" }, { host: "127.0.0.1:3127" })).status).toBe(404);
    expect((await operatorApi(op.session, { operation: "begin-authentication" }, { origin: "http://127.0.0.1:3127" })).status).toBe(403);

    // Valid Host + password session + platform_administrator grant WITHOUT WebAuthn is rejected with operator_mfa
    const opHeaders = hostSession(op.session);
    const secondHeaders = hostSession(secondSession);
    expect(await readProfile(opHeaders)).toMatchObject({
      platformAdmin: false,
      operatorMfaRequired: true,
      operatorWebAuthn: true,
    });
    await expect(operationsOverview(opHeaders)).rejects.toMatchObject({ code: "operator_mfa" });
    await expect(platformDirectory(opHeaders)).rejects.toMatchObject({ code: "operator_mfa" });
    await expect(
      createSupplierOrganization(opHeaders, { displayName: "Blocked Co", businessName: "Blocked Co Pvt Ltd", ownerEmail: owner.email }),
    ).rejects.toMatchObject({ code: "operator_mfa" });

    // Bootstrap and enroll first authenticator, verify registration alone does NOT grant assurance until authentication ceremony succeeds
    const code = runOperatorCli(["enroll", op.email]);
    const key = await enrollAuthenticator(op.session, { code });
    await expect(operationsOverview(opHeaders)).rejects.toMatchObject({ code: "operator_mfa" });

    // Complete genuine WebAuthn authentication on session 1
    await authenticateSession(op.session, key);
    const securityBefore = await readOperatorSecurity(opHeaders);
    expect(securityBefore.verified).toBe(true);
    expect(securityBefore.recent).toBe(true);
    expect(securityBefore.credentials).toHaveLength(1);
    expect(securityBefore.assuranceExpiresAt).toBeInstanceOf(Date);

    // Session 1 has platform access; Session 2 of the SAME operator remains unverified!
    expect((await readProfile(opHeaders)).platformAdmin).toBe(true);
    expect(await operationsOverview(opHeaders)).toHaveProperty("suppliers");
    await expect(operationsOverview(secondHeaders)).rejects.toMatchObject({ code: "operator_mfa" });

    // Ordinary reads must not extend assurance expiry
    await platformDirectory(opHeaders);
    const securityAfter = await readOperatorSecurity(opHeaders);
    expect(securityAfter.assuranceExpiresAt?.getTime()).toBe(securityBefore.assuranceExpiresAt?.getTime());
  });

  test("rejects wrong credential, wrong origin, iframe origin, wrong RP ID, bad signature, missing UV, expired/replayed challenges, counter regression, and cross-account credentials", async () => {
    const opA = await provisionGrantedOperator("Operator A");
    const opB = await provisionGrantedOperator("Operator B");
    const keyA = await enrollAuthenticator(opA.session, { code: runOperatorCli(["enroll", opA.email]) });
    const keyB = await enrollAuthenticator(opB.session, { code: runOperatorCli(["enroll", opB.email]) });
    const url = new URL(app.baseURL);

    const startAuth = async (session = opA.session) => {
      const res = await operatorApi(session, { operation: "begin-authentication" });
      expect(res.status).toBe(200);
      return await res.json() as { ceremonyId: string; options: { challenge: string } };
    };

    // 1. Wrong origin & cross-origin iframe
    let ceremony = await startAuth();
    let badRes = await operatorApi(opA.session, {
      operation: "finish-authentication",
      ceremonyId: ceremony.ceremonyId,
      credential: buildAuthenticationResponse(keyA, {
        challenge: ceremony.options.challenge,
        origin: "https://evil.example",
        rpId: url.hostname,
      }),
    });
    expect(badRes.status).toBe(400);
    expect(await badRes.json()).toEqual({ code: "VERIFICATION_FAILED" });
    // Single-use ceremony was consumed even on failed verification; replay must return 409 CHALLENGE_UNAVAILABLE
    const replayFailed = await operatorApi(opA.session, {
      operation: "finish-authentication",
      ceremonyId: ceremony.ceremonyId,
      credential: buildAuthenticationResponse(keyA, {
        challenge: ceremony.options.challenge,
        origin: url.origin,
        rpId: url.hostname,
      }),
    });
    expect(replayFailed.status).toBe(409);
    expect(await replayFailed.json()).toEqual({ code: "CHALLENGE_UNAVAILABLE" });

    // Cross-origin iframe
    ceremony = await startAuth();
    badRes = await operatorApi(opA.session, {
      operation: "finish-authentication",
      ceremonyId: ceremony.ceremonyId,
      credential: buildAuthenticationResponse(keyA, {
        challenge: ceremony.options.challenge,
        origin: url.origin,
        rpId: url.hostname,
        crossOrigin: true,
        topOrigin: "https://attacker.example",
      }),
    });
    expect(badRes.status).toBe(400);
    expect(await badRes.json()).toEqual({ code: "VERIFICATION_FAILED" });

    // 2. Wrong RP ID
    ceremony = await startAuth();
    badRes = await operatorApi(opA.session, {
      operation: "finish-authentication",
      ceremonyId: ceremony.ceremonyId,
      credential: buildAuthenticationResponse(keyA, {
        challenge: ceremony.options.challenge,
        origin: url.origin,
        rpId: "evil.localhost",
      }),
    });
    expect(badRes.status).toBe(400);
    expect(await badRes.json()).toEqual({ code: "VERIFICATION_FAILED" });

    // 3. Invalid cryptographic signature & wrong signing key
    ceremony = await startAuth();
    const rogueKey = generateKeyPairSync("ec", { namedCurve: "prime256v1" }).privateKey;
    badRes = await operatorApi(opA.session, {
      operation: "finish-authentication",
      ceremonyId: ceremony.ceremonyId,
      credential: buildAuthenticationResponse(keyA, {
        challenge: ceremony.options.challenge,
        origin: url.origin,
        rpId: url.hostname,
        signingKeyOverride: rogueKey,
      }),
    });
    expect(badRes.status).toBe(400);
    expect(await badRes.json()).toEqual({ code: "VERIFICATION_FAILED" });

    // 4. Missing required User Verification (UV = false)
    ceremony = await startAuth();
    badRes = await operatorApi(opA.session, {
      operation: "finish-authentication",
      ceremonyId: ceremony.ceremonyId,
      credential: buildAuthenticationResponse(keyA, {
        challenge: ceremony.options.challenge,
        origin: url.origin,
        rpId: url.hostname,
        uv: false,
      }),
    });
    expect(badRes.status).toBe(400);
    expect(await badRes.json()).toEqual({ code: "VERIFICATION_FAILED" });

    // 5. Credential belonging to another operator account (opB's credential presented by opA) & wrong userHandle
    ceremony = await startAuth();
    badRes = await operatorApi(opA.session, {
      operation: "finish-authentication",
      ceremonyId: ceremony.ceremonyId,
      credential: buildAuthenticationResponse(keyB, {
        challenge: ceremony.options.challenge,
        origin: url.origin,
        rpId: url.hostname,
      }),
    });
    expect(badRes.status).toBe(400);
    expect(await badRes.json()).toEqual({ code: "VERIFICATION_FAILED" });

    // Fresh operator account to avoid per-minute account throttle while verifying remaining cases + rate limit
    const opC = await provisionGrantedOperator("Operator C");
    const keyC = await enrollAuthenticator(opC.session, { code: runOperatorCli(["enroll", opC.email]) });

    // 6. Expired challenge
    ceremony = await startAuth(opC.session);
    await app.admin.query(
      "UPDATE operator_ceremony SET created_at = statement_timestamp() - interval '3 minutes', expires_at = statement_timestamp() - interval '1 minute' WHERE id = $1",
      [ceremony.ceremonyId],
    );
    const expiredRes = await operatorApi(opC.session, {
      operation: "finish-authentication",
      ceremonyId: ceremony.ceremonyId,
      credential: buildAuthenticationResponse(keyC, {
        challenge: ceremony.options.challenge,
        origin: url.origin,
        rpId: url.hostname,
      }),
    });
    expect(expiredRes.status).toBe(409);
    expect(await expiredRes.json()).toEqual({ code: "CHALLENGE_UNAVAILABLE" });

    // 7. Single-device counter regression rejected, whereas multi-device synchronized passkey accepts non-monotonic counters
    await authenticateSession(opC.session, keyC, 10);
    ceremony = await startAuth(opC.session);
    const regressed = await operatorApi(opC.session, {
      operation: "finish-authentication",
      ceremonyId: ceremony.ceremonyId,
      credential: buildAuthenticationResponse(keyC, {
        challenge: ceremony.options.challenge,
        origin: url.origin,
        rpId: url.hostname,
        counter: 10,
      }),
    });
    expect(regressed.status).toBe(400);
    expect(await regressed.json()).toEqual({ code: "VERIFICATION_FAILED" });

    // Enroll a synchronized multi-device passkey on opC (session already has recent assurance)
    const syncedPasskey = createSoftwareAuthenticator({ deviceType: "multiDevice", backedUp: true, initialCounter: 5 });
    await enrollAuthenticator(opC.session, { key: syncedPasskey });
    await authenticateSession(opC.session, syncedPasskey, 8);
    // Second synced device reports counter = 0 or counter = 6; must succeed and preserve high-water mark 8
    await authenticateSession(opC.session, syncedPasskey, 6);
    const { rows: [storedSynced] } = await app.admin.query<{ signature_counter: string }>(
      "SELECT signature_counter FROM operator_credential WHERE credential_id = $1",
      [syncedPasskey.credentialIdBase64Url],
    );
    expect(Number(storedSynced?.signature_counter)).toBe(8);
  });

  test("protects authenticator enrollment, bootstrap expiry/replay, recent step-up, 5-key cap, final-credential guard, and throttling", async () => {
    const customer = await app.provision();
    const op = await provisionGrantedOperator();
    const otherOp = await provisionGrantedOperator();

    // Non-operator rejected with 403 FORBIDDEN
    const custRes = await operatorApi(customer.session, { operation: "begin-registration" });
    expect(custRes.status).toBe(403);

    // Operator password session alone cannot enroll without bootstrap code
    const noCode = await operatorApi(op.session, { operation: "begin-registration" });
    expect(noCode.status).toBe(400);
    expect(await noCode.json()).toEqual({ code: "ENROLLMENT_UNAVAILABLE" });

    // Bootstrap code issued for op cannot be used by otherOp
    const code = runOperatorCli(["enroll", op.email]);
    const crossAccount = await operatorApi(otherOp.session, { operation: "begin-registration", code });
    expect(crossAccount.status).toBe(400);
    expect(await crossAccount.json()).toEqual({ code: "ENROLLMENT_UNAVAILABLE" });

    // Expired bootstrap code is rejected
    await app.admin.query(
      "UPDATE operator_enrollment_authorization SET created_at = statement_timestamp() - interval '16 minutes', expires_at = statement_timestamp() - interval '1 minute' WHERE user_id = $1",
      [op.id],
    );
    const expiredBootstrap = await operatorApi(op.session, { operation: "begin-registration", code });
    expect(expiredBootstrap.status).toBe(400);
    expect(await expiredBootstrap.json()).toEqual({ code: "ENROLLMENT_UNAVAILABLE" });

    // Fresh bootstrap code succeeds once and cannot be replayed
    const freshCode = runOperatorCli(["enroll", op.email]);
    const key1 = await enrollAuthenticator(op.session, { code: freshCode });
    const replayedBootstrap = await operatorApi(op.session, { operation: "begin-registration", code: freshCode });
    expect(replayedBootstrap.status).toBe(400);
    expect(await replayedBootstrap.json()).toEqual({ code: "RECENT_VERIFICATION_REQUIRED" });

    // Authenticate, then verify removing the sole active credential is blocked with LAST_CREDENTIAL
    await authenticateSession(op.session, key1);
    const [soleCred] = (await readOperatorSecurity(hostSession(op.session))).credentials;
    const blockedRemove = await operatorApi(op.session, { operation: "revoke-credential", id: soleCred!.id });
    expect(blockedRemove.status).toBe(400);
    expect(await blockedRemove.json()).toEqual({ code: "LAST_CREDENTIAL" });

    // Age session assurance beyond 5-minute recent window (still within 30-minute session assurance!)
    await app.admin.query(
      "UPDATE operator_assurance SET verified_at = statement_timestamp() - interval '6 minutes', expires_at = statement_timestamp() + interval '24 minutes' WHERE user_id = $1",
      [op.id],
    );
    // Read access still works, but adding a 2nd authenticator or revoking requires RECENT_VERIFICATION_REQUIRED
    expect(await operationsOverview(hostSession(op.session))).toHaveProperty("suppliers");
    const staleEnroll = await operatorApi(op.session, { operation: "begin-registration" });
    expect(staleEnroll.status).toBe(400);
    expect(await staleEnroll.json()).toEqual({ code: "RECENT_VERIFICATION_REQUIRED" });

    // Re-authenticate on a fresh operator to test 2..5 credentials, 6th cap, and idempotent revocation
    const multiOp = await provisionGrantedOperator();
    const mKey1 = await enrollAuthenticator(multiOp.session, { code: runOperatorCli(["enroll", multiOp.email]) });
    await authenticateSession(multiOp.session, mKey1);
    const extraKeys: SoftwareAuthenticatorKey[] = [];
    for (let i = 0; i < 4; i++) {
      extraKeys.push(await enrollAuthenticator(multiOp.session));
    }
    expect((await readOperatorSecurity(hostSession(multiOp.session))).credentials).toHaveLength(5);
    const overCap = await operatorApi(multiOp.session, { operation: "begin-registration" });
    expect(overCap.status).toBe(400);
    expect(await overCap.json()).toEqual({ code: "CREDENTIAL_LIMIT" });

    // Revoke one credential: clears assurance across sessions; after re-verifying with mKey1, retrying same revocation is idempotent
    const fifthCred = (await readOperatorSecurity(hostSession(multiOp.session))).credentials[4]!;
    const revokedRes = await operatorApi(multiOp.session, { operation: "revoke-credential", id: fifthCred.id });
    expect(revokedRes.status).toBe(200);
    await expect(operationsOverview(hostSession(multiOp.session))).rejects.toMatchObject({ code: "operator_mfa" });
    await authenticateSession(multiOp.session, mKey1);
    const repeatRevoke = await operatorApi(multiOp.session, { operation: "revoke-credential", id: fifthCred.id });
    expect(repeatRevoke.status).toBe(200);
    expect(await repeatRevoke.json()).toEqual({ ok: true });

    // Verify per-operation rate limit (8 per 60s) engages without disabling limits
    const throttleOp = await provisionGrantedOperator();
    for (let attempt = 0; attempt < 8; attempt++) {
      expect((await operatorApi(throttleOp.session, { operation: "begin-authentication" })).status).toBe(400);
    }
    const ninth = await operatorApi(throttleOp.session, { operation: "begin-authentication" });
    expect(ninth.status).toBe(429);
    expect(await ninth.json()).toEqual({ code: "RATE_LIMITED" });
  });

  test("enforces least privilege, recent step-up on high-risk admin mutations, and conflict-of-interest boundaries", async () => {
    const [op, supplierOwner, rivalOwner, applicant, customer, staffOnly] = await Promise.all([
      provisionGrantedOperator(),
      app.provision(),
      app.provision(),
      app.provision(),
      app.provision(),
      app.provision(),
    ]);

    const key = await enrollAuthenticator(op.session, { code: runOperatorCli(["enroll", op.email]) });
    await authenticateSession(op.session, key);
    const opH = hostSession(op.session);

    // Supplier owner has supplier authority, NOT platform authority
    const orgId = await createSupplierOrganization(opH, {
      displayName: "Pokhara Transit",
      businessName: "Pokhara Transit Pvt Ltd",
      ownerEmail: supplierOwner.email,
    });
    await expect(operationsOverview(hostSession(supplierOwner.session))).rejects.toMatchObject({ code: "forbidden" });
    await expect(platformDirectory(hostSession(supplierOwner.session))).rejects.toMatchObject({ code: "forbidden" });

    // WebAuthn assurance does NOT automatically grant specialized geographic or quotation oversight permissions
    await expect(readGeographicOperations(opH)).rejects.toMatchObject({ code: "missing" });
    vi.stubEnv("GHUMIOO_GEO_FIXTURES", "automatic");
    vi.stubEnv("GHUMIOO_AUTO_QUOTATION_FIXTURES", "true");
    try {
      await expect(readGeographicOperations(opH)).rejects.toMatchObject({ code: "missing" });
      await expect(readQuotationOversight(opH, {})).rejects.toMatchObject({ code: "missing" });

      // Conversely, quotation_fixture_staff WITHOUT WebAuthn assurance in webauthn mode is blocked with operator_mfa / forbidden
      const staffId = await userIdFor(staffOnly.email);
      await app.admin.query(
        `INSERT INTO quotation_fixture_staff (user_id, auth_generation, can_read, can_decide, can_suspend)
         SELECT id, decision_auth_generation, true, true, true FROM "user" WHERE id = $1`,
        [staffId],
      );
      await expect(readQuotationOversight(hostSession(staffOnly.session), {})).rejects.toMatchObject({ code: "forbidden" });
    } finally {
      vi.stubEnv("GHUMIOO_GEO_FIXTURES", "false");
      vi.stubEnv("GHUMIOO_AUTO_QUOTATION_FIXTURES", "false");
    }

    // Self-dealing: operator cannot create a supplier organization for their own account
    await expect(
      createSupplierOrganization(opH, { displayName: "Self Org", businessName: "Self Org Ltd", ownerEmail: op.email }),
    ).rejects.toMatchObject({ code: "forbidden" });

    // Recent step-up requirement: aging verified_at past 5 minutes blocks high-risk mutations while allowing reads
    const appId = await createApplication(applicant.session);
    await saveApplication(applicant.session, appId, 1, validSupplierApplication());
    await changeApplicantApplication(applicant.session, appId, "submit", 2);
    await reviewApplication(opH, appId, { action: "begin_review", version: 3, feedback: "" });

    await app.admin.query(
      "UPDATE operator_assurance SET verified_at = statement_timestamp() - interval '6 minutes', expires_at = statement_timestamp() + interval '24 minutes' WHERE user_id = $1",
      [op.id],
    );
    expect((await listReviewApplications(opH, { search: "", status: "under_review", offset: 0 })).rows.map((r) => r.id)).toContain(appId);
    await expect(reviewApplication(opH, appId, { action: "approve", version: 4, feedback: "Approved after review" })).rejects.toMatchObject({ code: "operator_mfa" });
    await expect(reviewSupplier(opH, orgId, { verification: "verified", eligibility: "eligible" })).rejects.toMatchObject({ code: "operator_mfa" });
    await expect(setOrganizationStatus(opH, { id: orgId, status: "suspended" })).rejects.toMatchObject({ code: "operator_mfa" });
    await expect(setAccountStatus(opH, { email: customer.email, status: "suspended" })).rejects.toMatchObject({ code: "operator_mfa" });
    await app.admin.query(
      'INSERT INTO geographic_fixture_operator (user_id, auth_generation) SELECT id, decision_auth_generation FROM "user" WHERE id = $1 ON CONFLICT (user_id) DO NOTHING',
      [op.id],
    );
    vi.stubEnv("GHUMIOO_GEO_FIXTURES", "automatic");
    try {
      await expect(revokeFixtureLocation(opH, randomUUID())).rejects.toMatchObject({ code: "operator_mfa" });
    } finally {
      vi.stubEnv("GHUMIOO_GEO_FIXTURES", "false");
    }

    // Re-verifying WebAuthn restores recent assurance and permits approval
    await authenticateSession(op.session, key);
    await reviewApplication(opH, appId, { action: "approve", version: 4, feedback: "Approved after fresh WebAuthn" });

    const rivalOrgId = await createSupplierOrganization(opH, {
      displayName: "Chitwan Rival Coaches",
      businessName: "Chitwan Rival Coaches Pvt Ltd",
      ownerEmail: rivalOwner.email,
    });

    // Conflict-of-interest: affiliating the operator with a supplier organization blocks access to supplier directory, competing supplier profiles, competing applications, and supplier status/eligibility
    await app.admin.query(
      "INSERT INTO organization_membership (organization_id, user_id, role, status) VALUES ($1, $2, 'admin', 'active')",
      [orgId, op.id],
    );
    await expect(platformDirectory(opH)).rejects.toMatchObject({ code: "forbidden" });
    await expect(readPlatformSupplier(opH, orgId)).rejects.toMatchObject({ code: "forbidden" });
    await expect(readPlatformSupplier(opH, rivalOrgId)).rejects.toMatchObject({ code: "forbidden" });
    await expect(listReviewApplications(opH, { search: "", status: "", offset: 0 })).rejects.toMatchObject({ code: "forbidden" });
    await expect(readReviewApplication(opH, appId)).rejects.toMatchObject({ code: "forbidden" });
    await expect(reviewSupplier(opH, orgId, { verification: "verified", eligibility: "eligible" })).rejects.toMatchObject({ code: "forbidden" });
    await expect(reviewSupplier(opH, rivalOrgId, { verification: "verified", eligibility: "eligible" })).rejects.toMatchObject({ code: "forbidden" });
    await expect(setOrganizationStatus(opH, { id: orgId, status: "suspended" })).rejects.toMatchObject({ code: "forbidden" });
    await expect(setOrganizationStatus(opH, { id: rivalOrgId, status: "suspended" })).rejects.toMatchObject({ code: "forbidden" });
    void readInternalQuotation;
  });

  test("isolates password reset and email change from MFA, invalidates revoked sessions/grants/status, and completes offline recovery", async () => {
    const op = await provisionGrantedOperator();
    const key = await enrollAuthenticator(op.session, { code: runOperatorCli(["enroll", op.email]) });
    await authenticateSession(op.session, key);
    const opH = hostSession(op.session);
    expect((await readProfile(opH)).platformAdmin).toBe(true);

    // Email change is blocked for platform administrators
    const emailChangeRes = await app.authPost(
      "request-email-change",
      { email: fixtureAddress(), password: fixturePassword },
      op.ip,
      op.session,
    );
    expect(emailChangeRes.status).toBe(403);

    // Password reset revokes sessions, assurances, and any pending bootstrap authorization, and new password session still lacks MFA
    expect((await app.authPost("request-password-reset", { email: op.email }, op.ip)).status).toBe(200);
    const resetLink = new URL(await app.mailLink(op.email, "/reset-password"));
    const newPassword = "Updated operator password 456!";
    expect(
      (await app.authPost("reset-password", { token: resetLink.hash.slice(1), newPassword }, op.ip)).status,
    ).toBe(200);
    await expect(operationsOverview(opH)).rejects.toMatchObject({ code: "unauthenticated" });

    const afterReset = await app.signIn(op.email, app.newIp(), newPassword);
    const afterResetH = hostSession(afterReset.session);
    await expect(operationsOverview(afterResetH)).rejects.toMatchObject({ code: "operator_mfa" });
    await authenticateSession(afterReset.session, key);
    expect(await operationsOverview(afterResetH)).toHaveProperty("suppliers");

    // Suspended operator loses access immediately and decision_auth_generation change purges assurance
    await app.admin.query(`UPDATE "user" SET status = 'suspended' WHERE id = $1`, [op.id]);
    await expect(operationsOverview(afterResetH)).rejects.toMatchObject({ code: "unauthenticated" });
    await app.admin.query(`UPDATE "user" SET status = 'active' WHERE id = $1`, [op.id]);
    // Even with session still unexpired, incremented decision_auth_generation invalidated prior assurance
    await expect(operationsOverview(afterResetH)).rejects.toMatchObject({ code: "operator_mfa" });
    await authenticateSession(afterReset.session, key);
    expect(await operationsOverview(afterResetH)).toHaveProperty("suppliers");

    // Controlled offline recovery revokes existing credentials (preserving history), kills sessions/assurances, audits, and requires fresh WebAuthn enrollment + authentication
    const recoveryCode = runOperatorCli(["recover", op.email, `--confirm-recover=${op.email}`]);
    await expect(operationsOverview(afterResetH)).rejects.toMatchObject({ code: "unauthenticated" });

    const recoveredLogin = await app.signIn(op.email, app.newIp(), newPassword);
    const recoveredH = hostSession(recoveredLogin.session);
    await expect(operationsOverview(recoveredH)).rejects.toMatchObject({ code: "operator_mfa" });

    // Old authenticator key can no longer authenticate
    const oldAuthAttempt = await operatorApi(recoveredLogin.session, { operation: "begin-authentication" });
    expect(oldAuthAttempt.status).toBe(400);
    expect(await oldAuthAttempt.json()).toEqual({ code: "ENROLLMENT_UNAVAILABLE" });

    // Enroll replacement authenticator with single-use recovery code, then authenticate
    const replacementKey = await enrollAuthenticator(recoveredLogin.session, { code: recoveryCode });
    await expect(operationsOverview(recoveredH)).rejects.toMatchObject({ code: "operator_mfa" });
    await authenticateSession(recoveredLogin.session, replacementKey);
    expect(await operationsOverview(recoveredH)).toHaveProperty("suppliers");

    // Historical revoked credential row and offline recovery audit remain preserved
    const { rows: allCreds } = await app.admin.query<{ revoked_at: Date | null }>(
      "SELECT revoked_at FROM operator_credential WHERE user_id = $1 ORDER BY created_at",
      [op.id],
    );
    expect(allCreds).toHaveLength(2);
    expect(allCreds[0]?.revoked_at).toBeInstanceOf(Date);
    expect(allCreds[1]?.revoked_at).toBeNull();
  });

  test("serializes overlapping PostgreSQL races across challenges, bootstrap enrollment, credential revocation, grant revocation, and dual removal", async () => {
    const url = new URL(app.baseURL);
    const [op1, op2, op3, op4, owner4, op5] = await Promise.all([
      provisionGrantedOperator(),
      provisionGrantedOperator(),
      provisionGrantedOperator(),
      provisionGrantedOperator(),
      app.provision(),
      provisionGrantedOperator(),
    ]);
    const [{ session: op2SessionB }, { session: op3SessionB }, { session: op5SessionB }] = await Promise.all([
      app.signIn(op2.email, app.newIp()),
      app.signIn(op3.email, app.newIp()),
      app.signIn(op5.email, app.newIp()),
    ]);

    // Race 1: Concurrent challenge consumption on the same authentication ceremony
    const key1 = await enrollAuthenticator(op1.session, { code: runOperatorCli(["enroll", op1.email]) });
    const begin1 = await (await operatorApi(op1.session, { operation: "begin-authentication" })).json() as {
      ceremonyId: string;
      options: { challenge: string };
    };
    const assertion1 = buildAuthenticationResponse(key1, {
      challenge: begin1.options.challenge,
      origin: url.origin,
      rpId: url.hostname,
      counter: 20,
    });
    const [r1a, r1b] = await Promise.all([
      operatorApi(op1.session, { operation: "finish-authentication", ceremonyId: begin1.ceremonyId, credential: assertion1 }),
      operatorApi(op1.session, { operation: "finish-authentication", ceremonyId: begin1.ceremonyId, credential: assertion1 }),
    ]);
    expect([r1a.status, r1b.status].sort()).toEqual([200, 409]);

    // Race 2: Concurrent bootstrap enrollment authorization consumption from two sessions of the same operator
    const bootCode = runOperatorCli(["enroll", op2.email]);
    const [regA, regB] = await Promise.all([
      (await operatorApi(op2.session, { operation: "begin-registration", code: bootCode })).json() as Promise<{
        ceremonyId: string;
        options: { challenge: string };
      }>,
      (await operatorApi(op2SessionB, { operation: "begin-registration", code: bootCode })).json() as Promise<{
        ceremonyId: string;
        options: { challenge: string };
      }>,
    ]);
    const candKeyA = createSoftwareAuthenticator();
    const candKeyB = createSoftwareAuthenticator();
    const [finA, finB] = await Promise.all([
      operatorApi(op2.session, {
        operation: "finish-registration",
        ceremonyId: regA.ceremonyId,
        credential: buildRegistrationResponse(candKeyA, { challenge: regA.options.challenge, origin: url.origin, rpId: url.hostname }),
      }),
      operatorApi(op2SessionB, {
        operation: "finish-registration",
        ceremonyId: regB.ceremonyId,
        credential: buildRegistrationResponse(candKeyB, { challenge: regB.options.challenge, origin: url.origin, rpId: url.hostname }),
      }),
    ]);
    expect([finA.status, finB.status].sort()).toEqual([200, 400]);
    expect((await app.admin.query("SELECT 1 FROM operator_credential WHERE user_id = $1", [op2.id])).rowCount).toBe(1);
    expect((await app.admin.query("SELECT 1 FROM operator_enrollment_authorization WHERE user_id = $1", [op2.id])).rowCount).toBe(0);

    // Race 3: Credential revocation vs authentication using overlapping PostgreSQL row lock
    const primaryKey = await enrollAuthenticator(op3.session, { code: runOperatorCli(["enroll", op3.email]) });
    await authenticateSession(op3.session, primaryKey);
    const secondKey = await enrollAuthenticator(op3.session);
    const secondCredRow = (await readOperatorSecurity(hostSession(op3.session))).credentials[1]!;
    const authOnB = await (await operatorApi(op3SessionB, { operation: "begin-authentication" })).json() as {
      ceremonyId: string;
      options: { challenge: string };
    };
    const assertionOnB = buildAuthenticationResponse(secondKey, {
      challenge: authOnB.options.challenge,
      origin: url.origin,
      rpId: url.hostname,
      counter: 30,
    });

    const lockClient = await app.admin.connect();
    try {
      await lockClient.query("BEGIN");
      await lockClient.query('SELECT id FROM "user" WHERE id = $1 FOR UPDATE', [op3.id]);
      const revokePromise = operatorApi(op3.session, { operation: "revoke-credential", id: secondCredRow.id });
      const authPromise = operatorApi(op3SessionB, {
        operation: "finish-authentication",
        ceremonyId: authOnB.ceremonyId,
        credential: assertionOnB,
      });
      await lockClient.query("ROLLBACK");
      const [revOut, authOut] = await Promise.all([revokePromise, authPromise]);
      expect(revOut.status).toBe(200);
      // If revoke ran first, it deleted pending ceremonies (409 CHALLENGE_UNAVAILABLE) or rejected revoked credential (400);
      // if auth ran first (200), revoke immediately deleted all operator_assurance rows for the account.
      expect([200, 400, 409]).toContain(authOut.status);
    } finally {
      lockClient.release();
    }
    expect((await app.admin.query("SELECT 1 FROM operator_assurance WHERE user_id = $1", [op3.id])).rowCount).toBe(0);
    await expect(operationsOverview(hostSession(op3SessionB))).rejects.toMatchObject({ code: "operator_mfa" });

    // Race 4: Platform permission revocation holding open PostgreSQL row lock vs sensitive action
    const key4 = await enrollAuthenticator(op4.session, { code: runOperatorCli(["enroll", op4.email]) });
    await authenticateSession(op4.session, key4);
    const op4H = hostSession(op4.session);

    const racedBusiness = `Raced Supplier ${randomUUID()}`;
    const revokeGrantClient = await app.admin.connect();
    try {
      await revokeGrantClient.query("BEGIN");
      await revokeGrantClient.query("DELETE FROM platform_administrator WHERE user_id = $1", [op4.id]);
      const actionPromise = createSupplierOrganization(op4H, {
        displayName: racedBusiness,
        businessName: racedBusiness,
        ownerEmail: owner4.email,
      });
      // Confirm actionPromise is genuinely blocked in PostgreSQL on the lock before committing grant deletion
      for (let i = 0; i < 30; i++) {
        const { rowCount } = await app.admin.query(
          `SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND state = 'active'`,
        );
        if (rowCount) break;
        await new Promise((r) => setTimeout(r, 20));
      }
      await revokeGrantClient.query("COMMIT");
      await expect(actionPromise).rejects.toMatchObject({ code: "forbidden" });
    } catch (error) {
      await revokeGrantClient.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      revokeGrantClient.release();
    }
    expect(
      (await app.admin.query("SELECT 1 FROM supplier_profile WHERE business_name = $1", [racedBusiness])).rowCount,
    ).toBe(0);

    // Race 5: Concurrent dual credential revocation from two verified sessions preserves at least 1 active credential
    const k5a = await enrollAuthenticator(op5.session, { code: runOperatorCli(["enroll", op5.email]) });
    await authenticateSession(op5.session, k5a);
    const k5b = await enrollAuthenticator(op5.session);
    await authenticateSession(op5SessionB, k5b);
    const creds5 = (await readOperatorSecurity(hostSession(op5.session))).credentials;
    expect(creds5).toHaveLength(2);

    const [dualA, dualB] = await Promise.all([
      operatorApi(op5.session, { operation: "revoke-credential", id: creds5[0]!.id }),
      operatorApi(op5SessionB, { operation: "revoke-credential", id: creds5[1]!.id }),
    ]);
    expect([dualA.status, dualB.status].sort()).toEqual([200, 400]);
    const { rowCount: remainingActive } = await app.admin.query(
      "SELECT 1 FROM operator_credential WHERE user_id = $1 AND revoked_at IS NULL",
      [op5.id],
    );
    expect(remainingActive).toBe(1);
  });
});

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
  await expect(setAccountStatus(assured, { email: customer.email, status: "suspended" }))
    .rejects.toMatchObject({ code: "operator_mfa", factor: "webauthn", reason: "recent" });
  expect((await operatorApi(assured, { operation: "begin-registration" })).status).toBe(400);
  expect((await operatorApi(assured, { operation: "totp-begin" })).status).toBe(400);
  expect((await operatorApi(assured, { operation: "totp-regenerate" })).status).toBe(400);
  expect((await operatorApi(assured, { operation: "totp-revoke" })).status).toBe(400);

  const enabled = process.env.GHUMIOO_LOCAL_OPERATOR_TOTP;
  const keyring = process.env.OPERATOR_TOTP_KEYS;
  try {
    vi.stubEnv("GHUMIOO_LOCAL_OPERATOR_TOTP", "false");
    await expect(operationsOverview(assured)).rejects.toMatchObject({ code: "operator_mfa" });
    expect((await operatorApi(assured, attempt)).status).toBe(403);
    vi.stubEnv("GHUMIOO_LOCAL_OPERATOR_TOTP", enabled);
    vi.stubEnv("OPERATOR_TOTP_KEYS", "invalid");
    await expect(operationsOverview(assured)).rejects.toMatchObject({ code: "operator_mfa" });
    expect((await operatorApi(assured, attempt)).status).toBe(403);
  } finally {
    vi.stubEnv("GHUMIOO_LOCAL_OPERATOR_TOTP", enabled);
    vi.stubEnv("OPERATOR_TOTP_KEYS", keyring);
  }

  const firstRecovery = { operation: "totp-recover", code: enrolled.recoveryCodes[0] };
  const recoverySessions = [passwordOnly, hostSession(third)];
  const recovered = await Promise.all(recoverySessions.map((session) => operatorApi(session, firstRecovery)));
  expect(recovered.map((result) => result.status).sort()).toEqual([200, 400]);
  const recoveredSession = recoverySessions[recovered.findIndex((result) => result.ok)]!;
  expect(await readOperatorSecurity(recoveredSession)).toMatchObject({ verified: false, factor: "recovery" });
  await expect(operationsOverview(recoveredSession)).rejects.toMatchObject({ code: "operator_mfa" });
  await expect(setAccountStatus(recoveredSession, { email: customer.email, status: "active" })).rejects.toMatchObject({ reason: "recent" });
  for (const operation of ["totp-begin", "totp-regenerate", "totp-revoke", "begin-registration"]) {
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

  const passkeyCode = runOperatorCli(["recover", operator.email, `--confirm-recover=${operator.email}`]);
  const ownerAuthorized = (await app.signIn(operator.email, app.newIp())).session;
  const passkey = await enrollAuthenticator(ownerAuthorized, { code: passkeyCode });
  await authenticateSession(ownerAuthorized, passkey);
  await expect(setAccountStatus(hostSession(ownerAuthorized), { email: customer.email, status: "suspended" })).resolves.toBeUndefined();
  await expect(setAccountStatus(hostSession(ownerAuthorized), { email: customer.email, status: "active" })).resolves.toBeUndefined();
});

test("WebAuthn can add and revoke TOTP with recent passkey assurance and prior credentials stay in history", async () => {
  const operator = await provisionGrantedOperator();
  const key = await enrollAuthenticator(operator.session, { code: runOperatorCli(["enroll", operator.email]) });
  expect((await operatorApi(operator.session, { operation: "totp-begin" })).status).toBe(400);
  await authenticateSession(operator.session, key);
  const setup = await beginTotp(operator.session);
  const now = Math.floor(Date.now() / 30_000);
  const enrolled = await operatorApi(operator.session, { operation: "totp-confirm", enrollmentId: setup.enrollmentId,
    code: fixtureTotpCode(setup.setupKey, now - 1) });
  expect(enrolled.status).toBe(200);
  const { recoveryCodes } = await enrolled.json() as { recoveryCodes: string[] };
  await expect(operationsOverview(hostSession(operator.session))).rejects.toMatchObject({ code: "operator_mfa" });
  expect((await operatorApi(operator.session, { operation: "totp-verify", code: fixtureTotpCode(setup.setupKey, now) })).status).toBe(200);
  const otherSession = (await app.signIn(operator.email, app.newIp())).session;
  expect((await operatorApi(otherSession, { operation: "totp-recover", code: recoveryCodes[0] })).status).toBe(200);
  expect((await operatorApi(operator.session, { operation: "totp-begin" })).status).toBe(400);
  expect((await operatorApi(operator.session, { operation: "totp-regenerate" })).status).toBe(400);
  await authenticateSession(operator.session, key);
  expect((await operatorApi(operator.session, { operation: "totp-regenerate" })).status).toBe(200);
  expect((await readOperatorSecurity(hostSession(otherSession))).factor).toBeNull();
  expect((await operatorApi(otherSession, { operation: "totp-recover", code: recoveryCodes[1] })).status).toBe(400);
  const replacement = await beginTotp(operator.session);
  expect((await operatorApi(operator.session, { operation: "totp-confirm", enrollmentId: replacement.enrollmentId,
    code: fixtureTotpCode(replacement.setupKey, now) })).status).toBe(200);
  await expect(operationsOverview(hostSession(otherSession))).rejects.toMatchObject({ code: "unauthenticated" });
  await authenticateSession(operator.session, key);
  expect((await operatorApi(operator.session, { operation: "totp-revoke" })).status).toBe(200);
  await expect(operationsOverview(hostSession(operator.session))).rejects.toMatchObject({ code: "operator_mfa" });
  await authenticateSession(operator.session, key);
  await expect(operationsOverview(hostSession(operator.session))).resolves.toBeDefined();
  const { rows } = await app.admin.query("SELECT revoked_at IS NOT NULL AS revoked FROM operator_totp_credential WHERE user_id = $1", [operator.id]);
  expect(rows).toEqual([{ revoked: true }, { revoked: true }]);
});

async function dualFactorSessions() {
  const operator = await provisionGrantedOperator();
  const key = await enrollAuthenticator(operator.session, { code: runOperatorCli(["enroll", operator.email]) });
  await authenticateSession(operator.session, key);
  const setup = await beginTotp(operator.session);
  const step = Math.floor(Date.now() / 30_000);
  const confirmation = await operatorApi(operator.session, { operation: "totp-confirm",
    enrollmentId: setup.enrollmentId, code: fixtureTotpCode(setup.setupKey, step - 1) });
  expect(confirmation.status).toBe(200);
  const { recoveryCodes } = await confirmation.json() as { recoveryCodes: string[] };
  const [appSession, recoverySession] = await Promise.all([
    app.signIn(operator.email, app.newIp()), app.signIn(operator.email, app.newIp()),
  ]);
  expect((await operatorApi(appSession.session, { operation: "totp-verify", code: fixtureTotpCode(setup.setupKey) })).status).toBe(200);
  expect((await operatorApi(recoverySession.session, { operation: "totp-recover", code: recoveryCodes[0] })).status).toBe(200);
  await authenticateSession(operator.session, key);
  return { operator, key, webauthn: hostSession(operator.session), totp: hostSession(appSession.session), recovery: hostSession(recoverySession.session) };
}

test("supplier voice authorizes the exact proof with recent WebAuthn and leaves denied attempts untouched", async () => {
  const { operator, key, webauthn, totp, recovery } = await dualFactorSessions();
  const [applicant, other] = await Promise.all([
    app.provision(undefined, undefined, {}, { verifyPhone: false }),
    app.provision(undefined, undefined, {}, { verifyPhone: false }),
  ]);
  const [application, otherApplication, selfApplication] = await Promise.all([
    createApplication(applicant.session), createApplication(other.session), createApplication(webauthn),
  ]);
  const nomination = "GHUMIOO_SUPPLIER_VOICE_PILOT_APPLICATION_ID";
  const previous = process.env[nomination];
  vi.stubEnv(nomination, application);
  try {
    await expect(requestSupplierVoiceCode(other.session, application)).rejects.toMatchObject({ code: "missing" });
    const code = await requestSupplierVoiceCode(applicant.session, application);
    const call = await readSupplierVoiceCall(webauthn);
    expect(call).toMatchObject({ state: "pending", phone: applicant.phone });
    if (call?.state !== "pending") throw new Error("Expected pending fixture voice proof.");
    const proof = { challenge: call.id, code, called: "on" };
    const auditCount = () => app.admin.query(
      "SELECT action FROM audit_event WHERE resource_id = $1 ORDER BY id", [call.id],
    ).then(result => result.rows);
    const originalAudit = await auditCount();

    for (const session of [totp, recovery, hostSession((await app.signIn(operator.email, app.newIp())).session)]) {
      await expect(readSupplierVoiceCall(session)).rejects.toMatchObject({ code: "operator_mfa", factor: "webauthn" });
      await expect(confirmSupplierVoiceCall(session, proof)).rejects.toMatchObject({ code: "operator_mfa", factor: "webauthn" });
    }
    await app.admin.query(`UPDATE operator_assurance SET verified_at = now() - interval '6 minutes', expires_at = now() + interval '23 minutes'
      WHERE user_id = $1 AND credential_id IS NOT NULL`, [operator.id]);
    await expect(confirmSupplierVoiceCall(webauthn, proof)).rejects.toMatchObject({ code: "operator_mfa", reason: "recent" });
    await authenticateSession(webauthn, key);

    const applicantId = await userIdFor(applicant.email);
    const otherId = await userIdFor(other.email);
    const organization = await approveFixtureSupplier(app.admin, otherId, "Voice conflict fixture", [
      { category: "transport", destinations: ["pokhara"] },
    ]);
    await app.admin.query("INSERT INTO organization_membership (organization_id, user_id, role) VALUES ($1, $2, 'member')",
      [organization, operator.id]);
    await expect(readSupplierVoiceCall(webauthn)).rejects.toMatchObject({ code: "forbidden" });
    await expect(confirmSupplierVoiceCall(webauthn, proof)).rejects.toMatchObject({ code: "forbidden" });
    await app.admin.query("DELETE FROM organization_membership WHERE organization_id = $1 AND user_id = $2", [organization, operator.id]);

    for (const wrongNomination of [otherApplication, selfApplication]) {
      vi.stubEnv(nomination, wrongNomination);
      expect(await readSupplierVoiceCall(webauthn)).toBeNull();
      await expect(confirmSupplierVoiceCall(webauthn, proof)).rejects.toMatchObject({ code: "missing" });
    }
    vi.stubEnv(nomination, application);
    await expect(confirmSupplierVoiceCall(webauthn, { ...proof, challenge: randomUUID() })).rejects.toMatchObject({ code: "missing" });
    expect((await app.admin.query(`SELECT c.status, c.attempts, p.phone_verified_at AS verified
      FROM phone_verification_challenge c JOIN user_contact p USING (user_id) WHERE c.id = $1 AND p.user_id = $2`,
    [call.id, applicantId])).rows).toEqual([{ status: "active", attempts: 0, verified: null }]);
    expect(await auditCount()).toEqual(originalAudit);
    await expect(confirmSupplierVoiceCall(webauthn, proof)).resolves.toBeNull();
    expect(await readSupplierVoiceCall(webauthn)).toEqual({ state: "verified" });
  } finally {
    vi.stubEnv(nomination, previous);
  }
}, 45_000);

test("listing summaries allow TOTP while exact revisions and decisions require WebAuthn", async () => {
  const { operator, webauthn, totp, recovery } = await dualFactorSessions();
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
    const blocked = await requestReview(totp, detailPath);
    expect(blocked.status).toBe(307);
    expect(new URL(blocked.headers.get("location")!, app.baseURL).searchParams.get("next")).toBe(detailPath);
    expect(await (await requestReview(webauthn, detailPath)).text()).toContain(draft.itinerary);
    const summary = await readListingReviewQueue(totp, undefined, "tours-experiences");
    expect(summary.selected).toBeUndefined();
    expect(summary.rows.find(row => row.id === listing)).toEqual({
      id: listing, title: draft.title, supplier: "Listing factor fixture", category: "tours-experiences", eligible: true, state: "submitted",
    });
    await expect(readListingReviewQueue(totp, listing, undefined)).rejects.toMatchObject({ code: "operator_mfa", factor: "webauthn" });
    await expect(readListingReviewQueue(recovery, undefined, undefined)).rejects.toMatchObject({ code: "operator_mfa" });
    await expect(readListingReviewQueue(webauthn, randomUUID(), undefined)).rejects.toMatchObject({ code: "missing" });
    expect((await readListingReviewQueue(webauthn, listing, undefined)).selected).toMatchObject({ version: 1, content: { itinerary: draft.itinerary } });
    for (const session of [totp, recovery]) {
      for (const decision of ["published", "returned", "withdrawn"]) {
        await expect(reviewSupplierListing(session, listing, 1, decision, "Needs corrected details"))
          .rejects.toMatchObject({ code: "operator_mfa", factor: "webauthn", reason: "recent" });
      }
    }
    await expect(reviewSupplierListing(hostSession(owner.session), listing, 1, "published", "")).rejects.toMatchObject({ code: "forbidden" });
    await expect(reviewSupplierListing(webauthn, randomUUID(), 1, "published", "")).rejects.toMatchObject({ code: "missing" });
    await expect(reviewSupplierListing(webauthn, listing, 2, "published", "")).rejects.toMatchObject({ code: "conflict" });
    await app.admin.query("INSERT INTO organization_membership (organization_id, user_id, role, status) VALUES ($1, $2, 'member', 'revoked')",
      [organization, operator.id]);
    expect((await readListingReviewQueue(totp, undefined, undefined)).rows.some(row => row.id === listing)).toBe(false);
    await expect(reviewSupplierListing(webauthn, listing, 1, "published", "")).rejects.toMatchObject({ code: "forbidden" });
    await app.admin.query("DELETE FROM organization_membership WHERE organization_id = $1 AND user_id = $2", [organization, operator.id]);
    expect((await app.admin.query("SELECT state, feedback FROM supplier_tour_revision WHERE listing_id = $1", [listing])).rows)
      .toEqual([{ state: "submitted", feedback: "" }]);
    expect((await app.admin.query("SELECT action FROM audit_event WHERE resource_id = $1 ORDER BY id", [listing])).rows.map(row => row.action))
      .toEqual(["supplier_listing.draft_created", "supplier_listing.submitted"]);

    await reviewSupplierListing(webauthn, listing, 1, "returned", "Needs corrected details");
    await saveSupplierListingDraft(owner.session, organization, listing, 1, "tours-experiences", { ...draft, itinerary: "Updated guided walk" });
    await submitSupplierListing(owner.session, organization, listing, 2);
    await reviewSupplierListing(webauthn, listing, 2, "published", "");
    expect(await visible()).toBe(200);
    await reviewSupplierListing(webauthn, listing, 2, "withdrawn", "");
    expect(await visible()).toBe(404);
  } finally {
    vi.stubEnv("GHUMIOO_SUPPLIER_TOURS_ENABLED", enabled);
    await rm(`public${photo}`, { force: true });
  }
}, 60_000);

test("sensitive services and secure-mode commercial oversight reject app and recovery assurance", async () => {
  const { operator, key, webauthn, totp, recovery } = await dualFactorSessions();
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
    for (const session of [totp, recovery]) {
      for (const [label, execute] of Object.entries(deniedActions)) {
        await expect(execute(session), label).rejects.toMatchObject({ code: "operator_mfa", factor: "webauthn" });
      }
    }
    await reviewApplication(webauthn, application, { action: "begin_review", version: 3, feedback: "" });
    await expect(readSupplierDocuments(webauthn, application, true)).resolves.toBeDefined();
    await reviewSupplier(webauthn, organization, { verification: "verified", eligibility: "eligible" });
    await app.admin.query(`INSERT INTO notification_operator (user_id, auth_generation, can_inspect, can_resolve_ambiguous)
      SELECT id, decision_auth_generation, true, false FROM "user" WHERE id = $1`, [operator.id]);
    await expect(readOperatorNotificationDashboard(webauthn)).resolves.toMatchObject({ capabilities: { canInspect: true } });
    await expect(readQuotationOversight(webauthn, {})).rejects.toMatchObject({ code: "missing" });

    const enabled = process.env.GHUMIOO_LOCAL_OPERATOR_TOTP;
    const keyring = process.env.OPERATOR_TOTP_KEYS;
    try {
      vi.stubEnv("GHUMIOO_LOCAL_OPERATOR_TOTP", "false");
      await authenticateSession(webauthn, key);
      await expect(readReviewApplication(webauthn, application)).resolves.toBeDefined();
      vi.stubEnv("GHUMIOO_LOCAL_OPERATOR_TOTP", enabled);
      vi.stubEnv("OPERATOR_TOTP_KEYS", "invalid");
      await authenticateSession(webauthn, key);
      await expect(readReviewApplication(webauthn, application)).resolves.toBeDefined();
    } finally {
      vi.stubEnv("GHUMIOO_LOCAL_OPERATOR_TOTP", enabled);
      vi.stubEnv("OPERATOR_TOTP_KEYS", keyring);
    }
  } finally {
    for (const [flag, value] of Object.entries(previous)) vi.stubEnv(flag, value);
  }
}, 55_000);
