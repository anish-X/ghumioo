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

test("one submitted tour is published as the approved version and can be withdrawn", async ({ browser }, testInfo) => {
  test.setTimeout(90_000);
  const name = `Lakeside herb walk ${randomUUID().slice(0, 8)}`;
  const photo = `/images/supplier-tours/local-${randomUUID()}.webp`;
  const previous = process.env.GHUMIOO_SUPPLIER_TOURS_ENABLED;
  process.env.GHUMIOO_SUPPLIER_TOURS_ENABLED = "true";
  await mkdir("public/images/supplier-tours", { recursive: true });
  await copyFile("src/data/fixtures/listings/bhaktapur-pottery.webp", `public${photo}`);
  let app: Awaited<ReturnType<typeof startFoundation>> | undefined;
  try {
    app = await startFoundation(3239, true);
    const owner = await app.provision();
    const operator = await app.provision();
    await app.admin.query('INSERT INTO platform_administrator (user_id) SELECT id FROM "user" WHERE email = $1', [operator.email]);
    const { rows: [fixture] } = await app.admin.query<{ id: string }>(`
      WITH owner_account AS (SELECT id FROM "user" WHERE email = $1),
      org AS (INSERT INTO organization (type, display_name) VALUES ('supplier', 'Test Lakeside Tours') RETURNING id),
      member AS (INSERT INTO organization_membership (organization_id, user_id, role)
        SELECT org.id, owner_account.id, 'owner' FROM org, owner_account),
      profile AS (INSERT INTO supplier_profile (organization_id, business_name, verification_status, eligibility_status)
        SELECT id, 'Test Lakeside Tours', 'verified', 'eligible' FROM org RETURNING organization_id),
      application AS (INSERT INTO supplier_application (applicant_id, status, organization_id)
        SELECT owner_account.id, 'approved', profile.organization_id FROM owner_account, profile RETURNING id, organization_id),
      revision AS (INSERT INTO supplier_application_revision (application_id, revision, business_name, content)
        SELECT id, 1, 'Test Lakeside Tours', $2 FROM application RETURNING application_id),
      scope AS (INSERT INTO supplier_application_scope (application_id, revision, kind, value)
        SELECT application_id, 1, kind, value FROM revision CROSS JOIN
          (VALUES ('category', 'tours-experiences'), ('destination', 'pokhara')) AS scope_values(kind, value))
      SELECT organization_id AS id FROM application
    `, [owner.email, blankApplication()]);
    if (!fixture) throw new Error("The supplier fixture is missing.");
    const supplierContext = await browser.newContext({ extraHTTPHeaders: app.headersFor(app.newIp()) });
    const operatorContext = await browser.newContext({ extraHTTPHeaders: app.headersFor(app.newIp()) });
    const publicContext = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    try {
      const supplier = await supplierContext.newPage();
      await signIn(supplier, app.baseURL, owner.email, `/supplier/${fixture.id}`);
      await supplier.getByRole("link", { name: "Manage listing drafts" }).click();
      await supplier.getByLabel("Tour title").fill(name);
      await supplier.getByLabel("Destination", { exact: true }).selectOption("pokhara");
      await supplier.getByLabel("Duration in minutes").fill("90");
      await supplier.getByLabel("Maximum guests").fill("8");
      await supplier.getByLabel("Meeting point").fill("Lakeside information desk");
      await supplier.getByLabel("Itinerary").fill("Walk along the shore and identify local herbs with the guide.");
      await supplier.getByLabel("What’s included").fill("Local guide");
      await supplier.getByLabel("What’s excluded").fill("Lunch");
      await supplier.getByLabel("Description", { exact: true }).fill("A short guided walk by the lake.");
      await supplier.getByLabel("Price per guest in NPR").fill("1500");
      await supplier.getByLabel("Tour type").selectOption("scenic");
      const nextDate = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
      await supplier.getByLabel("Departure dates").fill(nextDate);
      await supplier.getByLabel("Image 1 path").fill(photo);
      await supplier.getByLabel("Image 1 description").fill("Fixture photograph for the local review");
      await supplier.getByRole("button", { name: "Save draft" }).click();
      await expect(supplier.getByText("Draft saved.", { exact: true })).toBeVisible();
      const id = new URL(supplier.url()).searchParams.get("edit");
      expect(id).toBeTruthy();
      const detail = `/listings/supplier-tour-${id}/${name.toLowerCase().replaceAll(" ", "-")}`;
      expect((await publicContext.request.get(app.baseURL + detail)).status()).toBe(404);
      await supplier.getByRole("button", { name: "Submit saved draft for review" }).click();
      await expect(supplier.getByText("Awaiting review · Version 1")).toBeVisible();
      expect((await publicContext.request.get(app.baseURL + detail)).status()).toBe(404);
      expect((await supplierContext.request.get(app.baseURL + "/operations/foundation/tour-listings")).status()).toBe(404);
      await expect(app.app.query("UPDATE supplier_tour_revision SET content = content WHERE listing_id = $1", [id]))
        .rejects.toMatchObject({ code: "42501" });

      await supplier.getByLabel("Price per guest in NPR").fill("1700");
      await supplier.getByRole("button", { name: "Save draft" }).click();
      await expect(supplier.getByText("Draft saved.", { exact: true })).toBeVisible();
      const reviewer = await operatorContext.newPage();
      await signIn(reviewer, app.baseURL, operator.email, "/operations/foundation");
      await reviewer.getByRole("link", { name: "Review tour listings" }).click();
      await reviewer.getByRole("link", { name: new RegExp(name) }).click();
      await expect(reviewer.getByText(/1,500/)).toBeVisible();
      await reviewer.getByRole("button", { name: "Approve and publish" }).click();
      await expect(reviewer.getByRole("button", { name: "Withdraw listing" })).toBeVisible();
      await expect.poll(() => reviewer.getByRole("img", { name: "Fixture photograph for the local review" })
        .evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
      await reviewer.screenshot({ path: testInfo.outputPath("operator-tour-review.png"), fullPage: true });

      const traveller = await publicContext.newPage();
      await traveller.goto(app.baseURL + "/categories/tours-experiences");
      const card = traveller.getByRole("link", { name: new RegExp(name) });
      await expect(card).toHaveAttribute("href", detail);
      await card.tap();
      await expect(traveller.getByRole("heading", { name })).toBeVisible();
      await expect(traveller.getByText(/1,500/)).toBeVisible();
      await expect(traveller.getByText("Lunch", { exact: true })).toBeVisible();
      await expect(traveller.getByText("Online booking is currently unavailable.")).toBeVisible();
      for (const viewport of [{ width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1440, height: 900 }]) {
        await traveller.setViewportSize(viewport);
        await expect.poll(() => traveller.getByRole("img", { name: "Fixture photograph for the local review" })
          .evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
        expect(await traveller.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
        await traveller.screenshot({ path: testInfo.outputPath(`published-tour-${viewport.width}.png`), fullPage: true });
      }
      await traveller.goto(`${app.baseURL}/categories/tours-experiences/search?q=${encodeURIComponent(name)}&date=${nextDate}`);
      await expect(traveller.getByRole("link", { name: new RegExp(name) })).toHaveAttribute("href", detail);
      await traveller.goto(`${app.baseURL}/search?q=${encodeURIComponent(name)}`);
      await expect(traveller.getByRole("link", { name: new RegExp(name) })).toHaveAttribute("href", detail);

      await reviewer.getByRole("button", { name: "Withdraw listing" }).click();
      await expect(reviewer.getByText("No listings are awaiting review or published.")).toBeVisible();
      expect((await publicContext.request.get(app.baseURL + detail)).status()).toBe(404);
    } finally {
      await Promise.all([supplierContext.close(), operatorContext.close(), publicContext.close()]);
    }
  } finally {
    await app?.close();
    await rm(`public${photo}`, { force: true });
    if (previous === undefined) delete process.env.GHUMIOO_SUPPLIER_TOURS_ENABLED;
    else process.env.GHUMIOO_SUPPLIER_TOURS_ENABLED = previous;
  }
});
