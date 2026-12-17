import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { blankApplication } from "../../src/features/supplier-onboarding/application";
import { fixturePassword, startFoundation } from "../support/foundation";

test("approved tour suppliers can create and edit private drafts by keyboard and touch", async ({ browser }, testInfo) => {
  const app = await startFoundation(3238, true);
  try {
    const owner = await app.provision();
    const { rows: [fixture] } = await app.admin.query<{ id: string }>(`
      WITH owner_account AS (SELECT id FROM "user" WHERE email = $1),
      org AS (INSERT INTO organization (type, display_name) VALUES ('supplier', 'Gandaki Test Tours') RETURNING id),
      member AS (INSERT INTO organization_membership (organization_id, user_id, role)
        SELECT org.id, owner_account.id, 'owner' FROM org, owner_account),
      profile AS (INSERT INTO supplier_profile (organization_id, business_name, verification_status, eligibility_status)
        SELECT id, 'Gandaki Test Tours', 'verified', 'eligible' FROM org RETURNING organization_id),
      application AS (INSERT INTO supplier_application (applicant_id, status, organization_id)
        SELECT owner_account.id, 'approved', profile.organization_id FROM owner_account, profile RETURNING id, organization_id),
      revision AS (INSERT INTO supplier_application_revision (application_id, revision, business_name, content)
        SELECT id, 1, 'Gandaki Test Tours', $2 FROM application RETURNING application_id),
      scope AS (INSERT INTO supplier_application_scope (application_id, revision, kind, value)
        SELECT application_id, 1, kind, value FROM revision CROSS JOIN
          (VALUES ('category', 'tours-experiences'), ('destination', 'pokhara')) AS scope_values(kind, value))
      SELECT organization_id AS id FROM application
    `, [owner.email, blankApplication()]);
    if (!fixture) throw new Error("The approved tour supplier fixture was not created.");
    const workspace = `/supplier/${fixture.id}`;

    for (const [width, height] of [[1440, 900], [768, 1024], [390, 844]] as const) {
      const hasTouch = width < 1024;
      const context = await browser.newContext({
        viewport: { width, height }, isMobile: hasTouch, hasTouch, extraHTTPHeaders: app.headersFor(app.newIp()),
      });
      try {
        const page = await context.newPage();
        await page.goto(`${app.baseURL}/login?next=${encodeURIComponent(workspace)}`);
        await page.getByLabel("Email address", { exact: true }).fill(owner.email);
        await page.getByLabel("Password", { exact: true }).fill(fixturePassword);
        await page.getByRole("button", { name: "Sign in", exact: true }).click();
        const entry = page.getByRole("link", { name: "Manage listing drafts" });
        if (hasTouch) await entry.tap();
        else {
          await entry.focus();
          await expect(entry).toBeFocused();
          await entry.press("Enter");
        }
        await expect(page.getByRole("heading", { name: "Listing drafts", exact: true })).toBeVisible();
        const save = page.getByRole("button", { name: "Save draft" });
        const title = page.getByLabel("Tour title");
        await save.click();
        expect(await title.evaluate((field: HTMLInputElement) => field.validity.valueMissing)).toBe(true);
        await title.fill(`Lakeside walk ${width}`);
        await page.getByLabel("Destination", { exact: true }).selectOption("pokhara");
        await page.getByLabel("Duration in minutes").fill("90");
        await page.getByLabel("Maximum guests").fill("8");
        await page.getByLabel("Meeting point").fill("Lakeside information desk");
        await page.getByLabel("Itinerary").fill("Start by Phewa Lake and walk to the market.");
        await page.getByLabel("What’s included").fill("Local guide");
        if (hasTouch) await save.tap();
        else await save.press("Enter");
        await expect(page.getByText("Draft saved.", { exact: true })).toBeVisible();
        await page.getByRole("link", { name: `Lakeside walk ${width}` }).click();
        await expect(title).toHaveValue(`Lakeside walk ${width}`);
        await page.getByLabel("Maximum guests").fill("10");
        await save.click();
        await expect(page.getByText("Draft saved.", { exact: true })).toBeVisible();
        await page.reload();
        await expect(page.getByLabel("Maximum guests")).toHaveValue("10");
        await page.evaluate(() => document.fonts.ready);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
        expect(axe.violations.map(({ id }) => id)).toEqual([]);
        await page.screenshot({ path: testInfo.outputPath(`listing-drafts-${width}.png`), fullPage: true });
      } finally {
        await context.close();
      }
    }
  } finally {
    await app.close();
  }
});
