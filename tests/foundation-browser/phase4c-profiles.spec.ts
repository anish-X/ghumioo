import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type BrowserContext, type Page, type TestInfo } from "@playwright/test";
import { quotationPath } from "../../src/features/quotations/contract";
import { fixturePassword, startFoundation } from "../support/foundation";
import { approveFixtureSupplier, fixtureUserId } from "../support/opportunities";
import { packageAgency, packageFixtureFlags, packageGrants, packageRequest, preparePackageReviewer } from "../support/package-quotations";

type Foundation = Awaited<ReturnType<typeof startFoundation>>;
type Fixture = Awaited<ReturnType<Foundation["provision"]>>;

async function browserSession(browser: Browser, app: Foundation, actor?: Fixture) {
  const context = await browser.newContext({
    extraHTTPHeaders: app.headersFor(app.newIp()), viewport: { width: 390, height: 844 }, hasTouch: true,
  });
  if (actor) {
    const [name, ...value] = actor.session.get("cookie")!.split("=");
    await context.addCookies([{ url: app.baseURL, name: name!, value: value.join("=") }]);
  }
  return context;
}

async function capture(page: Page, testInfo: TestInfo, name: string, email?: string) {
  for (const [width, height] of [[390, 844], [768, 1024], [1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready);
    await expect(page.getByRole("main")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(result.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) }))).toEqual([]);
    await page.screenshot({ path: testInfo.outputPath(`${name}-${width}.png`), fullPage: true,
      mask: email ? [page.getByText(email, { exact: true })] : [] });
  }
  // Emulate a 780 × 920 display at 200% browser zoom, including viewport reflow.
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 390, height: 460, deviceScaleFactor: 2, mobile: false, screenWidth: 780, screenHeight: 920,
    });
    expect(await page.evaluate(() => [innerWidth, devicePixelRatio])).toEqual([390, 2]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally {
    await cdp.send("Emulation.clearDeviceMetricsOverride");
    await cdp.detach();
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

test("the customer edits personal details and sees only their own verification state", async ({ browser }, testInfo) => {
  const app = await startFoundation(3258, true);
  const context = await browserSession(browser, app);
  try {
    const displayName = "साझा नेपाल यात्रा तथा हिमाली संस्कृति अन्वेषण समूह";
    const [customer, other] = await Promise.all([
      app.provision(undefined, "Sajha Traveller", {}, { verifyPhone: false }), app.provision(),
    ]);
    const page = await context.newPage();
    await page.goto(app.baseURL + "/account");
    expect(new URL(page.url()).pathname).toBe("/login");
    await page.getByLabel("Email address").fill(customer.email);
    await page.getByLabel("Password", { exact: true }).fill(fixturePassword);
    await page.getByRole("button", { name: "Sign in", exact: true }).tap();
    await expect(page).toHaveURL(app.baseURL + "/account");
    const personal = page.getByRole("region", { name: "Personal information" });
    const input = personal.getByLabel("Display name");
    await input.focus();
    await expect(input).toBeFocused();
    await input.fill("   ");
    await page.getByRole("button", { name: "Save profile" }).press("Enter");
    await expect(personal.getByRole("alert")).toHaveText(/Enter a display name/);
    await input.fill(displayName);
    await page.getByRole("button", { name: "Save profile" }).press("Enter");
    await expect(personal.getByText("Profile saved.")).toBeVisible();
    await expect(page.getByText(displayName, { exact: true })).toBeVisible();
    await expect(personal.getByText("Unverified", { exact: true })).toBeVisible();
    await expect(page.getByText(other.email, { exact: true })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "View my requests" })).toHaveAttribute("href", "/account/travel-requests");
    await capture(page, testInfo, "customer-profile", customer.email);

    await page.getByRole("region", { name: "Sign-in and security" }).getByRole("link", { name: "Account security" }).tap();
    await expect(page).toHaveURL(app.baseURL + "/account/security");
    await expect(page.getByRole("link", { name: "Reset your password" })).toHaveAttribute("href", "/forgot-password?next=%2Faccount%2Fsecurity");
    await expect(page.getByRole("heading", { name: "Administrator authenticator app" })).toHaveCount(0);
    const unownedProfile = await browserSession(browser, app, other);
    try {
      const visitor = await unownedProfile.newPage();
      await visitor.goto(app.baseURL + `/account?user=${encodeURIComponent(customer.email)}`);
      await expect(visitor.getByText(displayName, { exact: true })).toHaveCount(0);
      await expect(visitor.getByText(other.email, { exact: true })).toBeVisible();
      await visitor.getByRole("navigation", { name: "Account shortcuts" }).getByRole("link", { name: /My organizations/ }).tap();
      await expect(visitor.getByText(/You have no active organizations/)).toBeVisible();
    } finally { await unownedProfile.close(); }
  } finally {
    await context.close();
    await app.close();
  }
});

test("organization roles, the agency entry and a live package stay within their own workspace", async ({ browser }, testInfo) => {
  test.setTimeout(120_000);
  const saved = Object.fromEntries(Object.keys(packageFixtureFlags).map(key => [key, process.env[key]]));
  Object.assign(process.env, packageFixtureFlags);
  const app = await startFoundation(3259, true, true, false, true, true).finally(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const contexts: BrowserContext[] = [];
  try {
    const [owner, admin, member, traveller, reviewer] = await Promise.all([
      app.provision(), app.provision(undefined, "Sajha Administrator"), app.provision(undefined, "Sajha Member"),
      app.provision(), app.provision(),
    ]);
    const userId = ({ email }: Fixture) => fixtureUserId(app.admin, email);
    const [ownerId, adminId, memberId, travellerId, reviewerId] = await Promise.all([
      userId(owner), userId(admin), userId(member), userId(traveller), userId(reviewer),
    ]);
    const categories = ["tours-experiences", "hotels-stays", "bus-rentals"] as const;
    await preparePackageReviewer(app.admin, reviewerId);
    const business = "साझा नेपाल ट्राभल तथा हिमाली सम्पदा भ्रमण सेवा";
    const supplier = await packageAgency(app.admin, ownerId, reviewerId, business, [...categories]);
    const second = await approveFixtureSupplier(app.admin, ownerId, "Sajha Lakeside Travel", [
      { category: "tours-experiences", destinations: ["pokhara"] },
    ]);
    const agency = (await app.admin.query<{ id: string }>(
      "INSERT INTO organization(type,display_name) VALUES ('agency','Sajha Agency') RETURNING id",
    )).rows[0]!.id;
    await app.admin.query(`INSERT INTO organization_membership(organization_id,user_id,role)
      VALUES ($1,$2,'admin'),($1,$3,'member'),($4,$5,'owner')`, [supplier, adminId, memberId, agency, ownerId]);
    const request = await packageRequest(app.admin, travellerId, [...categories]);

    const ownerContext = await browserSession(browser, app, owner);
    const adminContext = await browserSession(browser, app, admin);
    const memberContext = await browserSession(browser, app, member);
    const travellerContext = await browserSession(browser, app, traveller);
    contexts.push(ownerContext, adminContext, memberContext, travellerContext);
    const page = await ownerContext.newPage();
    const coordinator = await adminContext.newPage();
    const guest = await memberContext.newPage();
    const customer = await travellerContext.newPage();
    const supplierPath = `/supplier/${supplier}`;
    const agencyPath = `/account/organizations/${agency}`;

    await page.goto(app.baseURL + "/account");
    await page.getByRole("navigation", { name: "Workspaces" }).getByRole("link", { name: "Supplier workspaces" }).tap();
    await expect(page).toHaveURL(app.baseURL + "/supplier");
    await expect(page.getByRole("link", { name: "Open workspace for Sajha Agency" })).toHaveCount(0);
    await capture(page, testInfo, "supplier-chooser");
    await page.getByRole("link", { name: `Open workspace for ${business}` }).tap();
    await expect(page).toHaveURL(app.baseURL + supplierPath);
    await expect(page.getByRole("link", { name: "Manage listing drafts" })).toHaveAttribute("href", supplierPath + "/listings");
    await expect(page.getByRole("link", { name: "Open package quotation" })).toHaveCount(0);
    await page.getByRole("link", { name: "View business profile" }).tap();
    await expect(page).toHaveURL(app.baseURL + supplierPath + "/business");
    await expect(page.getByText("Supplier name shown on published listings")).toBeVisible();
    await capture(page, testInfo, "supplier-business");
    await page.getByRole("link", { name: "Switch organization" }).tap();
    await page.getByRole("link", { name: "Open workspace for Sajha Lakeside Travel" }).tap();
    await expect(page).toHaveURL(app.baseURL + `/supplier/${second}`);

    await page.goto(app.baseURL + "/account/organizations");
    await page.getByRole("link", { name: "Sajha Agency" }).tap();
    await expect(page).toHaveURL(app.baseURL + agencyPath);
    await expect(page.getByText("Agency organization", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Open supplier workspace" })).toHaveCount(0);
    await capture(page, testInfo, "agency-organization");
    expect((await guest.goto(app.baseURL + agencyPath))?.status()).toBe(404);
    expect((await guest.goto(app.baseURL + `/supplier/${second}/business`))?.status()).toBe(404);

    await coordinator.goto(app.baseURL + supplierPath + "/team");
    await expect(coordinator.getByLabel("Invitation role").locator("option")).toHaveText(["member"]);
    await page.goto(app.baseURL + supplierPath + "/team");
    await expect(page.getByLabel("Invitation role").locator("option")).toHaveText(["member", "admin"]);
    await guest.goto(app.baseURL + supplierPath + "/team");
    await expect(guest.getByText("Your role is member.")).toBeVisible();
    await expect(guest.getByRole("button", { name: "Create invitation" })).toHaveCount(0);
    await guest.screenshot({ path: testInfo.outputPath("supplier-member-390.png"), fullPage: true });
    expect((await guest.goto(app.baseURL + supplierPath + "/listings"))?.status()).toBe(404);

    await customer.goto(`${app.baseURL}/account/travel-requests/${request}`);
    await customer.getByRole("checkbox", { name: /I agree/ }).check();
    await customer.getByRole("button", { name: "Save sharing consent" }).click();
    await expect(customer.getByText(/Consent is recorded/)).toBeVisible();
    await customer.getByRole("link", { name: "Compare package quotations" }).click();
    await expect.poll(async () => (await packageGrants(app.admin, request)).map(({ organization }) => organization)).toContain(supplier);
    const grant = (await packageGrants(app.admin, request)).find(({ organization }) => organization === supplier)!;
    await page.goto(app.baseURL + supplierPath);
    const packageLink = page.getByRole("link", { name: "Open package quotation" });
    await expect(packageLink).toHaveAttribute("href", quotationPath(supplier, grant.id));
    await page.getByRole("region", { name: "Complete trip packages" }).screenshot({
      path: testInfo.outputPath("qualified-package-entry-390.png"),
    });
    await packageLink.tap();
    await expect(page).toHaveURL(app.baseURL + quotationPath(supplier, grant.id));
    await expect(page.getByRole("heading", { name: "Complete package quotation" })).toBeVisible();
    await guest.goto(app.baseURL + supplierPath);
    await expect(guest.getByRole("link", { name: "Open package quotation" })).toHaveCount(0);
    expect((await guest.goto(app.baseURL + quotationPath(supplier, grant.id)))?.status()).toBe(404);

    await page.goto(app.baseURL + supplierPath + "/team");
    const memberRow = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: /Sajha Member/ }) });
    await memberRow.getByRole("button", { name: "Revoke membership" }).click();
    await expect(memberRow).toHaveCount(0);
    expect((await guest.goto(app.baseURL + supplierPath + "/team"))?.status()).toBe(404);
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    await app.close();
  }
});

test("operator identity and authenticator requirements appear only for the operator", async ({ browser }, testInfo) => {
  const app = await startFoundation(3260, true, false, false, false, false, { hostname: "localhost", platformFixtures: false, operatorTotp: true });
  const contexts: BrowserContext[] = [];
  try {
    const [operator, customer] = await Promise.all([app.provision(undefined, "साझा समीक्षा सञ्चालन समूह"), app.provision()]);
    await app.admin.query('INSERT INTO platform_administrator(user_id) SELECT id FROM "user" WHERE email=$1', [operator.email]);
    const context = await browserSession(browser, app, operator);
    const unrelated = await browserSession(browser, app, customer);
    contexts.push(context, unrelated);
    const page = await context.newPage();
    await page.goto(app.baseURL + "/account");
    await page.getByRole("navigation", { name: "Workspaces" }).getByRole("link", { name: "Platform operations" }).tap();
    await expect(page).toHaveURL(/\/account\/security\?operator=1/);
    await expect(page.getByText("Platform operator account")).toBeVisible();
    await expect(page.getByText("Verified sign-in email", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Administrator authenticator app" })).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Authenticator-app enrollment code" })).toBeVisible();
    await capture(page, testInfo, "operator-security", operator.email);

    const visitor = await unrelated.newPage();
    await visitor.goto(app.baseURL + "/account/security?operator=1");
    await expect(visitor.getByText("Platform operator account")).toHaveCount(0);
    await expect(visitor.getByRole("heading", { name: "Administrator authenticator app" })).toHaveCount(0);
    expect((await visitor.request.get(app.baseURL + "/operations/foundation")).status()).toBe(404);
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    await app.close();
  }
});
