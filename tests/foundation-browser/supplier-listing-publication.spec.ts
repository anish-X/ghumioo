import AxeBuilder from "@axe-core/playwright";
import { copyFile, mkdir, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { blankApplication } from "../../src/features/supplier-onboarding/application";
import { fixturePassword, startFoundation } from "../support/foundation";

async function signIn(page: Page, baseURL: string, email: string, next: string) {
  await page.goto(`${baseURL}/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(fixturePassword);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

test("a supplier publishes a stay and a ticket through the shared review queue", async ({ browser }, testInfo) => {
  test.setTimeout(150_000);
  const run = randomUUID().slice(0, 8);
  const photo = `/images/supplier-listings/local-${run}.webp`;
  const date = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
  const next = new Date(Date.now() + 4 * 86_400_000).toISOString().slice(0, 10);
  const later = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
  const previous = process.env.GHUMIOO_SUPPLIER_LISTINGS_ENABLED;
  process.env.GHUMIOO_SUPPLIER_LISTINGS_ENABLED = "true";
  await mkdir("public/images/supplier-listings", { recursive: true });
  await copyFile("src/data/fixtures/listings/bhaktapur-pottery.webp", `public${photo}`);
  let app: Awaited<ReturnType<typeof startFoundation>> | undefined;
  try {
    app = await startFoundation(3239, true);
    const { baseURL } = app;
    const owner = await app.provision();
    const operator = await app.provision();
    await app.admin.query('INSERT INTO platform_administrator (user_id) SELECT id FROM "user" WHERE email = $1', [operator.email]);
    const { rows: [fixture] } = await app.admin.query<{ id: string }>(`
      WITH owner_account AS (SELECT id FROM "user" WHERE email = $1),
      org AS (INSERT INTO organization (type, display_name) VALUES ('supplier', 'Supplier test business') RETURNING id),
      member AS (INSERT INTO organization_membership (organization_id, user_id, role)
        SELECT org.id, owner_account.id, 'owner' FROM org, owner_account),
      profile AS (INSERT INTO supplier_profile (organization_id, business_name, verification_status, eligibility_status)
        SELECT id, 'Supplier test business', 'verified', 'eligible' FROM org RETURNING organization_id),
      application AS (INSERT INTO supplier_application (applicant_id, status, organization_id)
        SELECT owner_account.id, 'approved', profile.organization_id FROM owner_account, profile RETURNING id, organization_id),
      revision AS (INSERT INTO supplier_application_revision (application_id, revision, business_name, content)
        SELECT id, 1, 'Supplier test business', $2 FROM application RETURNING application_id),
      scope AS (INSERT INTO supplier_application_scope (application_id, revision, kind, value)
        SELECT application_id, 1, kind, value FROM revision CROSS JOIN
          (VALUES ('category', 'hotels-stays'), ('category', 'attraction-tickets'),
                  ('destination', 'kathmandu'), ('destination', 'pokhara')) AS scope_values(kind, value))
      SELECT organization_id AS id FROM application
    `, [owner.email, { ...blankApplication(), profiles: [
      { category: "hotels-stays", destinations: ["kathmandu"], coverage: "", attributes: {} },
      { category: "attraction-tickets", destinations: ["pokhara"], coverage: "", attributes: {} },
    ] }]);
    if (!fixture) throw new Error("The supplier fixture is missing.");
    const supplierContext = await browser.newContext({ extraHTTPHeaders: app.headersFor(app.newIp()) });
    const operatorContext = await browser.newContext({ extraHTTPHeaders: app.headersFor(app.newIp()) });
    const publicContext = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    try {
      const supplier = await supplierContext.newPage();
      const reviewer = await operatorContext.newPage();
      const traveller = await publicContext.newPage();
      const workspace = `/supplier/${fixture.id}`;
      const drafts = `${workspace}/listings`;
      await signIn(supplier, app.baseURL, owner.email, workspace);
      await supplier.getByRole("link", { name: "Manage listing drafts" }).click();
      await expect(supplier.getByRole("navigation", { name: "Approved listing categories" }).getByRole("link")).toHaveCount(2);
      expect((await supplierContext.request.get(`${app.baseURL}${drafts}?category=wildlife`)).status()).toBe(404);
      expect((await supplierContext.request.get(app.baseURL + "/operations/foundation/tour-listings")).status()).toBe(404);
      await signIn(reviewer, app.baseURL, operator.email, "/operations/foundation");
      await reviewer.getByRole("link", { name: "Review supplier listings" }).click();
      expect((await operatorContext.request.get(app.baseURL + drafts)).status()).toBe(404);

      const cases = [
        {
          category: "hotels-stays", label: "Hotels & Stays", title: `Courtyard room ${run}`, destination: "kathmandu",
          dateLabel: "Available nights", terms: "Cancellation and stay terms",
          fields: { property: "Courtyard House", beds: "One double bed", rooms: "2", occupancy: "2",
            start: "14:00", end: "11:00", cancellation: "Contact the host before changing dates." },
          choices: { propertyType: "hotel", roomType: "double-room", meals: "none" },
          matching: `fromDate=${date}&toDate=${next}&adults=2&rooms=1`, unavailable: `fromDate=${date}&toDate=${later}`,
        },
        {
          category: "attraction-tickets", label: "Attraction Tickets", title: `Heritage museum admission ${run}`, destination: "pokhara",
          dateLabel: "Admission dates", terms: "Entry requirements",
          fields: { venue: "Heritage Museum", admission: "Adult day admission", start: "10:00", quantity: "6", entry: "Check in at the main entrance." },
          choices: {},
          matching: `date=${date}&quantity=6`, unavailable: `date=${date}&quantity=7`,
        },
      ];
      for (const offer of cases) {
        await supplier.getByRole("navigation", { name: "Approved listing categories" }).getByRole("link", { name: offer.label }).click();
        await expect(supplier).toHaveURL(`${app.baseURL}${drafts}?category=${offer.category}`);
        await expect(supplier.getByRole("button", { name: "Save draft" })).toBeEnabled();
        const editorAxe = await new AxeBuilder({ page: supplier }).include('section[aria-labelledby="edit-listing"]')
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
        expect(editorAxe.violations).toEqual([]);
        await supplier.getByLabel("Listing title").fill(offer.title);
        const destinations = supplier.getByLabel("Destination", { exact: true });
        await expect(destinations.locator("option")).toHaveCount(2);
        await destinations.selectOption(offer.destination);
        await supplier.getByRole("button", { name: "Save draft" }).click();
        await expect(supplier.getByText("Draft saved.", { exact: true })).toBeVisible();
        const id = new URL(supplier.url()).searchParams.get("edit");
        expect(id).toBeTruthy();
        await supplier.getByRole("region", { name: "Saved drafts" }).getByRole("link", { name: offer.title }).click();
        await expect(supplier.getByText("Draft saved.", { exact: true })).toHaveCount(0);
        const detail = `/listings/supplier-listing-${id}/${offer.title.toLowerCase().replaceAll(" ", "-")}`;
        expect((await publicContext.request.get(app.baseURL + detail)).status()).toBe(404);
        await supplier.getByRole("button", { name: "Submit saved draft for review" }).click();
        await expect(supplier.getByText("Complete the required service details, price, dates and images before submitting.")).toBeVisible();
        for (const [field, value] of Object.entries(offer.fields)) await supplier.locator(`[name="${field}"]`).fill(value);
        for (const [field, value] of Object.entries(offer.choices)) await supplier.locator(`[name="${field}"]`).selectOption(value);
        await supplier.getByLabel("Description", { exact: true }).fill("Synthetic listing for local workflow verification.");
        await supplier.getByLabel(/Price per/).fill("1500");
        await supplier.getByLabel(new RegExp(offer.dateLabel)).fill(date);
        await supplier.getByLabel("Image 1 path").fill(photo);
        await supplier.getByLabel("Image 1 description").fill("Local test photograph");
        await supplier.getByRole("button", { name: "Save draft" }).click();
        await expect(supplier.getByText("Draft saved.", { exact: true })).toBeVisible();
        await supplier.getByRole("button", { name: "Submit saved draft for review" }).click();
        await expect(supplier.getByText("Awaiting review · Version 2")).toBeVisible();
        expect((await publicContext.request.get(app.baseURL + detail)).status()).toBe(404);
        await reviewer.getByRole("navigation", { name: "Listing review categories" }).getByRole("link", { name: offer.label }).click();
        await reviewer.getByRole("link", { name: new RegExp(offer.title) }).click();
        await expect(reviewer.getByText(offer.terms, { exact: true })).toBeVisible();
        if (offer.category === "attraction-tickets") {
          await reviewer.getByLabel("Feedback for the supplier").fill("Clarify the entrance instructions.");
          await reviewer.getByRole("button", { name: "Return for changes" }).click();
          await expect(reviewer.getByRole("link", { name: new RegExp(offer.title) })).toHaveCount(0);
          expect((await publicContext.request.get(baseURL + detail)).status()).toBe(404);
          const globalSearch = `/search?q=${encodeURIComponent(offer.title)}`;
          await traveller.goto(baseURL + globalSearch);
          await expect(traveller.getByRole("link", { name: new RegExp(offer.title) })).toHaveCount(0);
          await supplier.reload();
          await expect(supplier.getByText("Changes requested · Version 2")).toBeVisible();
          await supplier.getByRole("region", { name: "Edit listing draft" }).locator('textarea[name="description"]')
            .fill("Synthetic admission fixture with a staffed main entrance.");
          await supplier.getByRole("button", { name: "Save draft" }).click();
          await expect(supplier.getByText("Draft saved.", { exact: true })).toBeVisible();
          await supplier.getByRole("button", { name: "Submit saved draft for review" }).click();
          await expect(supplier.getByText("Awaiting review · Version 3")).toBeVisible();
          await reviewer.reload();
          await reviewer.getByRole("link", { name: new RegExp(offer.title) }).click();
        }
        await reviewer.getByRole("button", { name: "Approve and publish" }).click();
        await expect(reviewer.getByRole("button", { name: "Withdraw listing" })).toBeVisible();

        const route = `${app.baseURL}/categories/${offer.category}`;
        await traveller.goto(route);
        await expect(traveller.getByText("The other collections on this page show sample listings.")).toBeVisible();
        const card = traveller.getByRole("link", { name: new RegExp(offer.title) });
        await expect(card).toHaveAttribute("href", detail);
        const supplierSection = traveller.getByRole("region", { name: "Supplier listings" });
        await supplierSection.screenshot({ path: testInfo.outputPath(`${offer.category}-landing-390.png`) });
        await card.focus();
        await expect(card).toBeFocused();
        await card.tap();
        await expect(traveller.getByRole("heading", { name: offer.title })).toBeVisible();
        await expect(traveller.getByText(offer.terms, { exact: true })).toBeVisible();
        await expect(traveller.getByText("Online booking is currently unavailable.")).toBeVisible();
        const detailAxe = await new AxeBuilder({ page: traveller }).include('[data-page="supplier-listing-detail"]')
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
        expect(detailAxe.violations).toEqual([]);
        for (const viewport of [{ width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1440, height: 900 }]) {
          await traveller.setViewportSize(viewport);
          await traveller.reload();
          const image = traveller.getByRole("img", { name: "Local test photograph" });
          await expect(image).toBeVisible();
          await image.evaluate((img: HTMLImageElement) => img.decode());
          expect(await traveller.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
          await traveller.screenshot({ path: testInfo.outputPath(`${offer.category}-${viewport.width}.png`), fullPage: true });
        }
        await traveller.setViewportSize({ width: 390, height: 844 });
        const results = `${route}/search?destination=${offer.destination}&q=${encodeURIComponent(offer.title)}`;
        await traveller.goto(`${results}&${offer.matching}`);
        await expect(card).toHaveAttribute("href", detail);
        await expect(traveller.getByRole("heading", { name: "Sample listings" })).toBeVisible();
        await traveller.goto(`${results}&${offer.unavailable}`);
        await expect(card).toHaveCount(0);
        await traveller.goto(`${app.baseURL}/search?q=${encodeURIComponent(offer.title)}`);
        await expect(card).toHaveAttribute("href", detail);
        expect((await publicContext.request.get(`${app.baseURL}/listings/supplier-listing-${id}/stale-slug`, { maxRedirects: 0 })).status()).toBe(308);

        const destination = `/destinations/${offer.destination}`;
        await traveller.goto(`${baseURL}/destinations/bhaktapur?q=${encodeURIComponent(offer.title)}`);
        await expect(card).toHaveCount(0);
        await traveller.goto(baseURL + destination);
        const destinationListings = traveller.getByRole("region", { name: "Supplier listings" });
        await expect(destinationListings.getByRole("link", { name: new RegExp(offer.title) })).toHaveAttribute("href", detail);
        await expect(traveller.getByText("Sample listings", { exact: true })).toBeVisible();
        await destinationListings.getByRole("link", { name: new RegExp(offer.title) }).focus();
        await expect(destinationListings.getByRole("link", { name: new RegExp(offer.title) })).toBeFocused();
        expect(await traveller.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
        if (offer.category === "hotels-stays") {
          const result = await new AxeBuilder({ page: traveller }).include('[aria-labelledby="destination-suppliers"]')
            .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
          expect(result.violations).toEqual([]);
          await destinationListings.screenshot({ path: testInfo.outputPath("destination-supplier-390.png") });
        }
        await destinationListings.getByRole("link", { name: new RegExp(offer.title) }).tap();
        await expect(traveller).toHaveURL(baseURL + detail);

        const discovery = [route, results, `/search?q=${encodeURIComponent(offer.title)}`, destination];
        async function expectHidden() {
          expect((await publicContext.request.get(baseURL + detail)).status()).toBe(404);
          for (const path of discovery) {
            await traveller.goto(new URL(path, route).href);
            await expect(card).toHaveCount(0);
          }
        }
        if (offer.category === "hotels-stays") {
          process.env.GHUMIOO_SUPPLIER_LISTINGS_ENABLED = "false";
          await app.restart();
          await expectHidden();
          process.env.GHUMIOO_SUPPLIER_LISTINGS_ENABLED = "true";
          await app.restart();
          await traveller.goto(route);
          await expect(card).toHaveAttribute("href", detail);

          await app.admin.query("UPDATE organization SET status = 'suspended' WHERE id = $1", [fixture.id]);
          try {
            await expectHidden();
          } finally {
            await app.admin.query("UPDATE organization SET status = 'active' WHERE id = $1", [fixture.id]);
          }
        }
        await reviewer.getByRole("button", { name: "Withdraw listing" }).click();
        await expect(reviewer.getByRole("link", { name: new RegExp(offer.title) })).toHaveCount(0);
        await expectHidden();
        await reviewer.getByRole("link", { name: "Listing history" }).click();
        await reviewer.getByRole("link", { name: new RegExp(`${offer.title}.*Withdrawn`) }).click();
        await expect(reviewer.getByRole("heading", { name: offer.title })).toBeVisible();
        await expect(reviewer.getByRole("button", { name: "Approve and publish" })).toHaveCount(0);
        await reviewer.getByRole("link", { name: "Current listings" }).click();
      }
    } finally {
      await app.admin.query(`UPDATE supplier_tour_revision SET state = 'withdrawn'
        WHERE listing_id IN (SELECT id FROM supplier_listing WHERE organization_id = $1)
        AND state IN ('submitted', 'published')`, [fixture.id]);
      await Promise.all([supplierContext.close(), operatorContext.close(), publicContext.close()]);
    }
  } finally {
    await app?.close();
    await rm(`public${photo}`, { force: true });
    if (previous === undefined) delete process.env.GHUMIOO_SUPPLIER_LISTINGS_ENABLED;
    else process.env.GHUMIOO_SUPPLIER_LISTINGS_ENABLED = previous;
  }
});
