import { randomUUID } from "node:crypto";
import { copyFile, mkdir, rm } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test, type Page } from "@playwright/test";
import { fixturePassword, startFoundation } from "../support/foundation";
import { approveFixtureSupplier, fixtureUserId } from "../support/opportunities";
import { supplierCatalogueIdentity } from "@/features/listings/supplier-listing";
import { supplierTourContent } from "@/features/listings/supplier-tour";
import { packageConsentNotice, packageOpportunityPolicy } from "@/features/opportunities/contract";
import { realWorldPackageMatchingPolicy } from "@/features/geographic-matching/policy";
import { newRequestPath, publicPlanHref } from "@/features/travel-requests/planning";

async function choosePlace(page: Page, label: string, name: string) {
  const field = page.getByRole("combobox", { name: label, exact: true });
  await field.click();
  await field.fill(name);
  await field.press("ArrowDown");
  await field.press("Enter");
  await expect(field).toHaveValue(name);
}

test("a published Tour opens a private itinerary and replacement consent is recorded for the new revision", async ({ browser }, testInfo) => {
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
    const [traveller, supplier] = await Promise.all([app.provision(), app.provision()]);
    const user = await fixtureUserId(app.admin, traveller.email);
    const owner = await fixtureUserId(app.admin, supplier.email);
    const business = `Synthetic catalogue tour provider ${randomUUID().slice(0, 8)}`;
    const organization = await approveFixtureSupplier(app.admin, owner, business, [{ category: "tours-experiences", destinations: ["pokhara"] }]);
    const listing = randomUUID();
    const title = `Synthetic Pokhara cultural walk ${listing.slice(0, 8)}`;
    const date = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    const content = supplierTourContent.parse({ title, destination: "pokhara", description: "Local synthetic Tour fixture",
      priceNpr: 1500, activity: "scenic", dates: [date], photos: [{ src: photo, alt: "Synthetic tour fixture photograph" }],
      durationMinutes: 120, maxGuests: 8, meetingPoint: "Public visitor desk", itinerary: "Guided walk",
      inclusions: "Local guide", exclusions: "Meals" });
    // Catalogue moderation itself is covered by the publication and continuous integration suites.
    // Seed the approved publication shape for this traveller-side browser journey.
    const fixture = await app.admin.connect();
    try {
      await fixture.query("BEGIN");
      await fixture.query(`INSERT INTO supplier_listing (id,organization_id,category_id,content) VALUES ($1,$2,'tours-experiences',$3)`, [listing, organization, content]);
      await fixture.query(`INSERT INTO supplier_tour_revision(listing_id,version,application_id,application_version,content,state)
        SELECT $1,1,id,version,$2,'published' FROM supplier_application WHERE organization_id=$3`, [listing, content, organization]);
      await fixture.query(`UPDATE geographic_place SET retired_at=clock_timestamp()
        WHERE place_key IN ('pokhara','kathmandu') AND verified_at IS NOT NULL AND retired_at IS NULL`);
      await fixture.query(`INSERT INTO geographic_place
        (place_key,revision,locality,district,province,latitude,longitude,precision_metres,provenance,verification_status,is_broad_centroid,accuracy_basis,verified_at)
        SELECT seed.place_key,COALESCE((SELECT max(revision) FROM geographic_place p WHERE p.place_key=seed.place_key),0)+1,
          seed.locality,seed.district,seed.province,seed.latitude,seed.longitude,100,'geonames-cc-by-4','verified',false,'operator_field_verification',clock_timestamp()
        FROM (VALUES ('pokhara','Pokhara','Kaski','Gandaki',28.26689,83.96851),
          ('kathmandu','Kathmandu','Kathmandu','Bagmati',27.7172,85.324)) AS seed(place_key,locality,district,province,latitude,longitude)`);
      await fixture.query("COMMIT");
    } catch (error) {
      await fixture.query("ROLLBACK");
      throw error;
    } finally { fixture.release(); }

    const canonical = supplierCatalogueIdentity("tours-experiences", listing, title);
    const detail = `/listings/${canonical.id}/${canonical.slug}`;
    const plan = publicPlanHref(newRequestPath, { destination: "pokhara", service: "tours-experiences" });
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
      await expect(page.getByText(business)).toHaveCount(0);
    } finally { await context.close(); }
  } finally {
    await app?.close();
    await rm(`public${photo}`, { force: true });
  }
});
