import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { matchingPath, opportunitiesPath } from "@/features/opportunities/contract";
import { quotationPath } from "@/features/quotations/contract";
import { requestsPath } from "@/features/travel-requests/planning";
import { startFoundation } from "../support/foundation";
import { approveFixtureSupplier, fixtureUserId, submittedFixture } from "../support/opportunities";

const evidence = process.env.GHUMIOO_QA_EVIDENCE ? `${process.env.GHUMIOO_QA_EVIDENCE}/quotations` : "references/recovery/phase-5b2/quotations";
const viewports = [[1440, 900], [1280, 800], [768, 1024], [390, 844], [320, 568]] as const;
let app: Awaited<ReturnType<typeof startFoundation>>;

test.beforeAll(async () => {
  await mkdir(evidence, { recursive: true });
  app = await startFoundation(3196, true, false, false, true);
});
test.afterAll(async () => app?.close());

async function identity(name: string) {
  const login = await app.provision(undefined, name);
  return { ...login, id: await fixtureUserId(app.admin, login.email) };
}

async function fixtureContext(browser: Browser, session: Headers, width: number, height: number, touch = false) {
  const context = await browser.newContext({ viewport: { width, height }, isMobile: touch, hasTouch: touch, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const cookie = session.get("Cookie")!;
  const separator = cookie.indexOf("=");
  await context.addCookies([{ url: app.baseURL, name: cookie.slice(0, separator), value: cookie.slice(separator + 1) }]);
  return context;
}

async function capture(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(result.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) }))).toEqual([]);
  await page.screenshot({ path: `${evidence}/${name}-${page.viewportSize()?.width}.png`, fullPage: true, animations: "disabled" });
}

async function openGrant(traveller: Page, operations: Page, requestId: string, businessName: string) {
  await traveller.goto(`${app.baseURL}${requestsPath}/${requestId}`);
  await traveller.getByRole("checkbox", { name: /I agree to share/ }).check();
  await traveller.getByRole("button", { name: "Save sharing consent" }).click();
  await expect(traveller.getByText("Consent is recorded for this revision.", { exact: false })).toBeVisible();
  await operations.goto(`${app.baseURL}${matchingPath}/${requestId}`);
  await operations.getByRole("textbox", { name: "Supplier name" }).fill(businessName);
  await operations.getByRole("button", { name: "Search", exact: true }).click();
  await expect(operations).toHaveURL(/\bq=/);
  const candidate = operations.getByRole("listitem").filter({ has: operations.getByRole("heading", { name: businessName, exact: true }) });
  await candidate.getByRole("button", { name: "Create test opportunity" }).click();
  await expect(candidate.getByText("A grant exists in opportunity history.")).toBeVisible();
}

for (const [width, height] of viewports) {
  test(`supplier quotation from authorized opportunity at ${width} × ${height}`, async ({ browser }) => {
    test.setTimeout(120_000);
    const touch = width < 1024;
    const [customer, operator, supplier] = await Promise.all([identity("Fixture traveller"), identity("Fixture reviewer"), identity("Fixture merchant")]);
    const businessName = `A5B2 Lakeside Lodging · Test ${randomUUID().slice(0, 5)}`;
    const [organizationId, requestId] = await Promise.all([
      approveFixtureSupplier(app.admin, supplier.id, businessName, [{ category: "hotels-stays", destinations: ["pokhara"] }]),
      submittedFixture(app.admin, customer.id, [{ category: "hotels-stays", quantity: 2 }, { category: "bus-rentals", quantity: 1, destination: "kathmandu" }], { exact: true }),
    ]);
    await app.admin.query("INSERT INTO platform_administrator (user_id) VALUES ($1)", [operator.id]);
    const [travellerContext, operatorContext, merchantContext] = await Promise.all([
      fixtureContext(browser, customer.session, 1280, 800), fixtureContext(browser, operator.session, 1280, 800),
      fixtureContext(browser, supplier.session, width, height, touch),
    ]);
    try {
      const [traveller, operations, page] = await Promise.all([travellerContext.newPage(), operatorContext.newPage(), merchantContext.newPage()]);
      await openGrant(traveller, operations, requestId, businessName);

      await page.goto(`${app.baseURL}/supplier/${organizationId}`);
      const workspace = page.getByRole("navigation", { name: "Supplier workspace" });
      const opportunityNav = workspace.getByRole("link", { name: "Opportunities", exact: true });
      if (touch) {
        await workspace.locator("summary").tap();
        await opportunityNav.tap();
      } else {
        await opportunityNav.focus();
        await expect(opportunityNav).toBeFocused();
        await opportunityNav.press("Enter");
      }
      const service = page.getByRole("link", { name: /Hotels & Stays.*Pokhara/ });
      if (touch) await service.tap();
      else await service.press("Enter");
      await expect(page.getByRole("heading", { name: "Requested service" })).toBeVisible();
      await capture(page, "opportunity");
      const opportunityId = new URL(page.url()).pathname.split("/").at(-1)!;
      const quoteURL = app.baseURL + quotationPath(organizationId, opportunityId);
      const open = page.getByRole("link", { name: "Open quotation" });
      if (touch) await open.tap();
      else await open.press("Enter");
      await expect(page).toHaveURL(quoteURL);
      await expect(page.getByRole("heading", { name: "No quotation yet" })).toBeVisible();
      await capture(page, "empty");
      const create = page.getByRole("button", { name: "Create quotation draft" });
      if (touch) await create.tap();
      else await create.press("Enter");
      await expect(page.getByText("Draft saved", { exact: false })).toBeVisible();
      await expect(page.getByLabel("Rooms offered")).toHaveValue("2");
      await capture(page, "draft");
      const review = page.getByRole("button", { name: "Review quotation" });
      if (touch) await review.tap();
      else await review.press("Enter");
      const error = page.getByRole("alert").filter({ hasText: "Check the highlighted fields" });
      await expect(error).toBeFocused();
      await expect(page.getByLabel("Room type")).toHaveAttribute("aria-invalid", "true");
      await capture(page, "validation");

      await page.getByLabel("Room type").selectOption("Family");
      await page.getByLabel("Guests per room").fill("3");
      await page.getByLabel("Nights", { exact: true }).fill("2");
      await page.getByLabel("Meal plan").selectOption("Breakfast");
      await page.getByLabel("Service start date").fill("2099-08-10");
      const availability = page.getByRole("checkbox", { name: /I confirm I can provide/ });
      if (touch) await page.getByText("I confirm I can provide the offered service and quantity on these dates.").tap();
      else await availability.press("Space");
      await expect(availability).toBeChecked();
      await page.getByLabel("Unit price (NPR)").fill("3250.50");
      await page.getByLabel("Additional charge (NPR)").fill("250.25");
      await page.getByLabel("Charge description").fill("Room setup");
      await page.getByLabel("Inclusions (optional)").fill("Breakfast for six guests.");
      await page.getByLabel("Exclusions (optional)").fill("Station transfer.");
      await page.getByLabel("Check-in and check-out conditions").fill("Check in after 2 pm. Check out by 11 am.");
      const save = page.getByRole("button", { name: "Save draft" });
      if (touch) await save.tap();
      else await save.press("Enter");
      await expect(page.getByLabel("Room type")).not.toHaveAttribute("aria-invalid", "true");
      await page.reload();
      await expect(page.getByLabel("Unit price (NPR)")).toHaveValue("3250.50");
      await expect(page.getByText("NPR 6,751.25", { exact: true })).toBeVisible();
      await capture(page, "pricing");
      if (touch) await review.tap();
      else await review.press("Enter");
      await expect(page).toHaveURL(`${quoteURL}?view=review`);
      await expect(page.getByRole("heading", { name: "Review quotation", exact: true })).toBeFocused();
      await expect(page.getByText("Supplier-confirmed dates")).toBeVisible();
      await capture(page, "review");
      const submit = page.getByRole("button", { name: "Submit test quotation" });
      if (touch) await submit.tap();
      else await submit.press("Enter");
      await expect(page.getByText("Version 1", { exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "Create revision draft" })).toBeVisible();
      await capture(page, "submitted");
      await page.getByRole("button", { name: "Create revision draft" }).click();
      await expect(availability).not.toBeChecked();
      await availability.check();
      await page.getByLabel("Unit price (NPR)").fill("3500.50");
      await review.click();
      await submit.click();
      await expect(page.getByText("Superseded", { exact: true })).toBeVisible();
      const revision = page.locator("summary").filter({ hasText: "Version 2" });
      if (touch) await revision.tap();
      else await revision.press("Enter");
      await expect(page.getByText("Breakfast for six guests.", { exact: true }).filter({ visible: true })).toBeVisible();
      await capture(page, "history");
      const withdraw = page.getByRole("button", { name: "Withdraw quotation" });
      await withdraw.click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(withdraw).toBeFocused();
      await withdraw.click();
      await page.getByRole("button", { name: "Withdraw version" }).click();
      await expect(page.locator("summary").filter({ hasText: "Version 2" })).toContainText("Withdrawn");
      await capture(page, "withdrawn");

      await operations.getByRole("button", { name: "Revoke opportunity", exact: true }).click();
      await operations.getByRole("dialog", { name: "Revoke opportunity" }).getByRole("button", { name: "Confirm revocation" }).click();
      await expect(operations.getByRole("region", { name: "Opportunity history" }).getByText("revoked", { exact: true })).toBeVisible();
      expect((await page.goto(quoteURL))?.status()).toBe(404);
      await expect(page.getByRole("heading", { name: "Quotation unavailable" })).toBeVisible();
      await expect(page.locator("main")).not.toContainText(/Pokhara|Breakfast|NPR/);
      await capture(page, "revoked");
      await page.goto(app.baseURL + opportunitiesPath(organizationId));
      await expect(page.getByRole("heading", { name: "No opportunities available" })).toBeVisible();
    } finally {
      await Promise.all([travellerContext.close(), operatorContext.close(), merchantContext.close()]);
    }
  });
}

test("a flexible charter records conditional dates and category-specific service terms by touch", async ({ browser }) => {
  const [customer, operator, supplier] = await Promise.all([identity("Fixture traveller"), identity("Fixture reviewer"), identity("Fixture charter merchant")]);
  const businessName = `A5B2 Charter · Test ${randomUUID().slice(0, 5)}`;
  const [organizationId, requestId] = await Promise.all([
    approveFixtureSupplier(app.admin, supplier.id, businessName, [{ category: "bus-rentals", destinations: ["kathmandu"] }]),
    submittedFixture(app.admin, customer.id, [{ category: "bus-rentals", quantity: 1, destination: "kathmandu" }]),
  ]);
  await app.admin.query("INSERT INTO platform_administrator (user_id) VALUES ($1)", [operator.id]);
  const [travellerContext, operatorContext, merchantContext] = await Promise.all([
    fixtureContext(browser, customer.session, 1280, 800), fixtureContext(browser, operator.session, 1280, 800),
    fixtureContext(browser, supplier.session, 390, 844, true),
  ]);
  try {
    const [traveller, operations, page] = await Promise.all([travellerContext.newPage(), operatorContext.newPage(), merchantContext.newPage()]);
    await openGrant(traveller, operations, requestId, businessName);
    await page.goto(app.baseURL + opportunitiesPath(organizationId));
    await page.getByRole("link", { name: /Bus Rentals.*Kathmandu/ }).tap();
    await page.getByRole("link", { name: "Open quotation" }).tap();
    await page.getByRole("button", { name: "Create quotation draft" }).tap();
    await page.getByLabel("Vehicle preference").selectOption("Minibus");
    await page.getByLabel("Seats per vehicle").fill("14");
    await page.getByLabel("Route scope").selectOption("Return");
    await page.getByLabel("Driver").selectOption("Included");
    await page.getByLabel("Fuel").selectOption("Included");
    await page.getByLabel("Flexible-date conditions").fill("Weekday departures, subject to reconfirming the chosen date.");
    await page.getByText("I confirm I can provide the offered service and quantity under the stated date conditions.").tap();
    await page.getByLabel("Unit price (NPR)").fill("15000");
    await page.getByLabel("Pickup and drop-off conditions").fill("Return charter within the shared location. Arrange pickup after confirmation.");
    await expect(page.getByLabel("Service start date")).toHaveCount(0);
    await capture(page, "conditional-charter");
    await page.getByRole("button", { name: "Review quotation" }).tap();
    await expect(page.getByText("Conditional availability", { exact: true })).toBeVisible();
    await expect(page.getByText("Supplier-confirmed dates", { exact: true })).toHaveCount(0);
    await capture(page, "conditional-review");
    await page.getByRole("button", { name: "Submit test quotation" }).tap();
    await expect(page.getByText("Version 1", { exact: true })).toBeVisible();
  } finally {
    await Promise.all([travellerContext.close(), operatorContext.close(), merchantContext.close()]);
  }
});
