import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { fixturePassword, startFoundation } from "../support/foundation";

let app: Awaited<ReturnType<typeof startFoundation>>;
const evidence = process.env.GHUMIOO_QA_EVIDENCE ? `${process.env.GHUMIOO_QA_EVIDENCE}/supplier` : "references/recovery/supplier-onboarding/after";
const reviewPath = "/operations/foundation/supplier-applications";

test.beforeAll(async () => {
  await mkdir(evidence, { recursive: true });
  app = await startFoundation(3198, true, false, true);
});
test.afterAll(async () => app?.close());

async function check(page: Page, image: string) {
  await expect(page).toHaveTitle(/\S/);
  await page.evaluate(() => document.fonts.ready);
  const overflow = await page.evaluate(() => {
    if (document.documentElement.scrollWidth <= window.innerWidth) return [];
    return Array.from(document.querySelectorAll("main *"))
      .filter((node) => node.getBoundingClientRect().right > window.innerWidth + 1)
      .map((node) => ({ tag: node.tagName, classes: node.getAttribute("class") }))
      .slice(0, 6);
  });
  expect(overflow).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(result.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) }))).toEqual([]);
  await page.screenshot({ path: `${evidence}/${image}.png`, fullPage: true, animations: "disabled" });
}

async function signIn(page: Page, email: string, next?: string) {
  if (next) await page.goto(`${app.baseURL}/login?${new URLSearchParams({ next })}`);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(fixturePassword);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

async function continueTo(page: Page, heading: string) {
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(page.getByRole("heading", { name: heading, exact: true })).toBeFocused();
}

test("applicant corrects a submitted application, operator approves, and verified owners use the workspace", async ({ browser }) => {
  test.setTimeout(120_000);
  const [owner, operator, guest] = await Promise.all([app.provision(), app.provision(), app.provision()]);
  await app.admin.query('INSERT INTO platform_administrator (user_id) SELECT id FROM "user" WHERE email = $1', [operator.email]);
  const openContext = () => browser.newContext({ viewport: { width: 1440, height: 900 }, extraHTTPHeaders: app.headersFor(app.newIp()) });
  const [applicantContext, reviewerContext, visitorContext] = await Promise.all([openContext(), openContext(), openContext()]);
  const [applicant, reviewer, visitor] = await Promise.all([applicantContext.newPage(), reviewerContext.newPage(), visitorContext.newPage()]);
  const suffix = randomUUID().slice(0, 6);
  const legalName = `Gandaki Travel Services ${suffix}`;
  const tradingName = `Gandaki Journeys ${suffix}`;
  try {
    await applicant.goto(app.baseURL + "/partners");
    await applicant.getByRole("link", { name: "Apply to become a supplier" }).first().click();
    await applicant.getByRole("link", { name: "Sign in to apply" }).click();
    await signIn(applicant, owner.email);
    await expect(applicant).toHaveURL(/\/partners\/apply$/);
    await applicant.getByRole("button", { name: "Start an application" }).click();
    await expect(applicant).toHaveURL(/\/partners\/application\/[\da-f-]+$/);
    const applicationUrl = new URL(applicant.url());
    const id = applicationUrl.pathname.split("/").at(-1)!;
    await applicant.getByLabel("Legal business name", { exact: true }).fill(legalName);
    await applicant.getByLabel("Trading name (optional)", { exact: true }).fill(tradingName);
    await applicant.getByRole("combobox", { name: "Business type", exact: true }).selectOption("Company");
    await applicant.getByRole("combobox", { name: "Your relationship to the business", exact: true }).selectOption("Owner");
    await applicant.getByLabel("Business description").fill("Small group transfers and guided tours across Gandaki.");
    await continueTo(applicant, "Business contact");
    await applicant.getByLabel("Authorized contact person").fill("Test contact");
    await applicant.getByLabel("Business email").fill("operator@example.test");
    await applicant.getByLabel("Business phone").fill("+977 9801234567");
    await applicant.getByLabel("Business address").fill("Test business address in Pokhara");
    await continueTo(applicant, "Services and coverage");
    await applicant.getByRole("button", { name: "Hotels & Stays", exact: true }).click();
    await applicant.getByRole("button", { name: "Pokhara", exact: true }).click();
    await applicant.getByLabel("Rooms in scope").fill("12");
    await applicant.getByRole("button", { name: "Bus Rentals", exact: true }).click();
    await applicant.getByRole("button", { name: "Pokhara", exact: true }).click();
    await applicant.getByLabel("Seats per vehicle").fill("35");
    await applicant.getByLabel("Fleet vehicles").fill("2");
    await applicant.getByLabel("Operational capabilities").fill("Two coaches with up to 35 seats per vehicle.");
    await continueTo(applicant, "Verification requirements");
    await check(applicant, "application-evidence-1440");
    await applicant.getByRole("checkbox", { name: "I have reviewed the verification guidance." }).check();
    await continueTo(applicant, "Review");
    await expect(applicant.getByText("Test business address in Pokhara", { exact: true })).toBeVisible();
    expect(applicant.url()).not.toContain("Pokhara");
    await check(applicant, "application-review-1440");

    await applicant.goto(app.baseURL + "/account/security");
    await applicant.getByRole("main").getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(applicant).toHaveURL(app.baseURL + "/");
    await signIn(applicant, owner.email, applicationUrl.pathname);
    await expect(applicant.getByRole("heading", { name: "Review", exact: true })).toBeVisible();
    await applicant.getByRole("button", { name: "Submit application" }).click();
    await expect(applicant.getByRole("heading", { name: "Submitted", exact: true })).toBeVisible();
    await check(applicant, "application-submitted-1440");

    await signIn(reviewer, operator.email, "/operations/foundation");
    await reviewer.getByRole("link", { name: "Supplier applications", exact: true }).click();
    await expect(reviewer.getByRole("heading", { name: "Supplier review queue", exact: true })).toBeVisible();
    await reviewer.getByLabel("Business name", { exact: true }).fill(legalName);
    await reviewer.getByRole("combobox", { name: "Filter by status" }).selectOption("submitted");
    await reviewer.getByRole("button", { name: "Search applications" }).click();
    await expect(reviewer.getByRole("status")).toHaveText("Showing applications 1–1");
    expect(reviewer.url()).not.toContain(legalName);
    await check(reviewer, "review-queue-1440");
    await reviewer.getByRole("link", { name: `Open application for ${legalName}` }).click();
    await reviewer.getByRole("button", { name: "Begin review" }).click();
    await expect(reviewer.getByRole("button", { name: "Request corrections" })).toBeVisible();
    await check(reviewer, "review-detail-1440");
    const corrections = reviewer.getByRole("button", { name: "Request corrections" });
    await corrections.focus();
    await reviewer.keyboard.press("Enter");
    await expect(reviewer.getByRole("dialog", { name: "Request corrections" })).toBeVisible();
    await reviewer.keyboard.press("Escape");
    await expect(corrections).toBeFocused();
    await corrections.click();
    await reviewer.getByLabel("Feedback for the applicant").fill("Add the districts where the coaches operate.");
    await reviewer.getByRole("button", { name: "Confirm decision" }).click();
    await expect(reviewer.getByRole("heading", { name: "Corrections requested" })).toBeVisible();

    await applicant.reload();
    await expect(applicant.getByRole("heading", { name: "Action required" })).toBeVisible();
    await applicant.getByRole("button", { name: "Edit Services and coverage" }).click();
    const routeArea = applicant.getByLabel("Additional service areas or routes");
    if (!(await routeArea.isVisible())) await applicant.locator("summary").filter({ hasText: "Bus Rentals" }).press("Enter");
    await routeArea.fill("Kaski and Tanahun districts.");
    await applicant.getByRole("button", { name: "Save draft" }).click();
    await expect(applicant.getByRole("status")).toHaveText("Draft saved.");
    await reviewer.reload();
    await expect(reviewer.getByText("Kaski and Tanahun districts.", { exact: false })).toHaveCount(0);
    await continueTo(applicant, "Verification requirements");
    await continueTo(applicant, "Review");
    await applicant.getByRole("button", { name: "Submit application" }).click();
    await expect(applicant.getByRole("heading", { name: "Submitted", exact: true })).toBeVisible();
    await reviewer.reload();
    await expect(reviewer.getByText("Kaski and Tanahun districts.", { exact: false })).toBeVisible();
    await reviewer.getByRole("button", { name: "Begin review" }).click();
    await reviewer.getByRole("button", { name: "Approve application" }).click();
    await reviewer.getByRole("dialog", { name: "Approve application" }).getByLabel("Feedback for the applicant").fill("Business information and requested scope reviewed.");
    await reviewer.getByRole("button", { name: "Confirm decision" }).click();
    await expect(reviewer.getByRole("heading", { name: "Application approved" })).toBeVisible();

    await applicant.reload();
    await expect(applicant.getByRole("heading", { name: "Approved", exact: true })).toBeVisible();
    await applicant.getByRole("link", { name: "Open supplier workspace" }).click();
    await expect(applicant.getByRole("heading", { name: tradingName })).toBeVisible();
    const organizationUrl = applicant.url();
    await expect(applicant.getByText(/^pending$/i)).toBeVisible();
    await expect(applicant.getByText("Ineligible", { exact: false })).toBeVisible();
    await check(applicant, "workspace-1440");
    const mobile = await browser.newContext({
      ...devices["iPhone 13"], deviceScaleFactor: 1, storageState: await applicantContext.storageState(),
      viewport: { width: 390, height: 844 }, extraHTTPHeaders: app.headersFor(app.newIp()),
    });
    try {
      const work = await mobile.newPage();
      await work.goto(organizationUrl);
      await check(work, "workspace-390");
      await work.getByRole("link", { name: "View team and permissions", exact: true }).tap();
      await expect(work.getByRole("heading", { name: "Team and permissions" })).toBeVisible();
      await check(work, "workspace-team-390");
    } finally {
      await mobile.close();
    }

    // Use the existing operations route to add a second real workspace for the same verified owner.
    await reviewer.goto(app.baseURL + "/operations/foundation");
    await reviewer.getByRole("navigation", { name: "Operations navigation" }).getByRole("link", { name: "Supplier organizations" }).click();
    const secondName = `Lakeside Supplier ${randomUUID().slice(0, 5)}`;
    await reviewer.getByLabel("Organization display name").fill(secondName);
    await reviewer.getByLabel("Business name", { exact: true }).fill(secondName);
    await reviewer.getByLabel("Verified owner email").fill(owner.email);
    await reviewer.getByRole("button", { name: "Create organization" }).click();
    await expect(reviewer.getByRole("heading", { name: secondName, exact: true })).toBeVisible();
    await applicant.reload();
    await applicant.getByRole("link", { name: "Switch organization" }).click();
    await check(applicant, "workspace-switch-1440");
    await applicant.getByRole("link", { name: `Open workspace for ${secondName}` }).click();
    await expect(applicant.getByRole("heading", { name: secondName, exact: true })).toBeVisible();

    await applicant.goto(organizationUrl + "/team");
    await expect(applicant.getByRole("heading", { name: "Team and permissions" })).toBeVisible();
    await check(applicant, "workspace-team-1440");
    await applicant.getByLabel("Recipient email").fill(guest.email);
    await applicant.getByRole("button", { name: "Create invitation" }).click();
    const code = await applicant.locator("main code").textContent();
    await signIn(visitor, guest.email, "/account/organizations");
    await visitor.getByLabel("Invitation code").fill(code ?? "");
    await visitor.getByRole("button", { name: "Accept invitation" }).click();
    await expect(visitor.getByRole("heading", { name: tradingName })).toBeVisible();
    await visitor.goto(organizationUrl + "/team");
    await expect(visitor.getByRole("button", { name: "Create invitation" })).toHaveCount(0);
    await applicant.reload();
    await applicant.getByRole("button", { name: "Revoke membership" }).click();
    await expect(applicant.getByRole("button", { name: "Revoke membership" })).toHaveCount(0);
    expect((await visitor.reload())?.status()).toBe(404);
    await check(visitor, "workspace-revoked-1440");
    const forbidden = await visitor.goto(app.baseURL + reviewPath + "/" + id);
    expect(forbidden?.status()).toBe(404);

    await reviewer.getByRole("link", { name: "Back to supplier organizations" }).click();
    await reviewer.getByRole("textbox", { name: "Organization name" }).fill(tradingName);
    await reviewer.getByRole("button", { name: "Search", exact: true }).click();
    await reviewer.getByRole("link", { name: tradingName, exact: true }).click();
    await expect(reviewer.getByRole("heading", { name: tradingName, exact: true })).toBeVisible();
    await reviewer.getByRole("button", { name: "Suspend organization", exact: true }).click();
    await reviewer.getByRole("dialog", { name: "Suspend organization" }).getByRole("button", { name: "Confirm suspension" }).click();
    await expect(reviewer.getByRole("button", { name: "Reinstate organization" })).toBeVisible();
    expect((await applicant.goto(organizationUrl))?.status()).toBe(404);
    await check(applicant, "workspace-suspended-1440");
  } finally {
    await Promise.all([applicantContext.close(), reviewerContext.close(), visitorContext.close()]);
  }
});

test("mobile application validates, retains long Nepali and English content, and isolates ownership", async ({ browser }) => {
  test.setTimeout(90_000);
  const owner = await app.provision();
  const stranger = await app.provision();
  const context = await browser.newContext({
    ...devices["iPhone 13"], deviceScaleFactor: 1, viewport: { width: 390, height: 844 }, extraHTTPHeaders: app.headersFor(app.newIp()),
  });
  const otherContext = await browser.newContext({ extraHTTPHeaders: app.headersFor(app.newIp()) });
  const [page, other] = await Promise.all([context.newPage(), otherContext.newPage()]);
  try {
    await signIn(page, owner.email, "/partners/apply");
    await page.getByRole("button", { name: "Start an application" }).tap();
    await page.getByRole("button", { name: "Save and continue" }).tap();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("Enter the legal business name");
    const name = "नेपाल यात्रा सेवा " + "LongBusinessName".repeat(4);
    await page.getByLabel("Legal business name", { exact: true }).fill(name);
    await page.getByRole("button", { name: "Save draft" }).tap();
    await expect(page.getByRole("status")).toHaveText("Draft saved.");
    const privateUrl = page.url();
    await page.reload();
    await expect(page.getByLabel("Legal business name", { exact: true })).toHaveValue(name);
    const storageState = await context.storageState();
    for (const [width, height] of [[1440, 900], [1280, 800], [768, 1024], [390, 844], [360, 800], [320, 568], [360, 450], [667, 375]] as const) {
      const responsive = await browser.newContext({
        ...(width < 768 ? { ...devices["iPhone 13"], deviceScaleFactor: 1 } : {}),
        viewport: { width, height }, storageState, extraHTTPHeaders: app.headersFor(app.newIp()),
      });
      try {
        const draft = await responsive.newPage();
        await draft.goto(privateUrl);
        await expect(draft.getByLabel("Legal business name", { exact: true })).toHaveValue(name);
        await check(draft, `application-draft-${width}x${height}`);
      } finally {
        await responsive.close();
      }
    }
    await signIn(other, stranger.email, "/account");
    await expect(other).toHaveURL(app.baseURL + "/account");
    expect((await other.goto(privateUrl))?.status()).toBe(404);
    await expect(other.getByText(name)).toHaveCount(0);
  } finally {
    await Promise.all([context.close(), otherContext.close()]);
  }
});

test("public actions survive image failures at phone width", async ({ browser }) => {
  const context = await browser.newContext({ ...devices["iPhone 13"], deviceScaleFactor: 1, viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    await page.route("**/_next/image?**", (route) => route.abort());
    await page.goto(app.baseURL + "/partners");
    await expect(page.getByRole("heading", { name: "Grow your travel business with Ghumioo" })).toBeVisible();
    await check(page, "supplier-image-fallback-390");
    await page.getByRole("link", { name: "Apply to become a supplier" }).first().tap();
    await expect(page.getByRole("heading", { name: "Supplier applications" })).toBeVisible();
    await page.goto(app.baseURL + "/custom-trips");
    await expect(page.getByRole("button", { name: "Continue planning" })).toBeVisible();
    await check(page, "bidding-image-fallback-390");
  } finally {
    await context.close();
  }
});
