import { expect, test } from "@playwright/test";

const landing = "/categories/hotels-stays";
const search = `${landing}/search`;

test("opens the stays landing and validates the canonical metadata", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("navigation", { name: "Marketplace categories" }).getByRole("link", { name: "Stays", exact: true }).click();
  await expect(page).toHaveURL(landing);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Hotels & Stays");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", landing);
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /nightly prices/);
  await expect(page.getByRole("region", { name: "Popular destinations" })).toBeVisible();
  await expect(page.getByText(/Example nightly rates are per room/)).toBeVisible();
});

test("searches by area and date range, applies occupancy, and estimates a room total", async ({ page }) => {
  await page.goto(landing);
  const form = page.getByRole("search", { name: "Search hotels and stays" });
  await form.getByRole("searchbox", { name: "Destination or property" }).fill("Lakeside");
  await form.getByRole("button", { name: /^Check-in and check-out/ }).click();
  const calendar = page.getByRole("dialog", { name: "Check-in and check-out" });
  await calendar.getByRole("button", { name: /next month/i }).click();
  const days = calendar.locator("td[data-day]:not([data-outside=true]) button:enabled");
  await days.nth(0).click();
  await days.nth(2).click();
  await page.keyboard.press("Escape");
  await form.getByRole("button", { name: /^Guests and rooms/ }).click();
  await page.getByRole("button", { name: "Add one to children" }).click();
  await page.keyboard.press("Escape");
  await form.getByRole("button", { name: "Search stays" }).click();
  await expect(page).toHaveURL(/\/search\?q=Lakeside.*fromDate=.*toDate=.*children=1/);
  await expect(page.getByText("1 example stay", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Pokhara family stay" }).click();
  const preview = page.getByRole("region", { name: "Pokhara family stay", exact: true });
  await expect(preview.getByText(/estimated room total for 1 room and 2 nights/)).toBeVisible();
  await expect(preview.getByText("NPR 14,400")).toBeVisible();
  await preview.getByRole("link", { name: "Close preview" }).click();
  await expect(page).toHaveURL(/children=1#results$/);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, follow");
});

test("validates dates and room allocation and orders nightly rates", async ({ page }) => {
  await page.goto(`${search}?fromDate=2026-02-31&toDate=2026-03-01`);
  await expect(page.getByText(/Choose a check-in from today onward/)).toBeVisible();
  await page.goto(`${search}?adults=1&rooms=2`);
  await expect(page.getByText("Choose at least one adult for each room.")).toBeVisible();
  await page.getByRole("link", { name: "Clear search" }).click();
  await page.getByRole("combobox", { name: "Sort by" }).click();
  await page.getByRole("option", { name: "Lowest nightly price" }).click();
  await expect(page).toHaveURL(`${search}?sort=nightly-asc`);
  await expect(page.getByRole("region", { name: "Search results" }).getByRole("article").first())
    .toContainText("Ghandruk guesthouse stay");
});

test.describe("hotel filters on touch", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("combines property and breakfast filters and preserves state on reload", async ({ page }) => {
    await page.goto(landing);
    await page.getByRole("link", { name: "Heritage stays", exact: true }).tap();
    await page.getByRole("button", { name: "Filters (1)", exact: true }).tap();
    const sheet = page.getByRole("dialog", { name: "Filters" });
    await sheet.getByRole("checkbox", { name: "Breakfast included" }).tap();
    await sheet.getByRole("button", { name: "Apply filters" }).tap();
    await expect(page.getByRole("button", { name: "Filters (2)", exact: true })).toBeFocused();
    await expect(page).toHaveURL(`${search}?filter=heritage&filter=breakfast`);
    await page.reload();
    await expect(page.getByRole("link", { name: "Bandipur heritage stay" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Bhaktapur courtyard stay" })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  });
});
