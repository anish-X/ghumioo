import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test } from "@playwright/test";
import { startFoundation } from "../support/foundation";
import { fixtureUserId, submittedFixture } from "../support/opportunities";

test("the request owner consents once to a complete trip, checks progress and withdraws", async ({ browser }, testInfo) => {
  test.setTimeout(180_000);
  const flags = { GHUMIOO_GEO_FIXTURES: "automatic", GHUMIOO_PACKAGE_FIXTURES: "true", GHUMIOO_ANONYMOUS_OFFER_FIXTURES: "true" };
  const previous = Object.fromEntries(Object.keys(flags).map(key => [key, process.env[key]]));
  Object.assign(process.env, flags);
  const app = await startFoundation(3202, true, true, false, true, true).finally(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  try {
    const [owner, outsider] = await Promise.all([app.provision(), app.provision()]);
    const ownerId = await fixtureUserId(app.admin, owner.email);
    const path = `/account/travel-requests/${await submittedFixture(app.admin, ownerId, [
      { category: "tours-experiences", quantity: 2 }, { category: "hotels-stays", quantity: 1 },
    ], { exact: true })}`;
    // Intentionally leave the service location unverified to exercise the closed state.
    const url = app.baseURL + path;
    const evidence = process.env.GHUMIOO_QA_EVIDENCE ?? testInfo.outputPath("package");
    for (const [width, height] of [[1440, 900], [820, 1180], [390, 844]] as const) {
      const mobile = width === 390 ? { ...devices["iPhone 13"], deviceScaleFactor: 1 } : {};
      const context = await browser.newContext({ ...mobile, viewport: { width, height }, reducedMotion: "reduce" });
      try {
        const cookie = owner.session.get("Cookie")!;
        const split = cookie.indexOf("=");
        await context.addCookies([{ url: app.baseURL, name: cookie.slice(0, split), value: cookie.slice(split + 1) }]);
        const page = await context.newPage();
        await page.goto(url);
        const sharing = page.getByRole("region", { name: "Share your travel requirements" });
        const checkbox = sharing.getByRole("checkbox", { name: /complete request|complete scope|I agree/ });
        await expect(checkbox).toBeVisible();
        await expect(sharing.getByText(/complete trip from its verified starting location/)).toBeVisible();
        await expect(page.getByRole("link", { name: "Compare offers" })).toHaveCount(0);
        await page.evaluate(() => document.fonts.ready);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        const audit = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
        expect(audit.violations.map(({ id }) => id)).toEqual([]);
        await page.screenshot({ path: `${evidence}/package-consent-${width}.png`, fullPage: true });
        if (width === 1440) {
          await checkbox.focus();
          await checkbox.press("Space");
          await expect(checkbox).toBeChecked();
          await checkbox.press("Space");
        }
        if (width === 390) {
          await checkbox.tap();
          await sharing.getByRole("button", { name: "Save sharing consent" }).tap();
          await expect(sharing.getByText(/Consent is recorded/)).toBeVisible();
          const progress = page.getByRole("region", { name: "Complete trip matching" });
          await expect(async () => {
            await progress.getByRole("link", { name: "Refresh progress" }).tap();
            await expect(progress.getByText(/Update the trip start and service localities/)).toBeVisible({ timeout: 1000 });
          }).toPass({ timeout: 15_000 });
          const progressAudit = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
          expect(progressAudit.violations.map(({ id }) => id)).toEqual([]);
          await page.screenshot({ path: `${evidence}/package-location-required-390.png`, fullPage: true });
          await sharing.getByRole("button", { name: "Withdraw sharing consent" }).tap();
          await expect(sharing.getByText("Consent was withdrawn for this revision.")).toBeVisible();
        }
      } finally { await context.close(); }
    }
    expect((await fetch(url, { headers: outsider.session, redirect: "manual" })).status).toBe(404);
  } finally { await app.close(); }
});
