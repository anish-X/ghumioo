import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { categories } from "../../src/config/categories";
import { fixturePassword, startFoundation } from "../support/foundation";

const workspace = "/operations/foundation/website-content";
const heading = "नेपालमा नयाँ यात्रा खोज्नुहोस्";
const announcement = "Synthetic notice for the local editorial rehearsal.";

async function captureEditor(page: Page, testInfo: TestInfo) {
  for (const [width, height] of [[390, 844], [768, 1024], [1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const result = await new AxeBuilder({ page }).include("#operations-main")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(result.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target) }))).toEqual([]);
    await page.locator("#operations-main").screenshot({ path: testInfo.outputPath(`editor-${width}.png`), animations: "disabled" });
  }
}

test("passkey operator edits, previews, publishes and restores synthetic website content", async ({ browser }, testInfo) => {
  test.setTimeout(180_000);
  const app = await startFoundation(3269, true, false, false, false, false, {
    hostname: "localhost", platformFixtures: false,
  });
  try {
    const [operator, customer] = await Promise.all([app.provision(undefined, "Synthetic editor"), app.provision()]);
    await app.admin.query('INSERT INTO platform_administrator (user_id) SELECT id FROM "user" WHERE email = $1', [operator.email]);
    async function signIn(email: string) {
      const context = await browser.newContext({ hasTouch: true, viewport: { width: 1440, height: 900 },
        extraHTTPHeaders: app.headersFor(app.newIp()) });
      const page = await context.newPage();
      await page.goto(app.baseURL + "/login");
      await page.getByLabel("Email address").fill(email);
      await page.getByLabel("Password", { exact: true }).fill(fixturePassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).tap();
      await expect(page).toHaveURL(app.baseURL + "/account");
      return page;
    }

    const outsider = await signIn(customer.email);
    const viewer = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await viewer.goto(app.baseURL + workspace);
    await expect(viewer).toHaveURL(/\/login\?/);
    expect((await outsider.goto(app.baseURL + workspace))?.status()).toBe(404);
    const editor = await signIn(operator.email);
    await editor.goto(app.baseURL + workspace);
    await expect(editor).toHaveURL(/\/account\/security\?operator=1/);
    const cdp = await editor.context().newCDPSession(editor);
    await cdp.send("WebAuthn.enable");
    await cdp.send("WebAuthn.addVirtualAuthenticator", { options: {
      protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true,
      isUserVerified: true, automaticPresenceSimulation: true,
    } });
    const code = execFileSync(process.execPath, ["scripts/operator-security.mjs", "--test", "enroll", operator.email], {
      encoding: "utf8", env: { ...process.env, NODE_ENV: "test", MIGRATION_DATABASE_URL: process.env.TEST_MIGRATION_DATABASE_URL },
    }).trim().split("\n").at(-1)!;
    await editor.getByLabel("One-time enrollment code").fill(code);
    await editor.getByRole("button", { name: "Register first authenticator" }).tap();
    await expect(editor.getByText("Authenticator enrolled.")).toBeVisible();
    await editor.getByRole("button", { name: "Verify authenticator", exact: true }).tap();
    await expect(editor).toHaveURL(app.baseURL + workspace);
    const entry = editor.getByRole("main");
    for (const category of categories) {
      await expect(entry.getByRole("link", { name: category.name, exact: true })).toBeVisible();
      expect((await viewer.request.get(app.baseURL + category.route)).status()).toBe(200);
    }
    await entry.getByRole("link", { name: "Homepage", exact: true }).tap();
    await expect(editor.getByRole("heading", { name: "Edit Homepage" })).toBeVisible();
    await viewer.goto(app.baseURL + "/");
    await expect(viewer.getByRole("heading", { name: "Explore Nepal", exact: true })).toBeVisible();
    await viewer.locator('[data-slot="homepage-hero"]').screenshot({ path: testInfo.outputPath("homepage-baseline-390.png"), animations: "disabled" });
    await editor.getByRole("link", { name: "Preview built-in content" }).tap();
    await expect(editor.getByRole("heading", { name: "Explore Nepal", exact: true })).toBeVisible();
    await editor.getByRole("link", { name: "Back to editor" }).tap();
    await editor.setViewportSize({ width: 390, height: 844 });
    const title = editor.getByLabel("Page heading");
    await editor.getByRole("button", { name: "Save draft" }).tap();
    await expect(editor.getByRole("heading", { name: "Saved revision 1" })).toBeVisible();
    // Store a second revision with real text and exercise keyboard and validation feedback.
    await title.focus();
    await expect(title).toBeFocused();
    await editor.keyboard.press("Tab");
    await expect(editor.getByLabel("Introduction")).toBeFocused();
    await editor.getByLabel("Hero image").selectOption("kathmandu");
    await editor.getByLabel("Announcement destination").selectOption("partners");
    await title.fill("<b>Unsupported markup</b>");
    await editor.getByRole("button", { name: "Save draft" }).tap();
    await expect(editor.getByRole("alert")).toBeVisible();
    await expect(editor.getByLabel("Hero image")).toHaveValue("kathmandu");
    await expect(editor.getByLabel("Announcement destination")).toHaveValue("partners");
    await title.fill(heading);
    await editor.getByLabel("Introduction").fill("नेपाल".repeat(44));
    await editor.getByLabel("Homepage announcement").fill(announcement);
    await editor.getByLabel("Announcement destination").selectOption("help");
    await editor.getByRole("button", { name: "Save draft" }).tap();
    await expect(editor.getByRole("heading", { name: "Saved revision 2" })).toBeVisible();
    await expect(editor.getByLabel("Hero image")).toHaveValue("kathmandu");
    await expect(editor.getByLabel("Announcement destination")).toHaveValue("help");
    await captureEditor(editor, testInfo);
    await viewer.reload();
    await expect(viewer.getByRole("heading", { name: heading })).toHaveCount(0);

    await editor.setViewportSize({ width: 390, height: 844 });
    const preview = await editor.getByRole("link", { name: "Preview saved revision" }).getAttribute("href");
    expect(preview).toBe(`${workspace}/home/preview/2`);
    const previewResponse = await editor.request.get(app.baseURL + preview);
    expect(previewResponse.headers()["cache-control"]).toContain("no-store");
    expect((await outsider.request.get(app.baseURL + preview)).status()).toBe(404);
    const signedOut = await viewer.request.get(app.baseURL + preview, { maxRedirects: 0 });
    expect(signedOut.headers().location).toMatch(/^\/login\?/);
    expect(await signedOut.text()).not.toContain(heading);
    await editor.getByRole("link", { name: "Preview saved revision" }).tap();
    await expect(editor.getByRole("heading", { name: heading })).toBeVisible();
    await expect(editor.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    expect(await editor.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    const hero = editor.locator('[data-slot="homepage-hero"]');
    await hero.screenshot({ path: testInfo.outputPath("homepage-preview-390.png"), animations: "disabled" });
    await editor.getByRole("link", { name: "Back to editor" }).tap();

    async function confirm(button: string, confirmation: string) {
      await editor.getByRole("button", { name: button, exact: true }).tap();
      await editor.getByRole("dialog").getByRole("button", { name: confirmation }).tap();
    }
    await confirm("Publish revision", "Confirm publication");
    await expect(editor.getByText("Published revision 2", { exact: true }).first()).toBeVisible();
    await viewer.reload();
    await expect(viewer.getByRole("heading", { name: heading })).toBeVisible();
    const notice = viewer.getByRole("complementary", { name: "Announcement" });
    await expect(notice.getByText(announcement)).toBeVisible();
    await expect(notice.getByRole("link", { name: "Help" })).toHaveAttribute("href", "/help");
    await expect(viewer.getByRole("navigation", { name: "Homepage categories" }).getByRole("link", { name: "Attraction Tickets" })).toHaveAttribute("href", "/categories/attraction-tickets");

    await title.fill("Second published synthetic headline");
    await editor.getByRole("button", { name: "Save draft" }).tap();
    await expect(editor.getByRole("heading", { name: "Saved revision 4" })).toBeVisible();
    await app.admin.query(`UPDATE operator_assurance SET verified_at=now()-interval '6 minutes',
      expires_at=now()+interval '20 minutes' WHERE user_id=(SELECT id FROM "user" WHERE email=$1)`, [operator.email]);
    await confirm("Publish revision", "Confirm publication");
    await expect(editor).toHaveURL(/\/account\/security\?operator=recent/);
    await viewer.reload();
    await expect(viewer.getByRole("heading", { name: heading })).toBeVisible();
    await editor.getByRole("button", { name: "Verify authenticator again" }).tap();
    await expect(editor).toHaveURL(app.baseURL + workspace + "/home");
    await confirm("Publish revision", "Confirm publication");
    await expect(editor.getByText("Published revision 4", { exact: true }).first()).toBeVisible();
    await viewer.reload();
    await expect(viewer.getByRole("heading", { name: "Second published synthetic headline" })).toBeVisible();
    await confirm("Restore revision 2", "Confirm restoration");
    const restored = editor.getByRole("listitem").filter({ hasText: /Restored revision 2/ });
    await expect(restored.getByText(/Nepal time · Current/)).toBeVisible();
    await viewer.reload();
    await expect(viewer.getByRole("heading", { name: heading })).toBeVisible();

    await editor.goto(app.baseURL + workspace + "/attraction-tickets");
    await editor.getByLabel("Page heading").fill("Explore Nepal attractions");
    await editor.getByLabel("Search engine title").fill("Attractions in Nepal");
    await editor.getByLabel("Search engine description").fill("Local editorial SEO verification.");
    await editor.getByRole("button", { name: "Save draft" }).tap();
    await expect(editor.getByRole("heading", { name: "Saved revision 1" })).toBeVisible();
    await confirm("Publish revision", "Confirm publication");
    await expect(editor.getByText("Published revision 1", { exact: true }).first()).toBeVisible();
    await viewer.goto(app.baseURL + "/categories/attraction-tickets");
    await expect(viewer.getByRole("heading", { name: "Explore Nepal attractions" })).toBeVisible();
    await expect(viewer).toHaveTitle("Attractions in Nepal · Ghumioo");
    await expect(viewer.locator('meta[name="description"]')).toHaveAttribute("content", "Local editorial SEO verification.");
    await expect(viewer.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/categories\/attraction-tickets$/);
    await expect(viewer.getByRole("search", { name: "Search Attraction Tickets" })).toBeVisible();
    expect(await viewer.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

    await editor.goto(app.baseURL + workspace + "/help");
    await editor.getByLabel("Page heading").fill("Help with your Nepal trip");
    await editor.getByLabel("Browsing link label").fill("Find a destination");
    await editor.getByRole("button", { name: "Save draft" }).tap();
    await expect(editor.getByRole("heading", { name: "Saved revision 1" })).toBeVisible();
    await confirm("Publish revision", "Confirm publication");
    await expect(editor.getByText("Published revision 1", { exact: true }).first()).toBeVisible();
    await viewer.goto(app.baseURL + "/help");
    await expect(viewer.getByRole("heading", { name: "Help with your Nepal trip" })).toBeVisible();
    await expect(viewer.getByRole("link", { name: "Find a destination" })).toHaveAttribute("href", "/search?type=destination");
    await Promise.all([editor.context().close(), viewer.context().close(), outsider.context().close()]);
  } finally {
    await app.close();
  }
});
