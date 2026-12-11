import AxeBuilder from "@axe-core/playwright";
import { expect, test, type CDPSession, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { categories } from "@/config/categories";
import { realWorldServiceMatchingPolicy } from "@/features/geographic-matching/policy";
import { serviceOpportunityPolicy } from "@/features/opportunities/contract";
import { fixturePassword, startFoundation } from "../support/foundation";
import { approveFixtureSupplier, fixtureUserId } from "../support/opportunities";

let app: Awaited<ReturnType<typeof startFoundation>>;
const evidence = resolve(
  process.env.GHUMIOO_QA_EVIDENCE ??
    "docs/production/phase-6/6.3B3B1B-supplier-notification-management/evidence",
);

const POKHARA = { lat: 28.26689, lon: 83.96851 };
const KATHMANDU = { lat: 27.70169, lon: 85.3206 };
const createdPlaces: Array<{ key: string; revision: number }> = [];
const temporarilyRetiredPlaces: Array<{ key: string; revision: number }> = [];
const createdOrgs: string[] = [];

test.beforeAll(async () => {
  await mkdir(evidence, { recursive: true });
  process.env.GHUMIOO_GEO_FIXTURES = "";
  process.env.GHUMIOO_REAL_WORLD_MATCHING_TEST = "automatic";
  process.env.GHUMIOO_GEO_VERIFICATION_ENABLED = "true";
  process.env.GHUMIOO_NOTIFICATION_WORKER_LOCAL_SIMULATION = "true";
  process.env.GHUMIOO_NOTIFICATION_PROVIDER = "simulated";
  process.env.GHUMIOO_NOTIFICATION_QUIET_HOURS_ENABLED = "true";

  app = await startFoundation(3131, true, true, true, true, false, {
    hostname: "localhost",
    platformFixtures: false,
  });

  // Ensure verified real-world places for Kathmandu and Pokhara exist for Journey 4 & 7.
  for (const place of [
    { key: "kathmandu", locality: "Kathmandu", district: "Kathmandu", province: "Bagmati", ...KATHMANDU },
    { key: "pokhara", locality: "Pokhara", district: "Kaski", province: "Gandaki", ...POKHARA },
  ]) {
    const { rows: prevActive } = await app.admin.query<{ place_key: string; revision: number }>(
      `UPDATE geographic_place
          SET retired_at = GREATEST(clock_timestamp(), coalesce(verified_at, clock_timestamp()))
        WHERE place_key = $1 AND verified_at IS NOT NULL AND retired_at IS NULL
        RETURNING place_key, revision`,
      [place.key],
    );
    for (const row of prevActive) temporarilyRetiredPlaces.push({ key: row.place_key, revision: row.revision });
    const { rows: [r] } = await app.admin.query<{ m: number }>(
      `SELECT coalesce(max(revision), 0)::int AS m FROM geographic_place WHERE place_key = $1`,
      [place.key],
    );
    const rev = Math.max((r?.m ?? 0) + 1, 2);
    createdPlaces.push({ key: place.key, revision: rev });
    await app.admin.query(
      `INSERT INTO geographic_place (
         place_key, revision, locality, province, district, latitude, longitude,
         precision_metres, provenance, verification_status, accuracy_basis,
         is_broad_centroid, verified_at, retired_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, 100, 'geonames-cc-by-4', 'verified', 'operator_field_verification', false, clock_timestamp() - interval '2 minutes', NULL)`,
      [place.key, rev, place.locality, place.province, place.district, place.lat, place.lon],
    );
  }
});

test.afterAll(async () => {
  if (app && createdOrgs.length) {
    await app.admin.query(
      `UPDATE supplier_operating_location SET revoked_at = coalesce(revoked_at, clock_timestamp()) WHERE organization_id = ANY($1::uuid[])`,
      [createdOrgs],
    );
  }
  if (app) {
    for (const place of createdPlaces) {
      await app.admin.query(
        `UPDATE geographic_place
            SET retired_at = GREATEST(clock_timestamp(), coalesce(verified_at, clock_timestamp()))
          WHERE place_key = $1 AND revision = $2 AND retired_at IS NULL`,
        [place.key, place.revision],
      );
    }
    for (const prev of temporarilyRetiredPlaces) {
      await app.admin.query(
        `UPDATE geographic_place SET retired_at = NULL WHERE place_key = $1 AND revision = $2`,
        [prev.key, prev.revision],
      );
    }
  }
  await app?.close();
});

async function checkAccessibilityAndLayout(page: Page, screenshotName?: string) {
  await expect(page).toHaveTitle(/\S/);
  await page.evaluate(() => document.fonts.ready);
  const axe = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    axe.violations.map(({ id, nodes }) => ({
      id,
      targets: nodes.map(({ target, failureSummary }) => ({ target, failureSummary })),
    })),
  ).toEqual([]);
  const viewportWidth = page.viewportSize()?.width ?? 0;
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewportWidth);
  if (screenshotName) {
    await page.screenshot({
      path: resolve(evidence, `${screenshotName}.png`),
      fullPage: true,
      animations: "disabled",
    });
  }
}

async function loginThroughUi(page: Page, email: string, path = "/login") {
  await page.goto(`${app.baseURL}${path}`);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(fixturePassword);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

function issueBootstrapCode(email: string) {
  const migrationUrl = process.env.TEST_MIGRATION_DATABASE_URL;
  if (!migrationUrl) throw new Error("TEST_MIGRATION_DATABASE_URL is required.");
  const stdout = execFileSync(
    process.execPath,
    [resolve("scripts/operator-security.mjs"), "--test", "enroll", email],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        NODE_ENV: "test",
        VERCEL: undefined,
        GHUMIOO_LOCAL_DEMO: "false",
        MIGRATION_DATABASE_URL: migrationUrl,
      },
    },
  );
  const lines = stdout.trim().split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  return lines.at(-1) ?? "";
}

async function addVirtualAuthenticator(cdp: CDPSession) {
  await cdp.send("WebAuthn.enable");
  const result = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  return result.authenticatorId;
}

test("Journeys 1, 2, 3, 5: Supplier primary SMS recipient setup, team replacement, eligibility failures, and revocation across desktop, tablet, and phone viewports", async ({
  browser,
}) => {
  const owner = await app.provision(undefined, "Himalayan Owner");
  const admin = await app.provision(undefined, "Pokhara Admin");
  const unverifiedAdmin = await app.provision(undefined, "Unverified Admin", {}, { verifyPhone: false });
  const ownerId = await fixtureUserId(app.admin, owner.email);
  const adminId = await fixtureUserId(app.admin, admin.email);
  const unverifiedId = await fixtureUserId(app.admin, unverifiedAdmin.email);

  const orgId = await approveFixtureSupplier(app.admin, ownerId, "Phewa Lakeside Retreat", [
    { category: "hotels-stays", destinations: ["pokhara"] },
  ]);
  createdOrgs.push(orgId);
  await app.admin.query(
    `INSERT INTO organization_membership (organization_id, user_id, role, status)
     VALUES ($1, $2, 'admin', 'active'), ($1, $3, 'admin', 'active')`,
    [orgId, adminId, unverifiedId],
  );

  // Journey 1: Supplier owner self-authorizes & designates primary SMS on desktop (1440x900) and mobile (390x844)
  const ownerCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const ownerPage = await ownerCtx.newPage();
  const consoleErrors: string[] = [];
  ownerPage.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  await ownerPage.setExtraHTTPHeaders(app.headersFor(app.newIp()));
  await loginThroughUi(ownerPage, owner.email);
  await ownerPage.waitForURL("**/account");

  await ownerPage.goto(`${app.baseURL}/supplier/${orgId}/notifications`);
  await expect(ownerPage.getByRole("heading", { name: "Opportunity notifications", exact: true })).toBeVisible();
  await expect(ownerPage.getByText("07:00–22:00 Nepal Time (Asia/Kathmandu)")).toBeVisible();
  await expect(ownerPage.getByText("Local simulation active — real SMS and email delivery unavailable")).toBeVisible();
  // Enable org SMS button is disabled before primary designation!
  await expect(ownerPage.getByRole("button", { name: "Enable organization SMS" })).toBeDisabled();

  // Authorize verified personal mobile (zero redundant OTP)
  await ownerPage.getByRole("button", { name: "Authorize my verified mobile for SMS alerts" }).click();
  await expect(ownerPage.getByRole("status")).toContainText("Authorized");

  // Self-designate primary SMS recipient
  await ownerPage.getByRole("button", { name: "Designate myself as primary SMS recipient" }).click();
  await expect(ownerPage.getByRole("status")).toContainText("Primary SMS recipient updated");

  // Enable organization SMS
  await ownerPage.getByRole("button", { name: "Enable organization SMS" }).click();
  await expect(ownerPage.getByRole("status")).toContainText("Organization SMS opportunity notifications enabled");
  await expect(ownerPage.getByText("Organization SMS active (simulated)")).toBeVisible();
  // Ensure full unmasked phone number is NEVER exposed
  const bodyText = await ownerPage.locator("body").innerText();
  expect(bodyText).not.toContain(owner.phone);
  expect(bodyText).not.toContain(admin.phone);
  await checkAccessibilityAndLayout(ownerPage, "01-desktop-1440-supplier-primary-active");

  // Mobile 390x844 verification
  await ownerPage.setViewportSize({ width: 390, height: 844 });
  await checkAccessibilityAndLayout(ownerPage, "02-mobile-390-supplier-primary-active");

  // Journey 2: Admin authorizes own verified mobile, then Owner replaces primary recipient (1280x800)
  const adminCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const adminPage = await adminCtx.newPage();
  await adminPage.setExtraHTTPHeaders(app.headersFor(app.newIp()));
  await loginThroughUi(adminPage, admin.email);
  await adminPage.waitForURL("**/account");
  await adminPage.goto(`${app.baseURL}/supplier/${orgId}/notifications`);
  await adminPage.getByRole("button", { name: "Authorize my verified mobile for SMS alerts" }).click();
  await expect(adminPage.getByRole("status")).toContainText("Authorized");
  await adminCtx.close();

  await ownerPage.setViewportSize({ width: 1280, height: 800 });
  await ownerPage.reload();
  await ownerPage.getByRole("button", { name: "Replace primary recipient" }).first().click();
  await expect(ownerPage.getByRole("status")).toContainText("Primary SMS recipient updated");
  await expect(ownerPage.getByText("Pokhara Admin (admin)")).toBeVisible();
  await checkAccessibilityAndLayout(ownerPage, "03-desktop-1280-supplier-primary-replaced");

  // Journey 5: Owner withdraws own consent on tablet (768x1024), then removes primary designation
  await ownerPage.setViewportSize({ width: 768, height: 1024 });
  await ownerPage.getByRole("button", { name: "Withdraw my SMS authorization" }).click();
  await expect(ownerPage.getByRole("status")).toContainText("Withdrew SMS authorization");
  await ownerPage.getByRole("button", { name: "Remove primary designation" }).click();
  await expect(ownerPage.getByRole("status")).toContainText("Primary SMS recipient designation removed");
  await checkAccessibilityAndLayout(ownerPage, "04-tablet-768-supplier-revoked");
  await ownerCtx.close();

  // Journey 3: Unverified admin sees clear recovery guidance at 360x800 and 320x640 narrow stress check
  const unvCtx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const unvPage = await unvCtx.newPage();
  await unvPage.setExtraHTTPHeaders(app.headersFor(app.newIp()));
  await loginThroughUi(unvPage, unverifiedAdmin.email);
  await unvPage.waitForURL("**/account");
  await unvPage.goto(`${app.baseURL}/supplier/${orgId}/notifications`);
  await expect(unvPage.getByRole("link", { name: "Verify your personal mobile number" })).toBeVisible();
  await checkAccessibilityAndLayout(unvPage, "05-small-mobile-360-unverified-guidance");
  await unvPage.setViewportSize({ width: 320, height: 640 });
  await checkAccessibilityAndLayout(unvPage, "06-narrow-320-unverified-guidance");
  await unvCtx.close();

  expect(consoleErrors).toEqual([]);
});

test("Journeys 4, 6, 7: Complete notification workflow, quiet-hour visibility, operator WebAuthn inspection & audited abandonment, and all 14 catalogue routes", async ({
  browser,
}) => {
  const owner = await app.provision(undefined, "Workflow Supplier Owner");
  const traveller = await app.provision(undefined, "Workflow Traveller");
  const operator = await app.provision(undefined, "Notification Ops Lead");
  const ownerId = await fixtureUserId(app.admin, owner.email);
  const travellerId = await fixtureUserId(app.admin, traveller.email);
  const operatorId = await fixtureUserId(app.admin, operator.email);

  // Grant operator platform_administrator + notification_operator (inspect + resolve)
  await app.admin.query(`INSERT INTO platform_administrator (user_id) VALUES ($1)`, [operatorId]);
  await app.admin.query(
    `INSERT INTO notification_operator (user_id, auth_generation, can_inspect, can_resolve_ambiguous)
     SELECT id, decision_auth_generation, true, true FROM "user" WHERE id = $1`,
    [operatorId],
  );

  const orgId = await approveFixtureSupplier(app.admin, ownerId, "Annapurna Heritage Hotel", [
    { category: "hotels-stays", destinations: ["pokhara"] },
  ]);
  createdOrgs.push(orgId);

  // Seed approved real-world branch + verified personal contact reuse + consent + primary designation
  const { rows: [pokharaPlace] } = await app.admin.query<{ revision: number }>(
    `SELECT revision FROM geographic_place WHERE place_key = 'pokhara' AND verified_at IS NOT NULL AND retired_at IS NULL ORDER BY revision DESC LIMIT 1`,
  );
  const { rows: [branch] } = await app.admin.query<{ id: string }>(
    `INSERT INTO supplier_operating_location (
       organization_id, revision, place_key, place_revision, branch_name, business_address,
       latitude, longitude, coordinate_precision_metres, coordinate_source, location_provenance,
       status, submitted_by, submitted_at, created_by
     )
     VALUES ($1, 1, 'pokhara', $2, 'Lakeside Branch', 'Pokhara Lakeside', $3, $4, 15, 'map_selection',
             'supplier-submitted-reviewed', 'submitted', $5, clock_timestamp() - interval '15 minutes', $5)
     RETURNING id`,
    [orgId, pokharaPlace!.revision, POKHARA.lat, POKHARA.lon, ownerId],
  );
  await app.admin.query(
    `INSERT INTO supplier_operating_scope (location_id, category_id, locality_keys, unit_capacity, party_capacity, capabilities, approved_at)
     VALUES ($1, 'hotels-stays', ARRAY['pokhara'], 10, 20, ARRAY['subtype:Hotel'], clock_timestamp() - interval '10 minutes')`,
    [branch!.id],
  );
  await app.admin.query(
    `UPDATE supplier_operating_location
        SET status = 'approved', approved_at = clock_timestamp() - interval '10 minutes',
            reviewed_by = $2, reviewed_at = clock_timestamp() - interval '10 minutes'
      WHERE id = $1`,
    [branch!.id, operatorId],
  );

  // Seed 1 committed real-world opportunity via REAL geographic matching + notification ingestion!
  // Also authorize owner SMS consent + primary designation first so ingestion materializes 1 Email + 1 SMS + 1 in-app notice.
  await app.admin.query(
    `INSERT INTO supplier_notification_contact (
       user_id, sms_phone_e164, sms_verified_at, sms_verification_generation,
       personal_contact_source, personal_phone_verification_generation
     )
     SELECT u.id, uc.phone_e164, uc.phone_verified_at, u.decision_auth_generation,
            'personal_account', uc.phone_verification_generation
       FROM "user" u JOIN user_contact uc ON uc.user_id = u.id WHERE u.id = $1
     ON CONFLICT (user_id) DO NOTHING`,
    [ownerId],
  );
  await app.admin.query(
    `INSERT INTO supplier_sms_recipient_consent (
       organization_id, user_id, status, authorized_at, phone_verification_generation,
       auth_generation, membership_generation, consent_generation
     )
     SELECT m.organization_id, m.user_id, 'authorized', clock_timestamp(),
            uc.phone_verification_generation, u.decision_auth_generation, m.decision_auth_generation, 1
       FROM organization_membership m
       JOIN "user" u ON u.id = m.user_id
       JOIN user_contact uc ON uc.user_id = m.user_id
      WHERE m.organization_id = $1 AND m.user_id = $2`,
    [orgId, ownerId],
  );
  await app.admin.query(
    `INSERT INTO supplier_notification_org_settings (
       organization_id, sms_enabled, primary_sms_recipient_id, designation_generation,
       designated_at, designated_by, updated_by
     )
     VALUES ($1, true, $2, 1, clock_timestamp(), $2, $2)`,
    [orgId, ownerId],
  );

  // Seed a submitted travel request + consent + queued automatic real-world match job, then run
  // REAL runGeographicMatch() + REAL runNotificationWorkerPass() at 06:50 NPT!
  const reqId = randomUUID();
  const matchSeed = await app.admin.connect();
  try {
    await matchSeed.query("BEGIN");
    await matchSeed.query(
      `INSERT INTO travel_request (id, customer_id, creation_key, status, revision, source)
       VALUES ($1, $2, $3, 'submitted', 1, 'planner')`,
      [reqId, travellerId, randomUUID()],
    );
    await matchSeed.query(
      `INSERT INTO travel_request_revision (
         request_id, revision, destination, destination_id, starting_location, starting_location_id,
         date_mode, departure_date, return_date, duration, adults, children, budget_mode, preferences, editor_step
       )
       VALUES ($1, 1, '', 'pokhara', '', 'kathmandu',
               'exact', '2099-08-10', '2099-08-13', NULL, 2, 0, 'flexible', '{"additionalDestinations":[]}'::jsonb, 4)`,
      [reqId],
    );
    const { rows: [svc] } = await matchSeed.query<{ line_id: string }>(
      `INSERT INTO travel_request_service (
         request_id, revision, position, category_id, quantity, required, preference, details, locations, attributes, matching_location, service_schedule
       )
       VALUES (
         $1, 1, 1, 'hotels-stays', 1, true, '', '', '[{"known":"pokhara","custom":""}]'::jsonb,
         '{"subtype":"Hotel"}'::jsonb, '{"known":"pokhara","custom":""}'::jsonb,
         '{"dates":{"mode":"exact","start":"2099-08-11","end":"2099-08-13","time":""},"party":{"adults":2,"children":0}}'::jsonb
       )
       RETURNING line_id`,
      [reqId],
    );
    await matchSeed.query(
      `INSERT INTO travel_opportunity_consent (request_id, revision, policy_version, granted_by, expires_at)
       VALUES ($1, 1, $2, $3, clock_timestamp() + interval '5 days')`,
      [reqId, serviceOpportunityPolicy, travellerId],
    );
    await matchSeed.query(
      `INSERT INTO geographic_match_job (
         request_id, request_revision, service_line_id, category_id, consent_policy,
         owner_generation, mode, deadline, policy, anchor_key, anchor_revision, status
       )
       SELECT $1, 1, $2, 'hotels-stays', $3, u.decision_auth_generation, 'automatic',
              clock_timestamp() + interval '5 days', $4, 'pokhara', $5, 'queued'
         FROM "user" u WHERE u.id = $6`,
      [reqId, svc!.line_id, serviceOpportunityPolicy, realWorldServiceMatchingPolicy, pokharaPlace!.revision, travellerId],
    );
    await matchSeed.query("COMMIT");
  } catch (err) {
    await matchSeed.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    matchSeed.release();
  }

  execFileSync(
    process.execPath,
    [
      "--import",
      "./scripts/register-ts-alias.mjs",
      "--input-type=module",
      "-e",
      `
      import { runGeographicMatch } from "@/server/geographic-matching/matcher";
      import { runNotificationWorkerPass } from "@/server/notifications/worker";
      import { createStage1SimulatedAdapters } from "@/server/notifications/adapters";
      import { database } from "@/server/database/connection";
      for (let i = 0; i < 20; i++) { if (!(await runGeographicMatch())) break; }
      const npt0650 = new Date("2026-12-11T01:05:00.000Z"); // 06:50 NPT -> SMS deferred, Email accepted!
      await runNotificationWorkerPass({ adapters: createStage1SimulatedAdapters(), now: () => npt0650 });
      await database().end();
      `,
    ],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        ...app.env,
        GHUMIOO_GEO_FIXTURES: "",
        GHUMIOO_REAL_WORLD_MATCHING_TEST: "automatic",
        GHUMIOO_NOTIFICATION_WORKER_LOCAL_SIMULATION: "true",
        GHUMIOO_NOTIFICATION_PROVIDER: "simulated",
        GHUMIOO_NOTIFICATION_QUIET_HOURS_ENABLED: "true",
      },
    },
  );
  const { rows: [matchedOpp] } = await app.admin.query<{ id: string }>(
    `SELECT id FROM supplier_opportunity WHERE request_id = $1 AND organization_id = $2`,
    [reqId, orgId],
  );
  expect(matchedOpp).toBeDefined();
  const oppAccepted = matchedOpp!.id;

  // Verify strictly 1 SMS job + 1 Email job + 1 in-app notice materialized for the organization!
  const { rows: oppJobRows } = await app.admin.query<{ channel: string; state: string }>(
    `SELECT channel, state FROM supplier_notification_job WHERE opportunity_id = $1`,
    [oppAccepted],
  );
  expect(oppJobRows.filter((r) => r.channel === "sms")).toHaveLength(1);
  expect(oppJobRows.find((r) => r.channel === "sms")?.state).toBe("RETRY_SCHEDULED");
  expect(oppJobRows.find((r) => r.channel === "email")?.state).toBe("PROVIDER_ACCEPTED");

  // Seed a quarantined AMBIGUOUS SMS job for Journey 6 operator WebAuthn inspection & abandonment.
  const oppAmbig = randomUUID();
  const seedClient = await app.admin.connect();
  let ambigJobId: string;
  try {
    await seedClient.query("BEGIN");
    const { rows: [appRow] } = await seedClient.query<{ id: string }>(
      `SELECT id FROM supplier_application WHERE organization_id = $1 AND status = 'approved' LIMIT 1`,
      [orgId],
    );
    const req2Id = randomUUID();
    await seedClient.query(
      `INSERT INTO travel_request (id, customer_id, creation_key, status, revision, source)
       VALUES ($1, $2, $3, 'submitted', 1, 'planner')`,
      [req2Id, travellerId, randomUUID()],
    );
    await seedClient.query(
      `INSERT INTO travel_request_revision (
         request_id, revision, destination, destination_id, starting_location, starting_location_id,
         date_mode, departure_date, return_date, duration, adults, children, budget_mode, preferences, editor_step
       )
       VALUES ($1, 1, '', 'pokhara', '', 'kathmandu',
               'exact', current_date + 35, current_date + 37, NULL, 2, 0, 'flexible', '{"additionalDestinations":[]}'::jsonb, 4)`,
      [req2Id],
    );
    await seedClient.query(
      `INSERT INTO travel_request_service (
         request_id, revision, position, category_id, quantity, required, preference, details, locations, attributes, matching_location
       )
       VALUES ($1, 1, 1, 'hotels-stays', 1, true, '', '', '[{"known":"pokhara","custom":""}]'::jsonb, '{"subtype":"Hotel"}'::jsonb, '{"known":"pokhara","custom":""}'::jsonb)`,
      [req2Id],
    );
    await seedClient.query(
      `INSERT INTO travel_opportunity_consent (request_id, revision, policy_version, granted_by, expires_at)
       VALUES ($1, 1, $2, $3, clock_timestamp() + interval '5 days')`,
      [req2Id, serviceOpportunityPolicy, travellerId],
    );
    await seedClient.query(
      `INSERT INTO supplier_opportunity (
         id, organization_id, request_id, revision, category_id, application_id, application_revision,
         policy_version, projection, created_by, expires_at
       )
       VALUES ($1, $2, $3, 1, 'hotels-stays', $4, 1, $5, '{}'::jsonb, $6, clock_timestamp() + interval '5 days')`,
      [oppAmbig, orgId, req2Id, appRow!.id, serviceOpportunityPolicy, operatorId],
    );
    await seedClient.query(
      `INSERT INTO supplier_opportunity_sms_reservation (opportunity_id, organization_id, recipient_id, delivery_mode)
       VALUES ($1, $2, $3, 'local_simulated')`,
      [oppAmbig, orgId, ownerId],
    );
    ambigJobId = randomUUID();
    const ambigKey = `ghm-notif-v1:${randomUUID().replaceAll("-", "")}${"c".repeat(8)}`;
    const ambigCorr = randomUUID();
    await seedClient.query(
      `INSERT INTO supplier_notification_job (
         id, opportunity_id, organization_id, recipient_id, channel, purpose, match_policy, template_key,
         recipient_generation, membership_generation, idempotency_key, correlation_id, state, max_attempts, next_attempt_at, expires_at, delivery_mode
       )
       VALUES ($1, $2, $3, $4, 'sms', 'opportunity_issued', $5, 'supplier-opportunity-v1', 0, 0, $6, $7, 'PENDING', 5, clock_timestamp(), clock_timestamp() + interval '5 days', 'local_simulated')`,
      [ambigJobId, oppAmbig, orgId, ownerId, realWorldServiceMatchingPolicy, ambigKey, ambigCorr],
    );
    const tok3 = randomUUID();
    await seedClient.query(
      `UPDATE supplier_notification_job SET state = 'CLAIMED', fencing_token = 1, claim_token = $2, claimed_by = 'w1', claimed_at = clock_timestamp(), lease_expires_at = clock_timestamp() + interval '30s' WHERE id = $1`,
      [ambigJobId, tok3],
    );
    await seedClient.query(
      `UPDATE supplier_notification_job SET state = 'DISPATCHING', attempt_count = 1, provider_name = 'simulated-sparrow-sms', last_dispatch_started_at = clock_timestamp() WHERE id = $1`,
      [ambigJobId],
    );
    await seedClient.query(
      `UPDATE supplier_notification_job SET state = 'AMBIGUOUS', last_failure_code = 'timeout_unknown_acceptance', claim_token = NULL, claimed_by = NULL, claimed_at = NULL, lease_expires_at = NULL WHERE id = $1`,
      [ambigJobId],
    );
    await seedClient.query(
      `INSERT INTO supplier_notification_attempt (
         job_id, attempt_number, fencing_token, worker_id, channel, provider_name, simulated,
         idempotency_key, correlation_id, outcome, failure_code, duration_ms, completed_at
       )
       VALUES ($1, 1, 1, 'local-notif-worker-1', 'sms', 'simulated-sparrow-sms', true, $2, $3, 'AMBIGUOUS', 'timeout_unknown_acceptance', 5012, clock_timestamp())`,
      [ambigJobId, ambigKey, ambigCorr],
    );
    await seedClient.query("COMMIT");
  } catch (err) {
    await seedClient.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    seedClient.release();
  }

  // Journey 4 & 7 (Supplier portal): Verify in-app inbox, recent simulated & quiet-hour deferred activity, and opportunity link!
  const supCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const supPage = await supCtx.newPage();
  await supPage.setExtraHTTPHeaders(app.headersFor(app.newIp()));
  await loginThroughUi(supPage, owner.email);
  await supPage.waitForURL("**/account");
  await supPage.goto(`${app.baseURL}/supplier/${orgId}/notifications`);
  await expect(supPage.getByText("Simulated provider accepted")).toBeVisible();
  await expect(supPage.getByText("Deferred / retry scheduled")).toBeVisible();
  await expect(supPage.getByText(/Detail: quiet hours/i)).toBeVisible();
  await checkAccessibilityAndLayout(supPage, "07-desktop-1440-supplier-activity-quiet-hours");
  // Open opportunity from inbox link -> reaches supplier opportunity & quotation entry cleanly
  await supPage.getByRole("link", { name: "Open opportunity" }).first().click();
  await supPage.waitForURL(`**/supplier/${orgId}/requests/customer/${oppAccepted}`);
  await supCtx.close();

  // Journey 6: Operator WebAuthn enrollment + verification -> inspect /operations/foundation/notifications -> abandon AMBIGUOUS SMS!
  const opCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const opPage = await opCtx.newPage();
  await opPage.setExtraHTTPHeaders(app.headersFor(app.newIp()));
  const cdp = await opCtx.newCDPSession(opPage);
  await addVirtualAuthenticator(cdp);

  await loginThroughUi(opPage, operator.email, "/login?next=%2Foperations%2Ffoundation%2Fnotifications");
  await expect(opPage).toHaveURL(/\/account\/security\?operator=1/);
  const bootstrapCode = issueBootstrapCode(operator.email);
  await opPage.getByLabel("One-time enrollment code").fill(bootstrapCode);
  await opPage.getByRole("button", { name: "Register first authenticator" }).click();
  await expect(opPage.getByRole("button", { name: "Verify authenticator" })).toBeVisible();
  await opPage.getByRole("button", { name: "Verify authenticator" }).click();
  await expect(opPage).toHaveURL(`${app.baseURL}/operations/foundation/notifications`);
  await expect(opPage.getByRole("heading", { name: "Notification operations" })).toBeVisible();
  await expect(opPage.getByText("Stage 1 Local Simulation — Live Provider Delivery Disabled")).toBeVisible();
  // Privacy check: zero raw phone/email/customer details in operator dashboard!
  const opBody = await opPage.locator("body").innerText();
  expect(opBody).not.toContain(owner.phone);
  expect(opBody).not.toContain(owner.email);
  expect(opBody).not.toContain(traveller.email);
  await checkAccessibilityAndLayout(opPage, "08-desktop-1440-operator-notifications-dashboard");

  // Filter to AMBIGUOUS SMS and inspect job detail
  await opPage.getByLabel("State").selectOption("AMBIGUOUS");
  await opPage.getByLabel("Channel").selectOption("sms");
  await opPage.getByRole("button", { name: "Apply filters" }).click();
  await opPage.waitForURL("**/operations/foundation/notifications*state=AMBIGUOUS*");

  await opPage.getByRole("link", { name: new RegExp(`Inspect job ${ambigJobId!.slice(0, 8)} \\(sms\\)`, "i") }).click();
  await opPage.waitForURL(`**job=${ambigJobId!}**`);
  await expect(opPage.getByText("SMS resend prohibited while prior acceptance is uncertain")).toBeVisible();
  await expect(opPage.getByText("Attempt #1 · AMBIGUOUS · simulated-sparrow-sms (simulated)")).toBeVisible();
  await checkAccessibilityAndLayout(opPage, "09-desktop-1440-operator-ambiguous-sms-detail");

  // Perform audited abandonment with recent WebAuthn
  await opPage.getByLabel(/Operational audit note/i).fill("Verified simulated timeout; permanently abandoning ambiguous SMS.");
  await opPage.getByRole("button", { name: "Permanently abandon job (audited)" }).click();
  await expect(opPage.getByText("Attempt #1 · OPERATOR_RESOLVED · operator (simulated)")).toBeVisible();
  await expect(opPage.getByText("operator abandoned").first()).toBeVisible();
  await checkAccessibilityAndLayout(opPage, "10-desktop-1440-operator-ambiguous-abandoned");

  // Mobile 390x844 check on operator notifications dashboard
  await opPage.setViewportSize({ width: 390, height: 844 });
  await checkAccessibilityAndLayout(opPage, "11-mobile-390-operator-notifications");
  await opCtx.close();

  // Verify all 14 catalogue routes remain intact (HTTP 200)
  for (const category of categories) {
    const res = await fetch(`${app.baseURL}/categories/${category.id}`);
    expect(res.status, `Category route /categories/${category.id} should return 200`).toBe(200);
  }
});
