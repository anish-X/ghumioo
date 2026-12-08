import { expect, test } from "@playwright/test";

const landing = "/categories/hotels-stays";
const search = `${landing}/search`;

test("opens the stays landing and validates the canonical metadata", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("navigation", { name: "Marketplace categories" }).getByRole("link", { name: "Stays", exact: true }).click();
  await expect(page).toHaveURL(landing);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Hotels & Stays");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", landing);
  await expect(page.locator('meta[name="description"][content*="nightly prices"]')).toHaveCount(1);
  await expect(page.getByRole("region", { name: "Popular destinations" })).toBeVisible();
  await expect(page.getByText(/Example nightly rates are per room/)).toBeVisible();
});

test("searches by area and date range, applies occupancy, and estimates a room total", async ({ page }) => {
  await page.goto(landing);
  const form = page.getByRole("search", { name: "Search hotels and stays" });
  await form.getByRole("combobox", { name: "Destination or property" }).fill("Lakeside");
  await form.getByRole("combobox", { name: "Destination or property" }).press("ArrowDown");
  await form.getByRole("combobox", { name: "Destination or property" }).press("Enter");
  await form.getByRole("button", { name: /^Check-in and check-out/ }).click();
  const calendar = page.getByRole("dialog", { name: "Check-in and check-out" });
  await calendar.getByRole("button", { name: /next month/i }).click();
  const days = calendar.getByRole("grid").first().locator("td[data-day]:not([data-outside=true]) button:enabled");
  await days.nth(0).click();
  await days.nth(2).click();
  await page.keyboard.press("Escape");
  await form.getByRole("button", { name: /^Guests and rooms/ }).click();
  await page.getByRole("button", { name: "Add one to adults" }).click();
  await page.keyboard.press("Escape");
  await form.getByRole("button", { name: "Search stays" }).click();
  await expect(page).toHaveURL(/\/search\?destination=lakeside.*fromDate=.*toDate=.*adults=3/);
  await expect(page.getByRole("status").filter({ hasText: /^1 example stay$/ })).toBeVisible();
  const card = page.getByRole("article").filter({ hasText: "Pokhara family stay" });
  await expect(card.getByText("NPR 14,400")).toBeVisible();
  await card.getByRole("link", { name: "Pokhara family stay" }).click();
  await expect(page).toHaveURL(/\/listings\/demo-stay-005\/pokhara-family-stay\?.*adults=3/);
  await page.getByRole("link", { name: "Rooms and rates" }).click();
  await expect(page.getByRole("radio", { name: /Family room/ })).toBeChecked();
  await expect(page.getByRole("radio", { name: /Breakfast included/ })).toBeChecked();
  const reviewAction = page.getByRole("button", { name: "Review example stay" });
  await reviewAction.focus();
  await page.keyboard.press("Enter");
  const review = page.getByRole("dialog", { name: "Review your example stay" });
  await expect(review.getByText("NPR 14,400")).toBeVisible();
  await expect(review.getByText("1 room, 3 adults")).toBeVisible();
  await expect(review.getByText(/Live availability and reservations require supplier inventory/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(reviewAction).toBeFocused();
  await page.reload();
  await expect(page.getByRole("complementary", { name: "Stay estimate" }).getByText("NPR 14,400")).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, follow");
});

test("validates dates and room allocation and orders nightly rates", async ({ page }) => {
  await page.goto(`${search}?fromDate=2026-02-31&toDate=2026-03-01`);
  await expect(page.getByText(/Choose a check-in from today onward/)).toBeVisible();
  await page.goto(`${search}?adults=1&rooms=2`);
  await expect(page.getByText("Choose at least one adult for each room.")).toBeVisible();
  await page.getByRole("link", { name: "Clear search" }).click();
  await expect(page).toHaveURL(search);
  await page.getByRole("button", { name: /^Sort by/ }).click();
  await page.getByRole("menuitemradio", { name: "Lowest nightly price" }).click();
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

const property = "/listings/demo-stay-001/pokhara-lakeside-stay";
const preference = "destination=pokhara&fromDate=2099-12-30&toDate=2100-01-02&adults=3&rooms=2";
const searchWithPreferences = `${search}?${preference}`;

test("preserves results history and directly resolves canonical, stale and unknown property URLs", async ({ page }) => {
  await page.goto(searchWithPreferences);
  const link = page.getByRole("link", { name: "Pokhara lakeside stay", exact: true });
  await expect(link).toHaveAttribute("href", `${property}?${preference}`);
  await link.click();
  await expect(page).toHaveURL(`${property}?${preference}`);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", property);
  await expect(page.getByRole("link", { name: "Back to stay results" })).toHaveAttribute("href", searchWithPreferences);
  await page.goBack();
  await expect(page).toHaveURL(searchWithPreferences);
  await page.goForward();
  await expect(page.getByRole("heading", { level: 1, name: "Pokhara lakeside stay" })).toBeVisible();

  await page.goto(`/listings/demo-stay-001/old-pokhara-slug?${preference}&room=unrecognized&rate=breakfast&extra=unknown`);
  await expect(page).toHaveURL(`${property}?${preference}&rate=breakfast`);
  await expect(page.getByRole("radio", { name: /Double room/ })).toBeChecked();
  for (const [id, slug, title] of [
    ["002", "bandipur-heritage-stay", "Bandipur heritage stay"],
    ["003", "ghandruk-guesthouse-stay", "Ghandruk guesthouse stay"],
    ["004", "bhaktapur-courtyard-stay", "Bhaktapur courtyard stay"],
    ["005", "pokhara-family-stay", "Pokhara family stay"],
  ]) {
    const path = `/listings/demo-stay-${id}/${slug}`;
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", path);
  }
  const missing = await page.goto("/listings/demo-stay-unknown/missing");
  expect(missing?.status()).toBe(404);
});

test("supports legacy previews and canonical links from destinations and related properties", async ({ page }) => {
  await page.goto(`${searchWithPreferences}&example=pokhara#stay-example`);
  const preview = page.getByRole("region", { name: "Pokhara lakeside stay" });
  await expect(preview.getByText("NPR 32,400")).toBeVisible();
  await preview.getByRole("link", { name: "View property and rooms" }).click();
  await expect(page).toHaveURL(`${property}?${preference}`);
  await page.getByRole("region", { name: "Related stays" }).getByRole("link", { name: "Pokhara family stay" }).click();
  await expect(page).toHaveURL(/\/listings\/demo-stay-005\/pokhara-family-stay\?.*rooms=2/);
  await page.getByRole("link", { name: "Pokhara", exact: true }).click();
  await expect(page).toHaveURL("/destinations/pokhara");
  await page.getByRole("link", { name: "Pokhara lakeside stay", exact: true }).click();
  await expect(page).toHaveURL(property);
});

test("enforces property capacity, recalculates by room-night and preserves edited preferences", async ({ page }) => {
  await page.goto(`${property}?fromDate=2099-12-30&toDate=2100-01-02&adults=3&room=family-room&rate=room-only`);
  const estimate = page.getByRole("complementary", { name: "Stay estimate" });
  await expect(page.getByText("Some shared preferences were reset.", { exact: false })).toBeVisible();
  await expect(estimate.getByText(/fits up to 2 adults/)).toBeVisible();
  await estimate.getByRole("button", { name: "View rooms" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: /^Guests and rooms/ }).click();
  await page.getByRole("button", { name: "Add one to rooms" }).click();
  await page.getByRole("dialog", { name: "Guests and rooms" }).getByRole("button", { name: "Done" }).click();
  await expect(page).toHaveURL(/adults=3&rooms=2&room=double-room&rate=breakfast/);
  await expect(estimate.getByText("NPR 32,400")).toBeVisible();
  await estimate.getByRole("button", { name: "Review example stay" }).click();
  const review = page.getByRole("dialog", { name: "Review your example stay" });
  await expect(review.getByText("Room 1: 2 adults · Room 2: 1 adult")).toBeVisible();
  await expect(review.getByText("NPR 5,400")).toBeVisible();
  await expect(review.locator('[data-slot="review-total"]')).toHaveText("NPR 32,400");
  await page.reload();
  await expect(estimate.getByText("NPR 32,400")).toBeVisible();

  await page.goto(`${property}?fromDate=2099-12-30&toDate=2100-01-02&children=1`);
  await expect(estimate.getByText(/Child occupancy policies are unavailable/)).toBeVisible();
  await expect(estimate.getByText("Example stay total")).toHaveCount(0);
});

test("recovers empty results by removing a facet and clearing all filters", async ({ page }) => {
  await page.goto(`${search}?filter=heritage&filter=twin-room`);
  await expect(page.getByRole("heading", { name: "No matching stays" })).toBeVisible();
  await page.getByRole("button", { name: "Remove Twin room filter" }).click();
  await expect(page.getByRole("status").filter({ hasText: /^2 example stays$/ })).toBeVisible();
  await page.getByRole("button", { name: "Clear all filters", exact: true }).click();
  await expect(page).toHaveURL(search);
  await expect(page.getByRole("status").filter({ hasText: /^5 example stays$/ })).toBeVisible();
  await page.goto(`${search}?children=1`);
  await expect(page.getByText(/Child occupancy policies are unavailable/)).toBeVisible();
});

test.describe("accommodation review on a narrow phone", () => {
  test.use({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });

  test("edits search in a sheet and opens review from the sticky action", async ({ page }) => {
    await page.goto(`${searchWithPreferences}&q=stay`);
    await page.getByRole("button", { name: /Edit search/ }).tap();
    const edit = page.getByRole("dialog", { name: "Edit stay search" });
    await edit.getByRole("button", { name: /^Guests and rooms/ }).tap();
    await page.getByRole("button", { name: "Remove one from rooms" }).tap();
    await page.getByRole("dialog", { name: "Guests and rooms" }).getByRole("button", { name: "Done" }).tap();
    await edit.getByRole("button", { name: "Search stays" }).tap();
    await expect(page).toHaveURL(/q=stay&destination=pokhara/);
    await expect(page).not.toHaveURL(/rooms=2/);
    await page.getByRole("link", { name: "Pokhara family stay", exact: true }).tap();
    const action = page.getByRole("group", { name: "Mobile stay action" });
    await expect(action.getByText("NPR 21,600")).toBeVisible();
    const reviewTrigger = action.getByRole("button", { name: "Review stay" });
    await reviewTrigger.tap();
    const review = page.getByRole("dialog", { name: "Review your example stay" });
    await expect(review.getByText("3 nights", { exact: true })).toBeVisible();
    await review.getByRole("button", { name: "Back to room options" }).tap();
    await expect(reviewTrigger).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  });
});
