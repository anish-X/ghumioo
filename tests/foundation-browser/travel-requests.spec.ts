import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { fixturePassword, startFoundation } from "../support/foundation";

let app: Awaited<ReturnType<typeof startFoundation>>;
const evidence = process.env.GHUMIOO_QA_EVIDENCE ?? "references/recovery/supplier-onboarding/after";
const design = `${evidence}/public-viewports`;
const bidding = `${evidence}/customer-bidding`;

test.beforeAll(async () => {
  await Promise.all([mkdir(design, { recursive: true }), mkdir(bidding, { recursive: true })]);
  app = await startFoundation(3104, true, true);
});
test.afterAll(async () => app?.close());

async function a11y(page: Page, screenshot?: string) {
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(result.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) }))).toEqual([]);
  if (screenshot) await page.screenshot({ path: screenshot, fullPage: true, animations: "disabled" });
}

async function signIn(page: Page, email: string) {
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(fixturePassword);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

async function choosePlace(page: Page, label: string, name: string) {
  const field = page.getByRole("combobox", { name: label, exact: true });
  await field.click();
  await expect(field).toHaveAttribute("aria-expanded", "true");
  await field.fill(name);
  await field.press("ArrowDown");
  await field.press("Enter");
  await expect(field).toHaveValue(name);
}

const viewports = [
  [1440, 900], [1280, 800], [768, 1024], [390, 844], [360, 800], [320, 568], [360, 450], [667, 375],
] as const;

test("Travel Bidding and supplier landings have actionable links, accessible layouts and accurate status", async ({ browser }) => {
  test.setTimeout(120_000);
  for (const [width, height] of viewports) {
    const ctx = await browser.newContext({
      ...(width < 768 ? { ...devices["iPhone 13"], deviceScaleFactor: 1 } : {}), viewport: { width, height }, reducedMotion: "reduce",
    });
    try {
      const page = await ctx.newPage();
      for (const route of ["/custom-trips", "/partners"]) {
        await page.goto(app.baseURL + route);
        await a11y(page, `${design}/${route.slice(1)}-${width}x${height}.png`);
      }
      if (width === 390) {
        const apply = page.getByRole("link", { name: "Apply to become a supplier" }).first();
        await apply.tap();
        await expect(page).toHaveURL(/\/partners\/apply$/);
        await expect(page.getByText("You can prepare and save a private draft.", { exact: false })).toBeVisible();
        await expect(page.getByRole("link", { name: "Partner sign in" })).toHaveAttribute("href", /next=%2Fsupplier/);
      }
    } finally {
      await ctx.close();
    }
  }
});

test("anonymous inspiration becomes a persistent draft and a submitted private request", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const user = await app.provision();
  const other = await app.provision();
  await page.setExtraHTTPHeaders(app.headersFor(app.newIp()));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(app.baseURL + "/custom-trips");
  await page.getByRole("article").filter({ hasText: "On the road to Mustang" }).getByRole("link", { name: "Use this trip idea" }).click();
  await expect(page.getByRole("combobox", { name: "Destination", exact: true })).toHaveValue("mustang");
  await expect(page.getByLabel("Duration (days)")).toHaveValue("5");
  const slider = page.getByRole("slider", { name: "Budget slider in NPR" });
  await slider.focus();
  await page.keyboard.press("End");
  await expect(page.getByLabel("Estimated total budget (NPR)")).toHaveValue("250000");
  await page.getByLabel("Estimated total budget (NPR)").fill("350000.50");
  await page.getByRole("button", { name: "Continue planning" }).click();
  await expect(page).toHaveURL(/\/login\?next=/);
  await signIn(page, user.email);
  await expect(page.getByRole("heading", { name: "Start a private trip plan" })).toBeVisible();
  await page.getByRole("button", { name: "Create private draft" }).click();
  await expect(page).toHaveURL(/\/account\/travel-requests\/[\da-f-]+\/edit$/);
  const editUrl = page.url();
  await expect(page.getByRole("button", { name: "Bus Rentals", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("searchbox", { name: "Search service categories" }).fill("hotels");
  await page.getByRole("button", { name: "Hotels & Stays", exact: true }).click();
  const proceed = page.getByRole("button", { name: "Save and continue", exact:true });
  await proceed.click();
  await expect(page.getByRole("heading", { name: "Requirements", exact:true })).toBeFocused();
  await page.locator("summary").getByText("Hotels & Stays",{exact:true}).click();
  await page.getByLabel("Rooms", { exact: true }).fill("3");
  await page.getByLabel("Room or stay preference").fill("Twin rooms");
  await page.getByRole("combobox", { name: "Property type" }).selectOption("Guesthouse");
  await page.getByRole("button", { name: "Breakfast", exact: true }).click();
  await page.setViewportSize({ width: 768, height: 1024 });
  await a11y(page, `${bidding}/tablet-services.png`);
  await proceed.click();
  await expect(page.getByRole("heading",{name:"Trip details",exact:true})).toBeFocused();
  await expect(page.getByRole("combobox", { name: "Primary destination", exact: true })).toHaveValue("Mustang");
  await choosePlace(page, "Starting location", "Kathmandu");
  await page.getByRole("button", { name: "Add additional destination" }).click();
  await choosePlace(page, "Additional destination 1", "Beni बजार");
  await a11y(page, `${bidding}/desktop-essentials.png`);
  await page.getByText("Optional route and itinerary details",{exact:true}).click();
  await page.getByRole("button", { name: "Add an itinerary stop" }).click();
  await choosePlace(page, "Stop 1 location", "Bandipur");
  await page.getByLabel("Trip day (optional)").fill("2");
  await page.getByRole("button", { name: "Add an itinerary stop" }).click();
  await choosePlace(page, "Stop 2 location", "Pokhara");
  await page.getByRole("button", { name: "Move stop 2 up" }).press("Enter");
  await expect(page.getByRole("combobox", { name: "Stop 1 location" })).toHaveValue("Pokhara");
  await page.getByText("Private details", { exact: true }).click();
  await page.getByLabel("Private notes").fill("Private notes for a local test");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByRole("status")).toContainText("Draft saved");
  await page.reload();
  await page.getByText("Optional route and itinerary details",{exact:true}).click();
  await page.getByText("Private details",{exact:true}).click();
  await expect(page.getByLabel("Private notes")).toHaveValue("Private notes for a local test");
  expect(page.url()).not.toContain("Private");
  await expect(page.getByLabel("Total trip budget (NPR)")).toHaveValue("350000.5");
  await page.getByRole("combobox", { name: "Budget flexibility", exact: true }).selectOption("maximum");
  await page.getByRole("spinbutton", { name: "Hotels & Stays (NPR)", exact: true }).fill("360000.50");
  await expect(page.getByText("Over budget", { exact: true })).toBeVisible();
  await expect(page.getByText("NPR 10,000", { exact: true })).toBeVisible();
  await page.getByRole("spinbutton", { name: "Hotels & Stays (NPR)", exact: true }).fill("45000.50");
  await expect(page.getByText("NPR 305,000", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(page.getByRole("heading", { name: "Review and submit", exact: true })).toBeFocused();
  await expect(page.getByText("Private notes for a local test", { exact: true })).toBeVisible();

  for (const [width, height] of viewports) {
    await page.setViewportSize({ width, height });
    await a11y(page, `${bidding}/review-${width}x${height}.png`);
  }

  const outsider = await browser.newPage({ extraHTTPHeaders: app.headersFor(app.newIp()) });
  try {
    await outsider.goto(app.baseURL + "/login");
    await signIn(outsider, other.email);
    await expect(outsider).toHaveURL(/\/account$/);
    expect((await outsider.goto(editUrl))?.status()).toBe(404);
    await expect(outsider.getByText("Private notes for a local test")).toHaveCount(0);
  } finally {
    await outsider.close();
  }

  await page.getByRole("button", { name: "Submit quote request" }).click();
  await expect(page.getByRole("heading", { name: "Request submitted" })).toBeVisible();
  await expect(page.getByText("suppliers have not been notified", { exact: false })).toBeVisible();
  await expect(page).toHaveTitle(/Travel request · Ghumioo/);
  await a11y(page, `${bidding}/submitted.png`);
  await page.getByRole("link", { name: "Back to my travel requests" }).click();
  await expect(page.getByRole("heading", { name: "My travel requests" })).toBeVisible();
  await a11y(page, `${bidding}/request-management.png`);
  await page.getByRole("link", { name: "View request" }).click();
  await page.getByText("Cancel request", { exact: true }).click();
  await page.getByRole("button", { name: "Confirm cancellation" }).click();
  await expect(page.getByRole("heading", { name: "Cancelled" })).toBeVisible();
});

test("a large custom Bus Rentals handoff keeps Nepal-local time across the private planner on touch", async ({ browser }) => {
  const user = await app.provision();
  const context = await browser.newContext({
    ...devices["iPhone 13"], viewport: { width: 390, height: 844 }, extraHTTPHeaders: app.headersFor(app.newIp()),
  });
  try {
    const page = await context.newPage();
    await page.goto(app.baseURL + "/custom-trips?source=bus-rentals&origin=kathmandu&destination=pokhara&passengers=36&bags=9&fromDate=2090-06-12&fromTime=09%3A30&vehicle=coach&itinerary=multiple-stops&notes=hidden");
    await expect(page.getByText("36 passengers")).toBeVisible();
    await page.locator("main").getByRole("link", { name: "Sign in", exact: true }).tap();
    await signIn(page, user.email);
    await expect(page.getByText("09:30 Nepal time")).toBeVisible();
    await page.getByRole("link", { name: "Continue planning" }).tap();
    await page.getByRole("button", { name: "Create private draft" }).tap();
    await page.getByRole("button",{name:"Save and continue"}).tap();
    await expect(page.getByRole("heading",{name:"Requirements",exact:true})).toBeVisible();
    await page.getByRole("button",{name:"Save and continue"}).tap();
    await expect(page.getByLabel("Adults", { exact: true })).toHaveValue("36");
    await expect(page.getByLabel("Preferred time (Nepal time)")).toHaveValue("09:30");
    expect(page.url()).not.toContain("notes");
    await a11y(page, `${bidding}/phone-charter-essentials.png`);
    await page.setViewportSize({ width: 320, height: 568 });
    const dates = page.getByRole("button", { name: /Travel date range/ });
    await dates.press("Enter");
    const calendar = page.getByRole("dialog", { name: "Travel date range" });
    await expect(calendar).toBeVisible();
    const bounds = await calendar.boundingBox();
    expect(bounds!.y).toBeGreaterThanOrEqual(0);
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(568);
    await a11y(page, `${bidding}/small-phone-travel-calendar.png`);
    await page.keyboard.press("Escape");
    await expect(dates).toBeFocused();
  } finally {
    await context.close();
  }
});
