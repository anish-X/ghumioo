import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test, type Page } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { fixtureAddress, fixturePassword, fixturePhone, startFoundation } from "../support/foundation";

let app: Awaited<ReturnType<typeof startFoundation>>;
const evidence = process.env.GHUMIOO_QA_EVIDENCE ? resolve(process.env.GHUMIOO_QA_EVIDENCE, "foundation") : resolve("references/recovery/marketplace-foundation");
const futureDate = () => {
  const next = new Date();
  next.setUTCDate(next.getUTCDate() + 10);
  return next.toISOString().slice(0, 10);
};

test.beforeAll(async () => {
  await mkdir(evidence, { recursive: true });
  app = await startFoundation(3102, true);
});

test.afterAll(async () => app?.close());

async function check(page: Page, file?: string) {
  await expect(page).toHaveTitle(/\S/);
  await page.evaluate(() => document.fonts.ready);
  const accessibility = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(accessibility.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target, failureSummary }) => ({ target, failureSummary })) }))).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0);
  if (file) await page.screenshot({ path: resolve(evidence, `${file}.png`), fullPage: true, animations: "disabled" });
}

async function logIn(page: Page, email: string, path = "/login") {
  await page.goto(`${app.baseURL}${path}`);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(fixturePassword);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

test("traveller registers, verifies, edits a profile and returns to the anonymous charter handoff", async ({ page }) => {
  await page.setExtraHTTPHeaders(app.headersFor(app.newIp()));
  await page.setViewportSize({ width: 1440, height: 900 });
  const email = fixtureAddress();
  const charter = `/custom-trips?origin=kathmandu&destination=pokhara&fromDate=${futureDate()}&fromTime=09%3A30&passengers=24&bags=12&source=bus-rentals&vehicle=coach&itinerary=return&listing=unknown&notes=private`;
  await page.goto(app.baseURL + charter);
  await expect(page.getByText("24 passengers", { exact: true })).toBeVisible();
  await expect(page.getByText("09:30 Nepal time", { exact: true })).toBeVisible();
  await expect(page.getByText("Charter example", { exact: true })).toHaveCount(0);
  const cta = page.getByRole("main").getByRole("link", { name: "Sign in", exact: true });
  expect(await cta.getAttribute("href")).not.toMatch(/unknown|private|notes/);
  await cta.click();
  await expect(page.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();
  await check(page, "desktop-sign-in");
  await page.getByRole("main").getByRole("link", { name: "Create an account" }).click();
  await expect(page.getByRole("heading", { name: "Create your Ghumioo account" })).toBeVisible();
  await check(page, "desktop-registration");

  await page.getByLabel("Full name").fill("Charter traveller");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Mobile number").fill(fixturePhone().replace("+977", ""));
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Verify your email" })).toBeVisible();
  await expect(page.getByText(email, { exact: true })).toBeVisible();
  await page.goto(await app.mailLink(email, "/verify-email/confirm"));
  await page.getByLabel("New password").fill(fixturePassword);
  await page.getByRole("button", { name: "Verify email and create account" }).click();
  await expect(page.getByRole("status")).toContainText("Email verified");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(fixturePassword);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Verify your mobile number" })).toBeVisible();
  await page.getByRole("link", { name: "Verify later" }).click();
  await expect(page).toHaveURL(/\/custom-trips\?.*passengers=24/);
  await expect(page.getByText("Request submission is not available yet.", { exact: false })).toBeVisible();
  await expect(page.getByText("Return trip", { exact: true })).toBeVisible();
  await expect(page.getByText("12 bags", { exact: true })).toBeVisible();
  await expect(page.getByText("Charter example", { exact: true })).toHaveCount(0);
  await check(page, "desktop-charter-return");

  await page.getByRole("button", { name: "Account", exact: true }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("menuitem", { name: "My profile" }).click();
  await expect(page.getByRole("heading", { name: "My profile" })).toBeVisible();
  await page.getByLabel("Display name").fill("Geometry Traveller");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("status")).toContainText("Profile saved");
  await page.reload();
  await expect(page.getByLabel("Display name")).toHaveValue("Geometry Traveller");
  // Mask the generated test address in durable visual evidence.
  await page.evaluate(() => { const email = document.querySelector("main dd"); if (email) email.textContent = "traveller@example.test"; });
  await check(page, "desktop-profile");
  await page.setViewportSize({ width: 768, height: 1024 });
  await check(page, "tablet-profile");
  await page.goto(app.baseURL + "/trips");
  await expect(page.getByRole("heading", { name: "My Trips" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "My account" })).toBeVisible();
  await page.goto(app.baseURL + "/account/saved");
  await expect(page.getByRole("navigation", { name: "My account" })).toBeVisible();
  await page.goto(app.baseURL + "/account");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(app.baseURL + "/");
  await page.goto(app.baseURL + "/account");
  await expect(page).toHaveURL(app.baseURL + "/login");
});

test("organization onboarding and membership can be exercised by touch", async ({ browser }) => {
  const admin = await app.provision(fixtureAddress(), "Platform administrator");
  const owner = await app.provision(fixtureAddress(), "Organization owner");
  const invitee = await app.provision(fixtureAddress(), "Organization member");
  await app.admin.query('INSERT INTO platform_administrator (user_id) SELECT id FROM "user" WHERE email = $1', [admin.email]);

  const context = await browser.newContext({ ...devices["iPhone 13"], reducedMotion: "reduce", extraHTTPHeaders: app.headersFor(app.newIp()), viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  try {
    await page.goto(app.baseURL + "/login?next=https%3A%2F%2Fexample.invalid");
    await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeEnabled();
    await check(page, "phone-sign-in");
    await page.getByLabel("Email address").fill(admin.email);
    await page.getByLabel("Password", { exact: true }).fill("Wrong test password 123");
    await page.getByRole("button", { name: "Sign in", exact: true }).tap();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("The email or password is incorrect");
    await page.getByLabel("Email address").fill("traveller@example.test");
    await check(page, "phone-invalid-sign-in");

    await logIn(page, admin.email, "/login?next=https%3A%2F%2Fexample.invalid");
    await expect(page).toHaveURL(app.baseURL + "/account");
    await page.evaluate(() => { const email = document.querySelector("main dd"); if (email) email.textContent = "operator@example.test"; });
    await check(page, "phone-profile");
    await page.getByRole("link", { name: "Platform operations" }).tap();
    const operations = page.getByRole("navigation", { name: "Operations navigation" });
    await operations.locator("summary").tap();
    await operations.getByRole("link", { name: "Supplier organizations" }).tap();
    await expect(page.getByRole("heading", { name: "Supplier organizations", exact: true })).toBeVisible();
    const organizationTitle = `Pokhara Group Travel ${randomBytes(3).toString("hex")}`;
    await page.getByLabel("Organization display name").fill(organizationTitle);
    await page.getByLabel("Business name").fill("Pokhara Group Travel Ltd");
    await page.getByLabel("Verified owner email").fill(owner.email);
    await page.getByRole("button", { name: "Create organization" }).tap();
    await expect(page.getByRole("heading", { name: organizationTitle })).toBeVisible();
    await check(page, "phone-platform-operations");

    await context.clearCookies();
    await logIn(page, owner.email, "/login?next=%2Faccount%2Forganizations");
    await page.getByRole("link", { name: organizationTitle }).tap();
    await expect(page.getByRole("heading", { name: organizationTitle })).toBeVisible();
    await check(page, "phone-organization-owner");
    const desktop = await browser.newContext({
      viewport: { width: 1440, height: 900 }, reducedMotion: "reduce", storageState: await context.storageState(),
    });
    try {
      const workspace = await desktop.newPage();
      await workspace.goto(page.url());
      await expect(workspace.getByRole("heading", { name: organizationTitle })).toBeVisible();
      await check(workspace, "desktop-organization-owner");
    } finally {
      await desktop.close();
    }
    await page.getByLabel("Recipient email").fill(invitee.email);
    await page.getByRole("button", { name: "Create invitation" }).tap();
    await expect(page.getByText("Share this one-time code privately.", { exact: false })).toBeVisible();
    const code = await page.locator("main code").textContent() ?? "";

    await context.clearCookies();
    await logIn(page, invitee.email, "/login?next=%2Faccount%2Forganizations");
    await expect(page.getByText("You have no active organizations.")).toBeVisible();
    await check(page, "phone-organization-empty");
    await page.getByLabel("Invitation code").fill(code);
    await page.getByRole("button", { name: "Accept invitation" }).tap();
    await expect(page.getByRole("heading", { name: organizationTitle })).toBeVisible();
    await expect(page.getByRole("button", { name: "Create invitation" })).toHaveCount(0);
    await check(page, "phone-organization-member");
    await page.getByRole("button", { name: "Open marketplace navigation" }).tap();
    await expect(page.getByRole("dialog").getByRole("link", { name: "My profile" })).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "Sign out" }).tap();
    await expect(page).toHaveURL(app.baseURL + "/");
  } finally {
    await context.close();
  }
});

test("traveller resets a password through a local email link and returns to the account", async ({ page }) => {
  const person = await app.provision();
  await page.setExtraHTTPHeaders(app.headersFor(app.newIp()));
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto(app.baseURL + "/login");
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await expect(page.getByRole("heading", { name: "Forgot password", exact: true })).toBeVisible();
  await page.getByLabel("Email address").fill(person.email);
  await page.getByRole("button", { name: "Send reset email" }).click();
  await expect(page.getByRole("status")).toContainText("If the address is linked to an active account");
  await page.goto(await app.mailLink(person.email, "/reset-password"));
  await expect(page.getByRole("heading", { name: "Reset password" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save new password" })).toBeEnabled();
  await check(page, "tablet-reset-password");
  const password = "My securely reset password 123!";
  await page.getByLabel("New password").fill(password);
  await page.getByRole("button", { name: "Save new password" }).click();
  await expect(page.getByRole("status")).toContainText("Password updated");
  await page.getByLabel("Email address").fill(person.email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(app.baseURL + "/account");
});
