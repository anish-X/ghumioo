import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test, type Browser, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { matchingPath, opportunitiesPath } from "../../src/features/opportunities/contract";
import { blankApplication, businessTypes, applicantRelationships } from "../../src/features/supplier-onboarding/application";
import { startFoundation } from "../support/foundation";
import { approveFixtureSupplier, fixtureUserId, submittedFixture } from "../support/opportunities";

const evidence = process.env.GHUMIOO_QA_EVIDENCE ? `${process.env.GHUMIOO_QA_EVIDENCE}/opportunities` : "references/recovery/phase-5b1";
const viewports = [[1440, 900], [1280, 800], [768, 1024], [390, 844], [320, 568]] as const;
const requestsPath = "/account/travel-requests";
let app: Awaited<ReturnType<typeof startFoundation>>;

test.beforeAll(async () => {
  await mkdir(evidence, { recursive: true });
  app = await startFoundation(3192, true, true, true, true);
});
test.afterAll(async () => app?.close());

async function identity(name: string) {
  const user = await app.provision(undefined, name);
  return { ...user, id: await fixtureUserId(app.admin, user.email) };
}

async function sessionContext(browser: Browser, session: Headers, viewport: { width: number; height: number }) {
  const mobile = viewport.width < 768 ? { ...devices["iPhone 13"], deviceScaleFactor: 1 } : {};
  const context = await browser.newContext({ ...mobile, viewport, reducedMotion: "reduce" });
  const cookie = session.get("Cookie");
  if (!cookie) throw new Error("Fixture session is missing.");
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

test("owner consent, operator review, scoped supplier disclosure and revocation through the workspace", async ({ browser }) => {
  test.setTimeout(180_000);
  const [customer, operator, hotel, outsider] = await Promise.all([
    identity("Fixture traveller"), identity("Fixture operator"), identity("Fixture lodging owner"), identity("Fixture agency member"),
  ]);
  const hotelName = `A5B1 Lakeside Lodging ${randomUUID().slice(0, 6)}`;
  const organization = await approveFixtureSupplier(app.admin, hotel.id, hotelName, [{ category: "hotels-stays", destinations: ["pokhara"] }]);
  const outsiderOrg = await approveFixtureSupplier(app.admin, outsider.id, "Other Fixture Workspace", [{ category: "bus-rentals", destinations: ["kathmandu"] }]);
  await app.admin.query("INSERT INTO platform_administrator (user_id) VALUES ($1)", [operator.id]);
  const request = await submittedFixture(app.admin, customer.id, [
    { category: "hotels-stays", quantity: 2 }, { category: "bus-rentals", destination: "kathmandu", quantity: 1 },
  ], { exact: true });
  const path = opportunitiesPath(organization);
  const [travellerContext, operationsContext, supplierContext, outsiderContext] = await Promise.all([
    sessionContext(browser, customer.session, { width: 390, height: 844 }),
    sessionContext(browser, operator.session, { width: 1440, height: 900 }),
    sessionContext(browser, hotel.session, { width: 390, height: 844 }),
    sessionContext(browser, outsider.session, { width: 390, height: 844 }),
  ]);

  try {
    const [traveller, operations, supplier, other] = await Promise.all([
      travellerContext.newPage(), operationsContext.newPage(), supplierContext.newPage(), outsiderContext.newPage(),
    ]);
    await supplier.goto(`${app.baseURL}/supplier/${organization}`);
    await supplier.getByRole("navigation", { name: "Supplier workspace" }).locator("summary").tap();
    await supplier.getByRole("link", { name: "Opportunities", exact: true }).tap();
    await expect(supplier).toHaveURL(app.baseURL + path);
    await expect(supplier.getByRole("heading", { name: "No opportunities available" })).toBeVisible();
    for (const [width, height] of viewports) {
      await supplier.setViewportSize({ width, height });
      await capture(supplier, "supplier-empty");
    }
    await supplier.setViewportSize({ width: 390, height: 844 });

    await operations.goto(`${app.baseURL}/operations/foundation`);
    await operations.getByRole("link", { name: "Review matches" }).click();
    await expect(operations).toHaveURL(app.baseURL + matchingPath);
    await operations.getByRole("link", { name: new RegExp(request) }).click();
    await expect(operations.getByText("Current consent is required for this submitted revision.")).toBeVisible();
    await expect(operations.getByRole("button", { name: "Create test opportunity" })).toHaveCount(0);

    await traveller.goto(`${app.baseURL}${requestsPath}/${request}`);
    for (const [width, height] of viewports) {
      await traveller.setViewportSize({ width, height });
      await capture(traveller, "customer-consent");
    }
    await traveller.setViewportSize({ width: 390, height: 844 });
    await traveller.getByRole("checkbox", { name: /I agree to share/ }).tap();
    await traveller.getByRole("button", { name: "Save sharing consent" }).tap();
    await expect(traveller.getByText("Consent is recorded for this revision.", { exact: false })).toBeVisible();
    await operations.reload();
    await expect(operations.getByRole("heading", { name: "Supplier preview · Hotels & Stays" })).toBeVisible();
    await operations.getByRole("textbox", { name: "Supplier name" }).fill(hotelName);
    await operations.getByRole("button", { name: "Search", exact: true }).press("Enter");
    const candidate = operations.getByRole("listitem").filter({ has: operations.getByRole("heading", { name: hotelName, exact: true }) });
    await expect(candidate.getByText("Eligible to match", { exact: true })).toBeVisible();
    await candidate.getByRole("button", { name: "Create test opportunity" }).press("Enter");
    await expect(operations.getByText("A grant exists in opportunity history.").first()).toBeVisible();
    const requestedServices = operations.getByRole("navigation", { name: "Requested services" });
    await requestedServices.getByRole("link", { name: "Bus Rentals", exact: true }).click();
    await expect(operations.getByRole("heading", { name: "Supplier preview · Bus Rentals" })).toBeVisible();
    await expect(operations.getByRole("heading", { name: hotelName, exact: true })).toHaveCount(1);
    await requestedServices.getByRole("link", { name: "Hotels & Stays", exact: true }).click();

    await supplier.reload();
    await supplier.getByRole("link", { name: /Hotels & Stays.*Pokhara/ }).tap();
    await expect(supplier.getByRole("heading", { name: "Requested service" })).toBeVisible();
    await expect(supplier.getByText("6 travellers", { exact: true })).toBeVisible();
    await expect(supplier.locator("main")).not.toContainText(/Private|Bus Rentals|Kathmandu|NPR/);
    const detailPath = new URL(supplier.url()).pathname;
    const grant = detailPath.split("/").at(-1);
    expect((await other.goto(app.baseURL + detailPath))?.status()).toBe(404);
    expect((await other.goto(`${app.baseURL}${opportunitiesPath(outsiderOrg)}/${grant}`))?.status()).toBe(404);
    expect((await supplier.goto(`${app.baseURL}${path}/${randomUUID()}`))?.status()).toBe(404);

    for (const [width, height] of viewports) {
      const context = await sessionContext(browser, hotel.session, { width, height });
      try {
        const page = await context.newPage();
        await page.goto(app.baseURL + path);
        await capture(page, "supplier-list");
        await page.getByRole("link", { name: /Hotels & Stays.*Pokhara/ }).press("Enter");
        await expect(page.getByRole("heading", { name: "Requested service" })).toBeVisible();
        await capture(page, "supplier-detail");
        await operations.setViewportSize({ width, height });
        await capture(operations, "operator-matches");
      } finally {
        await context.close();
      }
    }

    await operations.getByRole("button", { name: "Revoke opportunity", exact: true }).click();
    const revokeDialog = operations.getByRole("dialog", { name: "Revoke opportunity" });
    await expect(revokeDialog).toBeVisible();
    await revokeDialog.getByRole("button", { name: "Cancel" }).press("Escape");
    await expect(revokeDialog).toBeHidden();
    await expect(operations.getByRole("button", { name: "Revoke opportunity", exact: true })).toBeFocused();
    await operations.getByRole("button", { name: "Revoke opportunity", exact: true }).click();
    await revokeDialog.getByRole("button", { name: "Confirm revocation" }).click();
    await expect(operations.getByRole("region", { name: "Opportunity history" }).getByText("revoked", { exact: true })).toBeVisible();
    await capture(operations, "operator-revoked");
    expect((await supplier.goto(app.baseURL + detailPath))?.status()).toBe(404);
    await supplier.goto(app.baseURL + path);
    await expect(supplier.getByRole("heading", { name: "No opportunities available" })).toBeVisible();
    await traveller.getByRole("button", { name: "Withdraw sharing consent" }).tap();
    await expect(traveller.getByText("Consent was withdrawn for this revision.")).toBeVisible();
  } finally {
    await Promise.all([travellerContext.close(), operationsContext.close(), supplierContext.close(), outsiderContext.close()]);
  }
});

test("wizard service steps use document flow and separate current coverage from shared declarations", async ({ browser }) => {
  test.setTimeout(180_000);
  const owner = await identity("Fixture planner and applicant");
  const request = await submittedFixture(app.admin, owner.id, [
    { category: "bus-rentals", destination: "kathmandu", quantity: 1 }, { category: "hotels-stays", quantity: 2 },
  ]);
  await app.admin.query("UPDATE travel_request SET status = 'draft' WHERE id = $1", [request]);
  await app.admin.query("UPDATE travel_request_revision SET editor_step = 0 WHERE request_id = $1", [request]);
  const application = randomUUID();
  const draft = blankApplication();
  const legalName = "Ghumioo Fixture Nepal Travel";
  const client = await app.admin.connect();
  try {
    await client.query("BEGIN");
    await client.query("INSERT INTO supplier_application (id, applicant_id) VALUES ($1, $2)", [application, owner.id]);
    await client.query("INSERT INTO supplier_application_revision (application_id, revision, business_name, content) VALUES ($1, 1, $2, $3)", [
      application, legalName, {
        ...draft, businessType: businessTypes[0], relationship: applicantRelationships[0], description: "Fixture lodging and transport.",
        contactName: "Fixture Contact", contactEmail: "fixture@example.test", phone: "9850000000", address: "Fixture Nepal",
        coverage: "Historical business-wide travel region", capacity: 75, evidenceAcknowledged: true, step: 2,
        profiles: [
          { category: "hotels-stays", destinations: ["pokhara"], coverage: "", attributes: { rooms: 10 } },
          { category: "bus-rentals", destinations: ["kathmandu"], coverage: "", attributes: { fleet: 2, capacity: 34 } },
        ],
      },
    ]);
    await client.query(`INSERT INTO supplier_application_scope (application_id, revision, kind, value)
      VALUES ($1, 1, 'category', 'hotels-stays'), ($1, 1, 'category', 'bus-rentals'), ($1, 1, 'destination', 'chitwan')`, [application]);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  for (const [width, height] of viewports) {
    const context = await sessionContext(browser, owner.session, { width, height });
    try {
      const page = await context.newPage();
      await page.goto(`${app.baseURL}${requestsPath}/${request}/edit`);
      await expect(page.getByRole("heading", { name: "Services", exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "Hotels & Stays", exact: true })).toHaveAttribute("aria-pressed", "true");
      const save = page.getByRole("button", { name: "Save and continue" });
      const overlaysFields = await save.evaluate((button) => {
        let ancestor = button.parentElement;
        while (ancestor && ancestor.tagName !== "FORM") {
          if (["fixed", "sticky"].includes(getComputedStyle(ancestor).position)) return true;
          ancestor = ancestor.parentElement;
        }
        return false;
      });
      expect(overlaysFields).toBe(false);
      await capture(page, "customer-services");
      await page.goto(`${app.baseURL}/partners/application/${application}`);
      await expect(page.getByText("2 of 2 services have catalogue destinations.")).toBeVisible();
      await capture(page, "supplier-services");
      if (width === 320) {
        const capacity = page.getByRole("spinbutton", { name: "Guests at full capacity" });
        await capacity.focus();
        await expect(capacity).toBeFocused();
        expect(await capacity.evaluate((field) => {
          const rect = field.getBoundingClientRect();
          return document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2) === field;
        })).toBe(true);
        await page.getByRole("button", { name: "Save and continue" }).press("Enter");
        await expect(page.getByRole("heading", { name: "Verification requirements", exact: true })).toBeFocused();
        await page.getByRole("button", { name: "Save and continue" }).press("Enter");
        await expect(page.getByText("Category operating profiles", { exact: true })).toBeVisible();
        await expect(page.getByText("Business-wide declarations", { exact: true })).toBeVisible();
        for (const [reviewWidth, reviewHeight] of viewports) {
          await page.setViewportSize({ width: reviewWidth, height: reviewHeight });
          await capture(page, "supplier-review");
        }
      }
    } finally {
      await context.close();
    }
  }
});
