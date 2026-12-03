import { expect, test } from "@playwright/test";

test("renders the homepage collections and identifies sample inventory", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Explore Nepal");
  await expect(page.getByText(/Development preview\. Listings and prices are illustrative/)).toBeVisible();
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { level: 2 })).toHaveText([
    "Promotional offers", "Popular destinations", "Recommended experiences", "Popular hotels and stays",
    "Adventure and weekend escapes", "Custom travel quotations", "Travel inspiration",
    "Why explore with Ghumioo?", "For Nepal’s travel businesses",
  ]);
  await expect(main.getByRole("region", { name: "Recommended experiences" }).getByText("per guest").first()).toBeVisible();
  await expect(main.getByRole("region", { name: "Popular hotels and stays" }).getByText("per night").first()).toBeVisible();
  const next = page.getByRole("button", { name: "Next in Popular destinations" });
  await expect(next).toBeEnabled();
  await next.click();
  await expect(page.getByRole("button", { name: "Previous in Popular destinations" })).toBeEnabled();
  await main.getByRole("link", { name: "Request a custom trip" }).click();
  await expect(page).toHaveURL(/\/custom-trips$/);
});

test("opens every category from the phone homepage and supports hero search", async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
  });
  try {
    const page = await context.newPage();
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Homepage categories" });
    const trigger = nav.getByRole("button", { name: "All categories" });
    await trigger.tap();
    const menu = page.getByRole("dialog", { name: "All categories" });
    await expect(menu.getByRole("link")).toHaveCount(14);
    await expect(menu).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();

    const search = page.getByRole("combobox", { name: "Search Nepal" });
    await search.fill("hotels");
    await page.getByRole("option", { name: "Hotels & Stays", exact: true }).tap();
    await expect(page).toHaveURL(/\/categories\/hotels-stays$/);
  } finally {
    await context.close();
  }
});

test("keeps category navigation and the sheet close control reachable in a short phone viewport", async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL, viewport: { width: 390, height: 640 }, isMobile: true, hasTouch: true,
  });
  try {
    const page = await context.newPage();
    await page.goto("/");
    await page.getByRole("button", { name: "All categories" }).tap();
    const categories = page.getByRole("dialog", { name: "All categories" });
    await expect(categories).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("Escape");
    await expect(categories).toBeHidden();

    const trigger = page.getByRole("button", { name: "Open marketplace navigation" });
    await trigger.tap();
    const sheet = page.getByRole("dialog", { name: "Marketplace navigation" });
    const navigation = sheet.getByRole("navigation");
    const close = sheet.getByRole("button", { name: "Close" });
    await navigation.getByRole("link").last().scrollIntoViewIfNeeded();
    await expect.poll(() => navigation.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    await expect(close).toBeInViewport({ ratio: 1 });
    await close.tap();
    await expect(sheet).toBeHidden();
    await expect(trigger).toBeFocused();
  } finally {
    await context.close();
  }
});

test("keeps the desktop category navigation within the viewport at its breakpoint", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  const nav = page.getByRole("navigation", { name: "Marketplace categories" });
  await expect(nav.getByRole("link", { name: "Request a custom trip" })).toBeInViewport({ ratio: 1 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(1024);
});
