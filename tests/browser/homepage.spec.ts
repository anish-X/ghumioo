import { expect, test } from "@playwright/test";
import { categories } from "../../src/config/categories";
import { destinationHref, destinationOption } from "../../src/config/destinations";

test("renders the homepage collections and identifies sample inventory", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Explore Nepal");
  await expect(page.getByText(/Development preview\. Itineraries and prices are illustrative/)).toBeVisible();
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { level: 2 })).toHaveText([
    "Travel ideas", "Popular destinations", "Recommended experiences", "Hotels and stays",
    "Adventure activities", "Seasonal travel ideas", "Travel inspiration", "Get custom travel quotes",
    "Why explore with Ghumioo?", "For Nepal’s travel businesses",
  ]);
  await expect(main.getByRole("region", { name: "Recommended experiences" }).getByText("per guest").first()).toBeVisible();
  await expect(main.getByRole("region", { name: "Hotels and stays" }).getByText("per night").first()).toBeVisible();
  const next = page.getByRole("button", { name: "Next in Popular destinations" });
  await expect(next).toBeEnabled();
  await next.focus();
  await next.press("Enter");
  const previous = page.getByRole("button", { name: "Previous in Popular destinations" });
  await expect(previous).toBeEnabled();
  await previous.click();
  await expect(previous).toBeDisabled();
  const bidding = main.getByRole("region", { name: "Get custom travel quotes" });
  await expect(bidding.getByRole("listitem")).toHaveCount(4);
  await bidding.getByRole("link", { name: "Get custom travel quotes" }).click();
  await expect(page).toHaveURL(/\/custom-trips$/);
  await expect(page.getByRole("heading", { name: "Your trip. Your requirements." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue planning" })).toBeVisible();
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
    await page.getByRole("option", { name: "Hotels & Stays Category", exact: true }).tap();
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
  await expect(nav.getByRole("link", { name: "Custom Travel Quotes" })).toBeInViewport({ ratio: 1 });
  await expect(nav.getByRole("link", { name: "Become a Supplier" })).toBeInViewport({ ratio: 1 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(1024);
  const categoryRow = await nav.boundingBox();
  expect(categoryRow?.height).toBeLessThan(60);
  const hero = page.locator('[data-slot="homepage-hero"]');
  const image = hero.locator('[data-slot="homepage-hero-media"]');
  expect((await image.boundingBox())?.height).toBe((await hero.boundingBox())?.height);

  await page.setViewportSize({ width: 1280, height: 800 });
  const row = page.locator('[data-slot="marketplace-category-row"]');
  const supplier = nav.getByRole("link", { name: "Become a Supplier" });
  await expect(nav.getByRole("link", { name: "Destinations" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(1280);
  await expect.poll(async () => {
    const rowBox = await row.boundingBox();
    const linkBox = await supplier.boundingBox();
    return rowBox && linkBox ? linkBox.x + linkBox.width - (rowBox.x + rowBox.width) : Infinity;
  }).toBeLessThanOrEqual(1);
});

test("opens all registered category landings from the homepage directory", async ({ page }) => {
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Homepage categories" });
  const trigger = nav.getByRole("button", { name: "All categories" });
  for (const { name, route } of categories) {
    await trigger.click();
    await page.getByRole("dialog", { name: "All categories" }).getByRole("link", { name, exact: true }).click();
    await expect(page).toHaveURL(route);
    await expect(page.getByRole("heading", { level: 1, name, exact: true })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL("/");
  }
});

test("links each destination and opens the full directory and the collection landings", async ({ page }) => {
  await page.goto("/");
  const destinations = page.getByRole("region", { name: "Popular destinations" });
  for (const id of ["pokhara", "kathmandu", "chitwan", "bhaktapur", "bandipur", "annapurna"] as const) {
    const { label, region } = destinationOption(id);
    const card = destinations.getByRole("link", { name: new RegExp(`${label} ${region}$`) });
    await expect(card).toHaveAttribute("href", destinationHref(id));
  }

  for (const [label, route] of [
    ["All destinations", "/search?type=destination"], ["All tours", "/categories/tours-experiences"],
    ["All stays", "/categories/hotels-stays"], ["All adventures", "/categories/adventure"],
    ["Become a Supplier", "/partners"],
  ] as const) {
    await page.getByRole("main").getByRole("link", { name: label, exact: true }).click();
    await expect(page).toHaveURL(route);
    if (label === "All destinations") {
      await expect(page.getByRole("heading", { level: 1, name: "Destinations in Nepal" })).toBeVisible();
      await expect(page.getByRole("list", { name: "Search matches" }).getByRole("link")).toHaveCount(11);
    }
    await page.goBack();
  }
});

test("opens canonical experiences and stays from their homepage cards", async ({ page }) => {
  await page.goto("/");
  for (const [section, title, destination] of [
    ["Recommended experiences", "Bhaktapur old-town walk", "/listings/demo-tour-001/bhaktapur-old-town-walk"],
    ["Hotels and stays", "Pokhara lakeside stay", "/listings/demo-stay-001/pokhara-lakeside-stay"],
    ["Adventure activities", "Poon Hill sunrise trek", "/listings/demo-adventure-001/poon-hill-sunrise-trek"],
  ] as const) {
    await page.getByRole("region", { name: section }).getByRole("link", { name: title, exact: true }).click();
    await expect(page).toHaveURL(destination);
    await expect(page.getByRole("heading", { name: title, exact: true }).first()).toBeVisible();
    await page.goBack();
  }
});
