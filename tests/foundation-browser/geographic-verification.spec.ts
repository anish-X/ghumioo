import AxeBuilder from "@axe-core/playwright";
import { expect, test, type CDPSession, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import {
  parseGeonamesNepalText,
  parseOknpDistrictGeoJson,
} from "@/features/geographic-matching/reference-import";
import { fixtureAddress, fixturePassword, startFoundation } from "../support/foundation";
import { approveFixtureSupplier, fixtureUserId } from "../support/opportunities";

let app: Awaited<ReturnType<typeof startFoundation>>;
const evidence = resolve("docs/production/phase-6/6.3B2A-geographic-integrity/evidence");

const sampleGeonames = [
  "12095450\tGandaki Pradesh\tGandaki Pradesh\tGandaki,गण्डकी प्रदेश\t28.38431\t84.03806\tA\tADM1\tNP\t\t4\t\t\t\t0\t\t0\tAsia/Kathmandu\t2026-12-10",
  "12095483\tKaski\tKaski\tKaski District,कास्की\t28.33333\t84.00000\tA\tADM2\tNP\t\t4\t12095483\t\t\t0\t\t0\tAsia/Kathmandu\t2026-12-10",
  "1282898\tPokhara\tPokhara\tPKR,पोखरा\t28.26689\t83.96851\tP\tPPLA\tNP\t\t4\t12095483\t\t\t600051\t\t827\tAsia/Kathmandu\t2026-12-10",
].join("\n");

const sampleBoundaries = JSON.stringify({
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      properties: { DISTRICT: "KASKI", STATE_CODE: 4, PR_NAME: "Gandaki Province" },
      geometry: {
        type: "Polygon",
        coordinates: [[
          [83.7, 28.0],
          [84.3, 28.0],
          [84.3, 28.6],
          [83.7, 28.6],
          [83.7, 28.0],
        ]],
      },
    },
  ],
});

test.beforeAll(async () => {
  await mkdir(evidence, { recursive: true });
  app = await startFoundation(3129, true, false, false, false, false, {
    hostname: "localhost",
    platformFixtures: false,
  });
  const places = parseGeonamesNepalText(sampleGeonames);
  const boundaries = parseOknpDistrictGeoJson(sampleBoundaries);
  const { rows: [impGeo] } = await app.admin.query<{ id: string }>(
    `INSERT INTO geographic_reference_import
       (source_name, source_url, dataset_version, retrieved_at, license, attribution, checksum_sha256, crs, coverage_notes, record_count)
     VALUES ($1,$2,$3,clock_timestamp(),$4,$5,$6,$7,$8,$9)
     ON CONFLICT (source_name, checksum_sha256) DO UPDATE SET record_count = excluded.record_count RETURNING id`,
    [
      "GeoNames Nepal Gazetteer (NP.txt)",
      "https://download.geonames.org/export/dump/NP.zip",
      "2026-12-10",
      "Creative Commons Attribution 4.0 International (CC BY 4.0)",
      "GeoNames (https://www.geonames.org), licensed under CC BY 4.0",
      "c".repeat(64),
      "WGS84 (EPSG:4326)",
      "Browser QA slice",
      places.length,
    ],
  );
  for (const p of places) {
    await app.admin.query(
      `INSERT INTO geographic_place
         (place_key, revision, locality, province, district, municipality, parent_place_key, admin_level,
          latitude, longitude, precision_metres, accuracy_basis, provenance, nepali_name, aliases, external_source, external_id,
          import_id, verification_status, uncertainty_reason, is_broad_centroid, is_priority_destination, verified_at)
       VALUES ($1,1,$2,$3,$4,$5,$6,$7,$8,$9,NULL,'unknown',$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,NULL)
       ON CONFLICT DO NOTHING`,
      [
        p.placeKey, p.locality, p.province, p.district, p.municipality, p.parentPlaceKey, p.adminLevel,
        p.latitude, p.longitude, p.provenance, p.nepaliName, p.aliases, p.externalSource, p.externalId,
        impGeo!.id, p.verificationStatus, p.uncertaintyReason, p.isBroadCentroid, p.isPriorityDestination,
      ],
    );
  }
  const { rows: [impBnd] } = await app.admin.query<{ id: string }>(
    `INSERT INTO geographic_reference_import
       (source_name, source_url, dataset_version, retrieved_at, license, attribution, checksum_sha256, crs, coverage_notes, record_count)
     VALUES ($1,$2,$3,clock_timestamp(),$4,$5,$6,$7,$8,$9)
     ON CONFLICT (source_name, checksum_sha256) DO UPDATE SET record_count = excluded.record_count RETURNING id`,
    [
      "Open Knowledge Nepal LocalBoundaries (Districts)",
      "https://localboundries.oknp.org/",
      "2026-10-09",
      "Creative Commons Attribution 4.0 International (CC BY 4.0)",
      "Open Knowledge Nepal LocalBoundaries (https://localboundries.oknp.org), licensed under CC BY 4.0",
      "d".repeat(64),
      "WGS84 (urn:ogc:def:crs:OGC:1.3:CRS84)",
      "Kaski polygon browser QA slice",
      boundaries.length,
    ],
  );
  for (const b of boundaries) {
    await app.admin.query(
      `INSERT INTO geographic_admin_boundary
         (district_key, district_name, province_name, state_code, min_lat, max_lat, min_lon, max_lon, geometry, import_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10)
       ON CONFLICT (district_key) DO NOTHING`,
      [b.districtKey, b.districtName, b.provinceName, b.stateCode, b.minLat, b.maxLat, b.minLon, b.maxLon, JSON.stringify(b.geometry), impBnd!.id],
    );
  }
});

test.afterAll(async () => app?.close());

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
  return stdout.trim().split(/\r?\n/).at(-1)!.trim();
}

async function addVirtualAuthenticator(cdp: CDPSession) {
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
}

async function checkAccessibilityAndOverflow(page: Page, screenshotName?: string) {
  await expect(page).toHaveTitle(/\S/);
  await page.evaluate(() => document.fonts.ready);
  const accessibility = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    accessibility.violations.map(({ id, nodes }) => ({
      id,
      targets: nodes.map(({ target, failureSummary }) => ({ target, failureSummary })),
    })),
  ).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()?.width ?? 0,
  );
  if (screenshotName) {
    await page.screenshot({ path: resolve(evidence, `${screenshotName}.png`), fullPage: true, animations: "disabled" });
  }
}

async function logIn(page: Page, email: string) {
  await page.goto(`${app.baseURL}/login`);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(fixturePassword);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL(/\/account|\/supplier|\/operations/);
}

test("supplier submits operating branch and WebAuthn-verified operator approves it across desktop and mobile", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const [supplier, operator] = await Promise.all([
    app.provision(fixtureAddress(), "Pokhara Supplier Owner"),
    app.provision(fixtureAddress(), "Nepal Geo Verifier"),
  ]);
  const supplierUserId = await fixtureUserId(app.admin, supplier.email);
  const operatorUserId = await fixtureUserId(app.admin, operator.email);

  const orgId = await approveFixtureSupplier(app.admin, supplierUserId, "Pokhara Mobility Pvt Ltd", [
    { category: "transport", destinations: ["pokhara"] },
  ]);

  await app.admin.query(`INSERT INTO platform_administrator (user_id) VALUES ($1) ON CONFLICT DO NOTHING`, [operatorUserId]);
  await app.admin.query(
    `INSERT INTO geographic_location_operator (user_id, auth_generation)
     SELECT id, decision_auth_generation FROM "user" WHERE id = $1
     ON CONFLICT (user_id) DO UPDATE SET auth_generation = excluded.auth_generation`,
    [operatorUserId],
  );

  // 1. Supplier context: submit operating branch on desktop & verify mobile responsiveness.
  const supplierContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const supplierPage = await supplierContext.newPage();
  await supplierPage.setExtraHTTPHeaders(app.headersFor(app.newIp()));
  await logIn(supplierPage, supplier.email);
  await supplierPage.goto(`${app.baseURL}/supplier/${orgId}/operating-locations`);
  await expect(supplierPage.getByRole("heading", { name: "Operating locations" })).toBeVisible();

  await supplierPage.getByLabel("Branch name").fill("Lakeside Transport Hub");
  await supplierPage.getByLabel("Business street address").fill("Ward 6, Lakeside Road, Pokhara");
  await supplierPage.getByLabel("Selected reference locality").selectOption("pokhara");
  await supplierPage.getByLabel("Branch latitude (WGS84)").fill("28.21111");
  await supplierPage.getByLabel("Branch longitude (WGS84)").fill("83.95898");
  await supplierPage.getByLabel(/Supporting verification notes/i).fill("Office near Hallan Chowk, Pokhara.");
  await checkAccessibilityAndOverflow(supplierPage, "01-supplier-branch-form-desktop");

  await supplierPage.getByRole("button", { name: "Save and submit for verification" }).click();
  await expect(supplierPage.getByText("Submitted operating branch for Ghumioo verification.")).toBeVisible();
  await expect(supplierPage.getByText("Lakeside Transport Hub")).toBeVisible();
  await expect(supplierPage.getByText("Submitted for review")).toBeVisible();

  await supplierPage.setViewportSize({ width: 390, height: 844 });
  await checkAccessibilityAndOverflow(supplierPage, "02-supplier-locations-mobile");
  await supplierContext.close();

  // 2. Operator context: enroll genuine WebAuthn authenticator, verify reference locality, and approve branch.
  const operatorContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const operatorPage = await operatorContext.newPage();
  await operatorPage.setExtraHTTPHeaders(app.headersFor(app.newIp()));
  const cdp = await operatorContext.newCDPSession(operatorPage);
  await addVirtualAuthenticator(cdp);

  const bootstrapCode = issueBootstrapCode(operator.email);
  await logIn(operatorPage, operator.email);
  await operatorPage.goto(`${app.baseURL}/account/security?operator=1&next=%2Foperations%2Ffoundation%2Fgeographic-matching`);
  await operatorPage.getByLabel("One-time enrollment code").fill(bootstrapCode);
  await operatorPage.getByRole("button", { name: "Register first authenticator" }).click();
  await expect(operatorPage.getByRole("main").getByRole("status").filter({ hasText: "Authenticator enrolled." })).toBeVisible({ timeout: 15_000 });
  await operatorPage.getByRole("button", { name: "Verify authenticator", exact: true }).click();
  await operatorPage.waitForURL(/\/operations\/foundation\/geographic-matching/, { timeout: 15_000 });
  await expect(operatorPage.getByRole("heading", { name: "Geographic location verification" })).toBeVisible();
  await expect(operatorPage.getByText("Pokhara Mobility Pvt Ltd — Lakeside Transport Hub")).toBeVisible();
  await checkAccessibilityAndOverflow(operatorPage, "03-operator-review-queue-desktop");

  // Verify the imported Pokhara reference locality first, then approve the supplier branch.
  await operatorPage.getByText(/Nepal reference locality verification/i).click();
  await operatorPage.getByRole("button", { name: "Verify locality" }).first().click();
  await expect(operatorPage.getByText(/Reference locality pokhara marked verified/i)).toBeVisible();

  await operatorPage.getByLabel(/Operator review note/i).first().fill("Verified Pokhara Lakeside office coordinates.");
  await operatorPage.getByRole("button", { name: "Approve location" }).first().click();
  await expect(operatorPage.getByText(/Updated operating branch status to approved/i)).toBeVisible();

  await operatorPage.setViewportSize({ width: 390, height: 844 });
  await checkAccessibilityAndOverflow(operatorPage, "04-operator-approved-mobile");
  await operatorContext.close();

  // 3. Supplier returns to verify approved status, relocation controls, and branch closure.
  const supplierContext2 = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const supplierPage2 = await supplierContext2.newPage();
  await supplierPage2.setExtraHTTPHeaders(app.headersFor(app.newIp()));
  await logIn(supplierPage2, supplier.email);
  await supplierPage2.goto(`${app.baseURL}/supplier/${orgId}/operating-locations`);
  await expect(supplierPage2.getByText("Verified and approved")).toBeVisible();
  await expect(supplierPage2.getByRole("button", { name: "Correct details" })).toBeVisible();
  await expect(supplierPage2.getByRole("button", { name: "Declare relocation" })).toBeVisible();
  await supplierPage2.getByRole("button", { name: "Close branch" }).click();
  await supplierPage2.getByLabel(/Reason for closing this operating branch/i).fill("Seasonal closure test");
  await checkAccessibilityAndOverflow(supplierPage2, "05-supplier-approved-and-close-desktop");
  await supplierPage2.getByRole("button", { name: "Confirm branch closure" }).click();
  await expect(supplierPage2.getByText(/Operating branch closed/i)).toBeVisible();
  await supplierContext2.close();
});
