import { readFile } from "node:fs/promises";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

const origin = process.env.GHUMIOO_TEST_DEMO_PREVIEW === "true" ? "http://127.0.0.1:3106" : "http://127.0.0.1:3105";
type Account = { key: string; email: string; password: string };

async function signIn(page: Page, key: string, next = "/account") {
  const accounts: Account[] = JSON.parse(await readFile(".local-demo/accounts.json", "utf8"));
  const account = accounts.find(({ key: candidate }) => candidate === key);
  if (!account) throw new Error(`Missing synthetic profile for ${key}`);
  await page.bringToFront();
  await page.goto(`${origin}/login?${new URLSearchParams({ next })}`);
  await page.getByLabel("Email address").fill(account.email);
  await page.getByLabel("Password", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(origin + next, { timeout: 35_000 });
}

async function portalPage(context: BrowserContext, account: string) {
  const page = await context.newPage();
  await signIn(page, account);
  await expect(page.getByRole("heading", { name: "My profile", exact: true })).toBeVisible();
  return page;
}

for (const { account, name, target } of [
  { account: "operator", name: "Platform operations", target: "/operations/foundation" },
  { account: "transport", name: "Supplier workspaces", target: "/supplier" },
]) {
  test(`one click opens ${name} with feedback under a delayed response`, async ({ context }) => {
    const page = await context.newPage();
    const traffic: { path: string; method: string; document: boolean }[] = [];
    page.on("request", request => {
      const url = new URL(request.url());
      if (url.origin === origin) traffic.push({ path: url.pathname, method: request.method(), document: request.isNavigationRequest() });
    });
    const session = page.waitForResponse(`${origin}/api/account/session`, { timeout: 40_000 });
    await signIn(page, account);
    await session;
    const entry = page.getByRole("link", { name: account === "operator" ? name : /^Supplier workspaces/ });
    await entry.focus();
    expect(traffic.filter(({ path }) => path === "/api/account/session")).toHaveLength(1);
    expect(traffic.filter(({ path }) => /^\/(supplier|operations)(\/|$)/.test(path))).toHaveLength(0);

    // Playwright locators wait for a pending document navigation to finish.
    // Observe the current document from inside the browser while its replacement is held.
    await page.evaluate((target) => {
      const observer = new MutationObserver(() => {
        const pending = [...document.querySelectorAll('[aria-live="polite"]')]
          .some(region => region.textContent === "Opening page…");
        if (pending) {
          console.debug(`portal-pending ${window.location.pathname} ${document.querySelectorAll("main").length}`);
          observer.disconnect();
          const link = document.querySelector<HTMLAnchorElement>(`a[href="${target}"]`);
          link?.click();
          link?.click();
        }
      });
      observer.observe(document.body, { subtree: true, childList: true, characterData: true });
    }, target);
    const delayed = Promise.withResolvers<void>();
    const destination = (url: URL) => url.pathname === target;
    await page.route(destination, async route => {
      await delayed.promise;
      await route.continue();
    });
    try {
      const pending = page.waitForEvent("console", message => message.text() === "portal-pending /account 1");
      await entry.click({ noWaitAfter: true });
      await pending;
      expect(page.url()).toBe(origin + "/account");
    } finally {
      delayed.resolve();
    }
    await expect(page).toHaveURL(origin + target);
    await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
    await expect(page.locator("main")).toHaveCount(1);
    expect(traffic.filter(({ path }) => path === target)).toEqual([{ path: target, method: "GET", document: true }]);
    expect(traffic.filter(({ path }) => (path.startsWith("/operations") || path.startsWith("/supplier")) && path !== target)).toHaveLength(0);
    await page.unroute(destination);

    await page.goBack();
    await expect(page).toHaveURL(origin + "/account");
    await page.goForward();
    await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  });
}

test("workspace opens once by touch and remains isolated across browser sessions", async ({ browser }) => {
  const supplier = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const traveller = await browser.newContext();
  try {
    const supplierPage = await portalPage(supplier, "transport");
    await supplierPage.getByRole("link", { name: /^Supplier workspaces/ }).tap();
    const workspace = supplierPage.getByRole("link", { name: /^Open workspace for / }).first();
    const path = await workspace.getAttribute("href");
    expect(path).toMatch(/^\/supplier\/[^/]+$/);
    await workspace.tap();
    await expect(supplierPage).toHaveURL(origin + path);
    const navigation = supplierPage.getByRole("navigation", { name: "Supplier workspace" });
    const mobileMenu = navigation.locator("details");
    await mobileMenu.locator("summary").press("Enter");
    const opportunities = mobileMenu.getByRole("link", { name: "Opportunities", exact: true });
    await opportunities.press("Enter");
    await expect(supplierPage).toHaveURL(origin + path + "/requests/customer");
    expect(await supplierPage.locator("main").count()).toBe(1);
    await supplierPage.getByRole("link", { name: "All workspaces", exact: true }).tap();
    await expect(supplierPage).toHaveURL(origin + "/supplier");
    await supplierPage.getByRole("link", { name: /^Open workspace for / }).first().tap();
    await expect(supplierPage).toHaveURL(origin + path);
    await supplierPage.goto(origin + path + "/requests/customer");

    const travellerPage = await portalPage(traveller, "traveller");
    await expect(travellerPage.getByRole("link", { name: /^Supplier workspaces/ })).toHaveCount(0);
    const denied = await travellerPage.goto(origin + path + "/requests/customer");
    expect(denied?.headers()["cache-control"]).toContain("no-store");
    await expect(travellerPage.getByRole("navigation", { name: "Supplier workspace" })).toHaveCount(0);
    await expect(supplierPage.getByRole("navigation", { name: "Supplier workspace" })).toBeVisible();

    const signedOutTab = await supplier.newPage();
    await signedOutTab.goto(origin + "/account");
    await signedOutTab.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(signedOutTab).toHaveURL(origin + "/");
    await supplierPage.reload();
    await expect(supplierPage).toHaveURL(/\/login\?next=/);
    await expect(supplierPage.getByRole("navigation", { name: "Supplier workspace" })).toHaveCount(0);
    const profile = await portalPage(supplier, "transport");
    const session = (await supplier.cookies(origin)).find(cookie => cookie.name.endsWith(".session_token"));
    expect(session).toBeDefined();
    await supplier.addCookies([{ ...session!, expires: Math.floor(Date.now() / 1000) - 1 }]);
    await profile.goto(origin + path);
    await expect(profile).toHaveURL(/\/login\?next=/);
  } finally {
    await Promise.all([supplier.close(), traveller.close()]);
  }
});

test("the hotel workspace keeps its name readable beside the workspace switcher", async ({ browser }) => {
  const supplier = await browser.newContext({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
  try {
    const page = await portalPage(supplier, "hotel-lakeside");
    const name = "Demo Lakeside Hotel";
    await page.getByRole("link", { name: /^Supplier workspaces/ }).tap();
    await page.getByRole("link", { name: `Open workspace for ${name}` }).tap();
    const sidebar = page.locator("aside").filter({ has: page.getByRole("navigation", { name: "Supplier workspace" }) });
    const label = sidebar.getByText(name, { exact: true });
    await expect(label).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const lines = await label.evaluate(element => {
      const text = document.createRange();
      text.selectNodeContents(element);
      return text.getClientRects().length;
    });
    expect(lines).toBeLessThanOrEqual(2);

    const switcher = sidebar.getByRole("link", { name: "All workspaces", exact: true });
    const labelBox = (await label.boundingBox())!;
    const switcherBox = (await switcher.boundingBox())!;
    expect(switcherBox.y).toBeGreaterThanOrEqual(labelBox.y + labelBox.height);
    expect(switcherBox.height).toBeGreaterThanOrEqual(44);
    await switcher.tap();
    await expect(page).toHaveURL(origin + "/supplier");
  } finally {
    await supplier.close();
  }
});
