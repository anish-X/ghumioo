import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { copyFile, mkdir, rm } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test, type Page } from "@playwright/test";
import { fixturePassword, startFoundation } from "../support/foundation";
import { approveFixtureSupplier, fixtureUserId } from "../support/opportunities";
import { enrollOperatorApp } from "../support/operator-totp-browser";
import { supplierCatalogueIdentity } from "@/features/listings/supplier-listing";
import { supplierTourContent } from "@/features/listings/supplier-tour";
import { packageConsentNotice, packageOpportunityPolicy } from "@/features/opportunities/contract";
import { realWorldPackageMatchingPolicy } from "@/features/geographic-matching/policy";
import { newRequestPath, publicPlanHref } from "@/features/travel-requests/planning";
import { quotationPath } from "@/features/quotations/contract";

async function choosePlace(page: Page, label: string, name: string) {
  const field = page.getByRole("combobox", { name: label, exact: true });
  await field.click();
  await field.fill(name);
  await field.press("ArrowDown");
  await field.press("Enter");
  await expect(field).toHaveValue(name);
}

test("a moderated Tour leads to anonymous quotations and isolates the replacement revision", async ({ browser }, testInfo) => {
  test.setTimeout(150_000);
  const flags = { GHUMIOO_REAL_WORLD_MATCHING_TEST: "automatic", GHUMIOO_SUPPLIER_LISTINGS_ENABLED: "true" };
  const previous = Object.fromEntries(Object.keys(flags).map(key => [key, process.env[key]]));
  const photo = `/images/supplier-tours/catalogue-inquiry-${randomUUID()}.webp`;
  await mkdir("public/images/supplier-tours", { recursive: true });
  await copyFile("src/data/fixtures/listings/bhaktapur-pottery.webp", `public${photo}`);
  let app: Awaited<ReturnType<typeof startFoundation>> | undefined;
  try {
    Object.assign(process.env, flags);
    app = await startFoundation(3292, true, true, false, true, true, {
      hostname: "localhost", platformFixtures: false, operatorTotp: true,
    }).finally(() => {
      for (const [key, value] of Object.entries(previous)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    });
    const foundation = app;
    const [traveller, supplier, agency, moderator] = await Promise.all([app.provision(), app.provision(), app.provision(), app.provision()]);
    const user = await fixtureUserId(app.admin, traveller.email);
    const owner = await fixtureUserId(app.admin, supplier.email);
    const providerOwner = await fixtureUserId(app.admin, agency.email);
    const reviewer = await fixtureUserId(app.admin, moderator.email);
    const business = `Synthetic catalogue tour provider ${randomUUID().slice(0, 8)}`;
    const providerName = `Synthetic anonymous provider ${randomUUID().slice(0, 8)}`;
    const organization = await approveFixtureSupplier(app.admin, owner, business, [{ category: "tours-experiences", destinations: ["pokhara"] }]);
    const provider = await approveFixtureSupplier(app.admin, providerOwner, providerName, [{ category: "tours-experiences", destinations: ["kathmandu", "pokhara"] }]);
    const listing = randomUUID();
    const title = `Synthetic Pokhara cultural walk ${listing.slice(0, 8)}`;
    const date = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    const content = supplierTourContent.parse({ title, destination: "pokhara", description: "Local synthetic Tour fixture",
      priceNpr: 1500, activity: "scenic", dates: [date], photos: [{ src: photo, alt: "Synthetic tour fixture photograph" }],
      durationMinutes: 120, maxGuests: 8, meetingPoint: "Public visitor desk", itinerary: "Guided walk",
      inclusions: "Local guide", exclusions: "Meals" });
    // Seed a submitted listing and a qualified provider in the disposable database.
    const fixture = await app.admin.connect();
    try {
      await fixture.query("BEGIN");
      await fixture.query(`INSERT INTO supplier_listing (id,organization_id,category_id,content) VALUES ($1,$2,'tours-experiences',$3)`, [listing, organization, content]);
      await fixture.query(`INSERT INTO supplier_tour_revision(listing_id,version,application_id,application_version,content,state)
        SELECT $1,1,id,version,$2,'submitted' FROM supplier_application WHERE organization_id=$3`, [listing, content, organization]);
      await fixture.query(`UPDATE geographic_place SET retired_at=clock_timestamp()
        WHERE place_key IN ('pokhara','kathmandu') AND verified_at IS NOT NULL AND retired_at IS NULL`);
      await fixture.query(`INSERT INTO geographic_place
        (place_key,revision,locality,district,province,latitude,longitude,precision_metres,provenance,verification_status,is_broad_centroid,accuracy_basis,verified_at)
        SELECT seed.place_key,COALESCE((SELECT max(revision) FROM geographic_place p WHERE p.place_key=seed.place_key),0)+1,
          seed.locality,seed.district,seed.province,seed.latitude,seed.longitude,100,'geonames-cc-by-4','verified',false,'operator_field_verification',clock_timestamp()
        FROM (VALUES ('pokhara','Pokhara','Kaski','Gandaki',28.26689,83.96851),
          ('kathmandu','Kathmandu','Kathmandu','Bagmati',27.7172,85.324)) AS seed(place_key,locality,district,province,latitude,longitude)`);
      await fixture.query("INSERT INTO platform_administrator (user_id) VALUES ($1)", [reviewer]);
      await fixture.query(`INSERT INTO geographic_location_operator (user_id,auth_generation)
        SELECT id,decision_auth_generation FROM "user" WHERE id=$1`, [reviewer]);
      await fixture.query(`INSERT INTO consumer_package_provider (organization_id,application_id,application_revision,categories,approved_by)
        SELECT $1,id,revision,ARRAY['tours-experiences'],$2 FROM supplier_application WHERE organization_id=$1`, [provider, reviewer]);
      const { rows: [branch] } = await fixture.query<{ id: string }>(`INSERT INTO supplier_operating_location
        (organization_id,revision,place_key,place_revision,branch_name,business_address,latitude,longitude,coordinate_precision_metres,
         coordinate_source,location_provenance,status,submitted_by,submitted_at,created_by)
        SELECT $1,1,place_key,revision,'Synthetic branch','Synthetic office',latitude,longitude,15,'map_selection',
          'supplier-submitted-reviewed','submitted',$2,clock_timestamp(),$2
        FROM geographic_place WHERE place_key='kathmandu' AND retired_at IS NULL AND verified_at IS NOT NULL RETURNING id`, [provider, providerOwner]);
      if (!branch) throw new Error("The synthetic provider branch was not created.");
      await fixture.query(`INSERT INTO supplier_operating_scope (location_id,category_id,locality_keys,unit_capacity,party_capacity,approved_at)
        VALUES ($1,'tours-experiences',ARRAY['kathmandu','pokhara'],8,8,clock_timestamp())`, [branch.id]);
      await fixture.query(`UPDATE supplier_operating_location SET status='approved',approved_at=clock_timestamp(),
        reviewed_by=$2,reviewed_at=clock_timestamp() WHERE id=$1`, [branch.id, reviewer]);
      await fixture.query("COMMIT");
    } catch (error) {
      await fixture.query("ROLLBACK");
      throw error;
    } finally { fixture.release(); }

    const canonical = supplierCatalogueIdentity("tours-experiences", listing, title);
    const detail = `/listings/${canonical.id}/${canonical.slug}`;
    const plan = publicPlanHref(newRequestPath, { destination: "pokhara", service: "tours-experiences" });
    expect((await fetch(app.baseURL + detail)).status).toBe(404);
    const staff = await browser.newContext({ extraHTTPHeaders: app.headersFor(app.newIp()) });
    try {
      const cookie = moderator.session.get("cookie")!;
      const split = cookie.indexOf("=");
      await staff.addCookies([{ url: app.baseURL, name: cookie.slice(0, split), value: cookie.slice(split + 1) }]);
      const review = await staff.newPage();
      await review.goto(`${app.baseURL}/account/security?operator=1&next=%2Foperations%2Ffoundation%2Ftour-listings`);
      const authenticator = await enrollOperatorApp(review, moderator.email);
      await authenticator.verify();
      await expect(review).toHaveURL(/\/operations\/foundation\/tour-listings$/);
      await review.getByRole("link", { name: new RegExp(title) }).click();
      await review.getByRole("button", { name: "Approve and publish" }).click();
      await expect(review.getByRole("button", { name: "Withdraw listing" })).toBeVisible();
    } finally { await staff.close(); }
    const context = await browser.newContext({ ...devices["iPhone 13"], deviceScaleFactor: 1, reducedMotion: "reduce", extraHTTPHeaders: app.headersFor(app.newIp()) });
    try {
      const page = await context.newPage();
      async function capture(stage: string) {
        for (const viewport of [{ width: 1440, height: 900 }, { width: 768, height: 1024 }, { width: 390, height: 844 }]) {
          await page.setViewportSize(viewport);
          await page.evaluate(() => document.fonts.ready);
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
          const audit = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
          expect(audit.violations.map(({ id }) => id)).toEqual([]);
          await page.screenshot({ path: `${process.env.GHUMIOO_QA_EVIDENCE ?? testInfo.outputPath("tours-consent")}/${stage}-${viewport.width}.png`, fullPage: true, animations: "disabled" });
        }
      }
      await page.goto(app.baseURL + "/categories/tours-experiences");
      const card = page.getByRole("link", { name: new RegExp(title) });
      await expect(card).toHaveAttribute("href", detail);
      await card.tap();
      await expect(page).toHaveURL(app.baseURL + detail);
      await expect(page.getByRole("heading", { name: title })).toBeVisible();
      await expect(page.getByText("Online booking is currently unavailable.")).toBeVisible();
      const inquiry = page.getByRole("link", { name: "Plan a tour inquiry" });
      await expect(inquiry).toHaveAttribute("href", plan);
      await capture("tour-inquiry-detail");
      await inquiry.focus();
      await expect(inquiry).toBeFocused();
      await inquiry.tap();
      await expect(page).toHaveURL(/\/login\?next=/);
      expect(new URL(page.url()).searchParams.get("next")).toBe(plan);
      await page.getByLabel("Email address").fill(traveller.email);
      await page.getByLabel("Password", { exact: true }).fill(fixturePassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await expect(page).toHaveURL(app.baseURL + plan);
      await expect(page.getByRole("heading", { name: "Start a private trip plan" })).toBeVisible();
      await expect(page.getByText("Planning for Pokhara", { exact: false })).toBeVisible();
      expect((await app.admin.query("SELECT 1 FROM travel_request WHERE customer_id=$1", [user])).rowCount).toBe(0);
      await page.getByRole("button", { name: "Create private draft" }).tap();
      await expect(page).toHaveURL(/\/account\/travel-requests\/[\da-f-]+\/edit$/);
      const request = new URL(page.url()).pathname.split("/")[3];
      const state = async () => (await foundation.admin.query(`SELECT q.status,q.revision,q.source,q.source_listing_id,r.destination_id,r.starting_location_id,r.budget_minor
        FROM travel_request q JOIN travel_request_revision r ON (r.request_id,r.revision)=(q.id,q.revision) WHERE q.id=$1`, [request])).rows[0];
      const consents = async () => (await foundation.admin.query(`SELECT revision,policy_version,granted_by,granted_at FROM travel_opportunity_consent WHERE request_id=$1 ORDER BY revision`, [request])).rows;
      const jobs = async () => (await foundation.admin.query(`SELECT request_revision,policy,consent_policy,anchor_key FROM geographic_match_job WHERE request_id=$1 ORDER BY request_revision`, [request])).rows;
      async function quoteRevision(revision: number, total: string) {
        // Run the same matcher as the disposable integration suite with runtime credentials only.
        execFileSync(process.execPath, ["--import", "./scripts/register-ts-alias.mjs", "--input-type=module", "-e", `
          import { database } from '@/server/database/connection';
          import { realWorldMatchingMode } from '@/server/geographic-matching/policy';
          import { runGeographicMatch } from '@/server/geographic-matching/matcher';
          if (realWorldMatchingMode() !== 'automatic') throw new Error('Use the disposable automatic matching profile.');
          try { for (let pass = 0; pass < 20 && await runGeographicMatch(); pass++) {} }
          finally { await database().end(); }
        `], { env: { ...foundation.env, ...flags, NODE_ENV: "test" }, timeout: 30_000, stdio: "pipe" });
        const { rows: grants } = await foundation.admin.query<{ id: string; organization_id: string }>(
          "SELECT id,organization_id FROM supplier_opportunity WHERE request_id=$1 AND revision=$2", [request, revision]);
        expect(grants).toEqual([{ id: expect.any(String), organization_id: provider }]);
        const url = foundation.baseURL + quotationPath(provider, grants[0]!.id);
        const portal = await browser.newContext();
        try {
          const cookie = agency.session.get("cookie")!;
          const split = cookie.indexOf("=");
          await portal.addCookies([{ url: foundation.baseURL, name: cookie.slice(0, split), value: cookie.slice(split + 1) }]);
          const quote = await portal.newPage();
          await quote.goto(url);
          await quote.getByRole("button", { name: "Create package draft" }).click();
          await quote.getByLabel("Complete package total (NPR)").fill(total);
          await quote.getByRole("combobox", { name: /Availability for/ }).selectOption("conditional");
          await quote.getByRole("button", { name: "Review quotation" }).click();
          await quote.getByRole("checkbox", { name: /covers every service/ }).check();
          await quote.getByRole("button", { name: "Submit package quotation" }).click();
          await expect(quote.getByText("Published anonymously")).toBeVisible();
        } finally { await portal.close(); }
        return url;
      }
      await expect(page.getByRole("button", { name: "Tours & Experiences", exact: true })).toHaveAttribute("aria-pressed", "true");
      expect(await state()).toMatchObject({ status: "draft", source: "planner", source_listing_id: null, destination_id: "pokhara", starting_location_id: null, budget_minor: null });
      expect(await consents()).toEqual([]);
      expect(await jobs()).toEqual([]);
      const proceed = page.getByRole("button", { name: "Save and continue", exact: true });
      await proceed.tap();
      await expect(page.getByRole("heading", { name: "Requirements", exact: true })).toBeFocused();
      await choosePlace(page, "Tour meeting location", "Pokhara");
      await page.getByRole("combobox", { name: "Service dates", exact: true }).selectOption("flexible");
      await page.getByLabel("Service notes (optional)").fill("Synthetic private service note");
      await proceed.tap();
      await expect(page.getByRole("heading", { name: "Trip details", exact: true })).toBeFocused();
      await expect(page.getByRole("combobox", { name: "Primary destination", exact: true })).toHaveValue("Pokhara");
      await page.getByLabel("Duration (days)").fill("2");
      await page.getByLabel("Adults", { exact: true }).fill("2");
      await proceed.tap();
      await expect(page.getByText("Choose or enter your starting location.", { exact: true })).toBeVisible();
      expect(await consents()).toEqual([]);
      await choosePlace(page, "Starting location", "Kathmandu");
      await page.getByLabel("Total trip budget (NPR)").fill("6000");
      await proceed.tap();
      await expect(page.getByRole("heading", { name: "Review and submit", exact: true })).toBeFocused();
      const submit = page.getByRole("button", { name: "Submit and share quote request" });
      await expect(submit).toBeEnabled();
      await expect(page.getByText(packageConsentNotice, { exact: false })).toBeVisible();
      await expect(page.getByText(/Contacts, exact addresses, private notes and budgets stay private/)).toBeVisible();
      expect(await consents()).toEqual([]);
      await capture("tours-consent");
      await submit.focus();
      await expect(submit).toBeFocused();
      await submit.tap();
      await expect(page.getByRole("heading", { name: "Request submitted" })).toBeVisible();
      const first = await state();
      const original = await consents();
      expect(original).toEqual([{ revision: first.revision, policy_version: packageOpportunityPolicy, granted_by: user, granted_at: expect.any(Date) }]);
      expect(await jobs()).toEqual([{ request_revision: first.revision, policy: realWorldPackageMatchingPolicy, consent_policy: packageOpportunityPolicy, anchor_key: "kathmandu" }]);
      const requestPage = page.url();
      const oldQuote = await quoteRevision(first.revision, "3100");
      await page.getByRole("link", { name: "Compare package quotations" }).tap();
      await expect(page.getByRole("heading", { name: "1 current package offer" })).toBeVisible();
      const currentOffers = page.getByRole("region", { name: /current package offer/ });
      await expect(currentOffers).toContainText("3,100");
      const comparisonPage = page.url();
      expect(await page.content()).not.toContain(providerName);
      expect(await page.content()).not.toContain(agency.email);
      await page.goto(requestPage);

      await page.getByRole("button", { name: "Edit travel request" }).tap();
      await page.getByRole("button", { name: "Create replacement draft" }).tap();
      await expect(page).toHaveURL(/\/revision$/);
      await expect(page.getByRole("heading", { name: "Edit replacement request" })).toBeVisible();
      await proceed.tap();
      await expect(page.getByRole("heading", { name: "Requirements", exact: true })).toBeFocused();
      await proceed.tap();
      await expect(page.getByRole("heading", { name: "Trip details", exact: true })).toBeFocused();
      await page.getByLabel("Adults", { exact: true }).fill("3");
      await proceed.tap();
      await expect(page.getByRole("heading", { name: "Review and submit", exact: true })).toBeFocused();
      await expect(page.getByText(packageConsentNotice, { exact: false })).toBeVisible();
      expect(await state()).toMatchObject({ revision: first.revision, status: "submitted" });
      expect(await consents()).toEqual(original);
      const draftPage = page.url();
      await page.goto(comparisonPage);
      await expect(currentOffers).toContainText("3,100");
      await page.goto(draftPage);
      await capture("tours-replacement-consent");
      await page.getByRole("button", { name: "Submit and share replacement" }).tap();
      await expect(page.getByRole("dialog")).toContainText("gives fresh sharing consent for the new request");
      expect(await consents()).toEqual(original);
      await page.getByRole("button", { name: "Replace and share request" }).tap();
      await expect(page.getByRole("heading", { name: "Request submitted" })).toBeVisible();
      const second = await state();
      expect(second.revision).toBeGreaterThan(first.revision);
      const updated = await consents();
      expect(updated).toEqual([...original, { revision: second.revision, policy_version: packageOpportunityPolicy, granted_by: user, granted_at: expect.any(Date) }]);
      expect(+updated[1].granted_at).toBeGreaterThan(+original[0].granted_at);
      expect(await jobs()).toEqual([first.revision, second.revision].map(request_revision => ({ request_revision, policy: realWorldPackageMatchingPolicy, consent_policy: packageOpportunityPolicy, anchor_key: "kathmandu" })));
      await page.getByRole("link", { name: "Compare package quotations" }).tap();
      await expect(page.getByRole("heading", { name: "Compare package quotations" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "0 current package offers" })).toBeVisible();
      await expect(currentOffers).not.toContainText("3,100");
      expect((await fetch(oldQuote, { headers: agency.session, redirect: "manual" })).status).toBe(404);
      await quoteRevision(second.revision, "3900");
      await page.reload();
      await expect(currentOffers).toContainText("3,900");
      await expect(currentOffers).not.toContainText("3,100");
      expect(await page.content()).not.toContain(providerName);
    } finally { await context.close(); }
  } finally {
    await app?.close();
    await rm(`public${photo}`, { force: true });
  }
});
