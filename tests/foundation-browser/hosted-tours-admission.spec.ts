import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test } from "@playwright/test";
import { newRequestPath, publicPlanHref } from "@/features/travel-requests/planning";
import { startFoundation } from "../support/foundation";
import { fixtureUserId } from "../support/opportunities";

test("the closed profile preserves the private Tours planner and exposes no submission or sharing", async ({ browser }, testInfo) => {
  const app = await startFoundation(3293, true);
  try {
    const traveller = await app.provision();
    const userId = await fixtureUserId(app.admin, traveller.email);
    const context = await browser.newContext({
      ...devices["iPhone 13"], deviceScaleFactor: 1, reducedMotion: "reduce",
      extraHTTPHeaders: app.headersFor(app.newIp()),
    });
    try {
      const cookie = traveller.session.get("cookie")!;
      const split = cookie.indexOf("=");
      await context.addCookies([{ url: app.baseURL, name: cookie.slice(0, split), value: cookie.slice(split + 1) }]);
      const page = await context.newPage();
      await page.goto(app.baseURL + publicPlanHref(newRequestPath, { destination: "pokhara", service: "tours-experiences" }));
      await page.getByRole("button", { name: "Create private draft" }).tap();
      await expect(page).toHaveURL(/\/account\/travel-requests\/[\da-f-]+\/edit$/);
      const save = page.getByRole("button", { name: "Save and continue", exact: true });
      await save.tap();
      await expect(page.getByRole("heading", { name: "Requirements", exact: true })).toBeFocused();
      await save.tap();
      await expect(page.getByRole("heading", { name: "Trip details", exact: true })).toBeFocused();
      await save.tap();
      await expect(page.getByText("Choose or enter your starting location.", { exact: true })).toBeVisible();
      const tripStart = page.getByRole("combobox", { name: "Starting location", exact: true });
      await tripStart.fill("Kathmandu");
      await tripStart.press("ArrowDown");
      await tripStart.press("Enter");
      await page.getByLabel("Duration (days)").fill("2");
      await save.focus();
      await save.press("Enter");
      await expect(page.getByRole("heading", { name: "Review and submit", exact: true })).toBeFocused();
      await expect(page.getByText("Request submission is currently closed.", { exact: false })).toBeVisible();
      await expect(page.getByRole("button", { name: /^(Submit pilot inquiry|Submit (and share )?quote request)$/ })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Save draft", exact: true })).toBeVisible();
      await expect(page.locator('input[name="sharingConsent"]')).toHaveCount(0);

      for (const viewport of [{ width: 1440, height: 900 }, { width: 768, height: 1024 }, { width: 390, height: 844 }]) {
        await page.setViewportSize(viewport);
        await page.evaluate(() => document.fonts.ready);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        const audit = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
        expect(audit.violations.map(({ id }) => id)).toEqual([]);
        await page.screenshot({ path: testInfo.outputPath(`tours-closed-${viewport.width}.png`), fullPage: true });
      }

      await page.getByRole("link", { name: "View saved request" }).tap();
      await expect(page).toHaveURL(/\/account\/travel-requests\/[\da-f-]+$/);
      await expect(page.getByRole("link", { name: "Continue editing" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Edit travel request" })).toHaveCount(0);
      await expect(page.getByRole("link", { name: /Compare.*quotations/ })).toHaveCount(0);
      const { rows } = await app.admin.query(
        `SELECT q.status, c.revision AS consent
          FROM travel_request q LEFT JOIN travel_opportunity_consent c ON c.request_id=q.id WHERE q.customer_id=$1`, [userId],
      );
      expect(rows).toEqual([{ status: "draft", consent: null }]);
    } finally {
      await context.close();
    }
  } finally {
    await app.close();
  }
});
