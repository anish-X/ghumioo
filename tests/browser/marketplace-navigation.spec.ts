import { expect, test } from "@playwright/test";
import { categories } from "../../src/config/categories";

test("opens all desktop categories with the keyboard and preserves canonical links", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to main content" });
  await expect(skip).toBeFocused();
  expect(await skip.evaluate((link) => {
    const { x, y, width, height } = link.getBoundingClientRect();
    return document.elementFromPoint(x + width / 2, y + height / 2) === link;
  })).toBe(true);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();

  const navigation = page.getByRole("navigation", { name: "Marketplace categories", exact: true });
  const trigger = navigation.getByRole("button", { name: "All categories" });
  await trigger.focus();
  await trigger.press("Enter");
  const menu = page.getByRole("dialog", { name: "All categories" });
  await expect(menu.getByRole("link")).toHaveCount(categories.length);

  for (const { name, route } of categories) {
    await expect(menu.getByRole("link", { name, exact: true })).toHaveAttribute("href", route);
  }

  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();
  await navigation.getByRole("button", { name: "Transport & rentals" }).click();
  await page.getByRole("dialog", { name: "Transport & rentals" })
    .getByRole("link", { name: "Bike & Scooter Rentals" }).click();
  await expect(page).toHaveURL(/\/categories\/bike-scooter-rentals$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Bike & Scooter Rentals");
  await expect(page.getByRole("search", { name: "Search Bike & Scooter Rentals" })).toBeVisible();
});

test("selects a keyboard suggestion or submits a free-text query", async ({ page }) => {
  await page.goto("/");
  const search = page.getByRole("combobox", { name: "Search Ghumioo" });
  await search.fill("airport transfer");
  const option = page.getByRole("option", { name: "Transport Category", exact: true });
  await expect(option).toBeVisible();
  await search.press("ArrowDown");
  await expect(option).toHaveAttribute("aria-selected", "true");
  await search.press("Enter");
  await expect(page).toHaveURL(/\/categories\/transport$/);

  await search.fill("unlisted term");
  await expect(page.getByText("No matching destinations, listings or categories.")).toBeVisible();
  await search.press("Escape");
  await expect(search).toHaveAttribute("aria-expanded", "false");
  await expect(search).toHaveValue("unlisted term");
  await search.press("Enter");
  await expect(page).toHaveURL(/\/search\?q=unlisted\+term$/);
  await expect(page.getByRole("heading", { name: "No matches found" })).toBeVisible();
});

test("shows available preferences and customer entry points", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  const header = page.getByRole("banner");
  await header.getByRole("button", { name: "Currency: NPR" }).press("Enter");
  const currency = page.getByRole("menu", { name: "Currency" });
  await expect(currency.getByRole("menuitemradio", { name: "Nepalese rupee (NPR)" })).toBeChecked();
  await expect(currency.getByRole("menuitemradio", { name: /US dollar/ })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(header.getByRole("button", { name: "Currency: NPR" })).toBeFocused();
  await header.getByRole("button", { name: "Language: English" }).click();
  await expect(page.getByRole("menu", { name: "Language" }).getByRole("menuitemradio", { name: /नेपाली/ })).toBeDisabled();
  await page.keyboard.press("Escape");

  await header.getByRole("link", { name: "Wishlist" }).click();
  await expect(page).toHaveURL(/\/account\/saved$/);
  await expect(page.getByText("Saving listings is not available yet.")).toBeVisible();
  const account = header.getByRole("button", { name: "Account", exact: true });
  await expect(account).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(account).toHaveCSS("font-size", "14px");
  await account.click();
  await page.getByRole("menu", { name: "Account", exact: true }).getByRole("menuitem", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sign in");
  await page.getByRole("link", { name: "Ghumioo home" }).click();
  await page.getByRole("contentinfo").getByRole("link", { name: "Become a Supplier" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Grow your travel business with Ghumioo");
  await header.getByRole("link", { name: "Help", exact: true }).click();
  await expect(page).toHaveURL("/help");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Help");
});

test("opens grouped categories on hover and keeps direct keyboard access", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const trigger = page.getByRole("button", { name: "Things to do", exact: true });
  const menu = page.getByRole("dialog", { name: "Things to do", exact: true });
  await trigger.hover();
  await expect(menu).toBeVisible();
  const adventure = menu.getByRole("link", { name: "Adventure", exact: true });
  await adventure.hover();
  await expect(adventure).toBeInViewport();
  await page.getByRole("heading", { level: 1 }).hover();
  await expect(menu).toBeHidden();
  await trigger.focus();
  await trigger.press("Enter");
  await expect(menu.getByRole("link").first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
});

test("ranks a matching place first and exposes canonical listing links from search", async ({ page }) => {
  await page.goto("/");
  const search = page.getByRole("combobox", { name: "Search Ghumioo" });
  await search.fill("Bhaktapur");
  await expect(page.getByRole("option").first()).toHaveAccessibleName("Bhaktapur Destination");
  const tour = page.getByRole("option", { name: "Bhaktapur old-town walk Experience", exact: true });
  await expect(tour).toHaveAttribute("href", "/listings/demo-tour-001/bhaktapur-old-town-walk");
  await tour.click();
  await expect(page).toHaveURL("/listings/demo-tour-001/bhaktapur-old-town-walk");

  await search.fill("Pokhara family stay");
  await expect(page.getByRole("option", { name: "Pokhara family stay Stay", exact: true })).toBeVisible();
  await search.press("Enter");
  const result = page.getByRole("link", { name: "Pokhara family stay Stay" });
  await result.click();
  await expect(page).toHaveURL("/listings/demo-stay-005/pokhara-family-stay");
  await expect(page.getByRole("heading", { level: 1, name: "Pokhara family stay", exact: true })).toBeVisible();
});

test.describe("phone navigation", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("fits narrow widths and exposes travel tools and all categories", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("navigation", { name: "Marketplace categories", exact: true })).toBeHidden();
    const mobileMenu = page.getByRole("button", { name: "Open marketplace navigation" });
    await mobileMenu.tap();
    const sheet = page.getByRole("dialog", { name: "Marketplace navigation" });
    await expect(sheet.getByRole("link")).toHaveCount(categories.length + 8);
    await sheet.getByRole("button", { name: "Language: English" }).tap();
    await expect(page.getByRole("menu", { name: "Language" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu", { name: "Language" })).toBeHidden();
    await sheet.getByRole("link", { name: "Custom Travel Quotes" }).tap();
    await expect(sheet).toBeHidden();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your trip. Your requirements.");
    await page.getByRole("banner").getByRole("link", { name: "My Trips" }).tap();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("My Trips");

    await page.setViewportSize({ width: 320, height: 650 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await mobileMenu.tap();
    await expect(sheet.getByRole("link", { name: "Mela Tickets", exact: true })).toBeVisible();
    await page.setViewportSize({ width: 1024, height: 768 });
    await expect(sheet).toBeHidden();
    await expect(page.getByRole("navigation", { name: "Marketplace categories", exact: true })).toBeVisible();
  });
});
