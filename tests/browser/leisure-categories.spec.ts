import { expect, test } from "@playwright/test";

const categories = [
  { id: "swimming-pools", title: "Swimming Pools", browse: "Browse pool experiences", unit: "per adult admission" },
  { id: "spa-wellness", title: "Spa & Wellness", browse: "Browse treatments", unit: "per participant" },
] as const;

for (const { id, title, browse, unit } of categories) {
  test(`opens ${title} through the marketplace menu`, async ({ page }) => {
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Marketplace categories", exact: true });
    await nav.getByRole("button", { name: "Things to do", exact: true }).click();
    await page.getByRole("dialog", { name: "Things to do", exact: true }).getByRole("link", { name: title, exact: true }).click();

    await expect(page).toHaveURL(`/categories/${id}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await expect(page).toHaveTitle(`${title} · Ghumioo`);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `/categories/${id}`);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /Nepal/);
    await expect(page.getByRole("region", { name: browse })).toBeVisible();
    await expect(page.getByRole("main").getByText(unit, { exact: true })).toHaveCount(4);
  });
}

test("prices adult and child pool admission after selecting date, time and party size", async ({ page }) => {
  await page.goto("/categories/swimming-pools");
  const form = page.getByRole("search", { name: "Search Swimming Pools" });
  await form.getByRole("button", { name: "Destination Anywhere" }).press("Enter");
  await page.getByRole("dialog", { name: "Choose destination" }).getByRole("button", { name: "Pokhara", exact: true }).click();
  await expect(form.getByRole("button", { name: "Destination Pokhara" })).toBeFocused();
  await form.getByRole("button", { name: /Visit details/ }).click();
  await form.getByRole("button", { name: "Visit date Select date" }).click();
  await page.getByRole("dialog", { name: "Visit date" }).locator("td[data-day]:not([data-outside=true]) button:enabled").first().click();
  await page.keyboard.press("Escape");
  await form.getByLabel("Preferred time (Nepal time)").selectOption("afternoon");
  await form.getByRole("button", { name: "Guests 1 guest" }).click();
  await page.getByRole("button", { name: "Add one to children" }).click();
  await page.keyboard.press("Escape");
  await form.getByRole("button", { name: "Search", exact: true }).click();

  await expect(page).toHaveURL(/destination=pokhara&date=\d{4}-\d{2}-\d{2}&period=afternoon&children=1/);
  await expect(page.getByRole("status").filter({ hasText: "1 example" })).toBeVisible();
  const result = page.getByRole("article").filter({ hasText: "Pokhara hotel pool day pass" });
  await expect(result).toContainText("NPR 700 per child admission");
  await expect(result).toContainText("NPR 1,900 estimated total for 2 guests");
  await result.getByRole("link", { name: "Pokhara hotel pool day pass" }).click();
  await expect(page).toHaveURL(/\/listings\/pool-pokhara-hotel\/pokhara-hotel-pool-day-pass\?date=/);
  const pricing = page.getByRole("complementary", { name: "Example price summary" });
  await expect(page.locator('[data-slot="package-offer"]').getByText("NPR 700 per child admission")).toBeVisible();
  await expect(pricing.getByText("per adult admission", { exact: true })).toBeVisible();
  await expect(pricing.getByText("per child admission", { exact: true })).toBeVisible();
  await expect(pricing.getByText("NPR 1,900", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Review example admission" }).press("Enter");
  const review = page.getByRole("dialog", { name: "Review your example admission" });
  await expect(review).toContainText("Afternoon");
  await expect(review).toContainText("NPR 1,900");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Review example admission" })).toBeFocused();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, follow");
});

test("validates preferences and filters out admission that excludes children", async ({ page }) => {
  await page.goto("/categories/swimming-pools/search?date=2099-02-31&adults=9");
  await expect(page.getByText("Choose today or a future date.")).toBeVisible();
  await page.goto("/categories/swimming-pools/search?adults=8&children=1");
  await expect(page.getByText("Choose between 1 and 8 guests.")).toBeVisible();
  await page.goto("/categories/swimming-pools/search?destination=pokhara&children=1&filter=timed-entry");
  await expect(page.getByRole("heading", { name: "No matching pool examples" })).toBeVisible();
  await page.getByRole("link", { name: "Clear search" }).click();
  await expect(page.getByRole("status").filter({ hasText: "4 examples" })).toBeVisible();
  await page.getByRole("button", { name: /^Sort by/ }).click();
  await page.getByRole("menuitemradio", { name: "Lowest estimated total" }).click();
  await expect(page.getByRole("region", { name: "Search results" }).getByRole("article").first())
    .toContainText("Pokhara indoor lap swim");
});

test.describe("wellness discovery on touch", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("keeps time and party size when filtering by duration and opening a treatment", async ({ page }) => {
    await page.goto("/categories/spa-wellness");
    const form = page.getByRole("search", { name: "Search Spa & Wellness" });
    const destination = form.getByRole("button", { name: "Destination Anywhere" }).getByText("Anywhere", { exact: true });
    expect(await destination.evaluate((label) => label.scrollWidth)).toBeLessThanOrEqual(
      await destination.evaluate((label) => label.clientWidth),
    );
    await form.getByRole("button", { name: /Session details/ }).tap();
    await form.getByLabel("Preferred time (Nepal time)").selectOption("afternoon");
    await form.getByLabel("Guests", { exact: true }).selectOption("2");
    await form.getByRole("button", { name: "Search", exact: true }).tap();
    await page.getByRole("button", { name: "Filters", exact: true }).tap();
    const sheet = page.getByRole("dialog", { name: "Filters" });
    await sheet.getByRole("checkbox", { name: "60 minutes or more" }).tap();
    await sheet.getByRole("button", { name: "Apply filters" }).tap();
    await expect(page.getByRole("button", { name: "Filters (1)", exact: true })).toBeFocused();
    await expect(page).toHaveURL("/categories/spa-wellness/search?period=afternoon&adults=2&filter=hour-plus");
    await page.reload();
    await expect(page.getByRole("status").filter({ hasText: "2 examples" })).toBeVisible();
    await page.getByRole("link", { name: "Kathmandu relaxation massage" }).tap();
    await expect(page).toHaveURL(/\/listings\/wellness-kathmandu-massage\/kathmandu-relaxation-massage\?period=afternoon&adults=2/);
    await expect(page.getByRole("region", { name: "Service overview" })).toContainText("short consultation");
    await expect(page.getByRole("complementary", { name: "Example price summary" })).toContainText("NPR 6,400");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  });
});

const poolSearch = "/categories/swimming-pools/search";
const wellnessSearch = "/categories/spa-wellness/search";
const hotelPass = "/listings/pool-pokhara-hotel/pokhara-hotel-pool-day-pass";
const ritual = "/listings/wellness-pokhara-ritual/pokhara-spa-ritual";
const futureDate = "2099-12-05";

test("reopens editable search by keyboard, applies a keyword and restores filtered history", async ({ page }) => {
  await page.goto(wellnessSearch);
  const edit = page.getByRole("button", { name: "Edit search" });
  await edit.press("Enter");
  await expect(page.getByRole("dialog", { name: "Search Spa & Wellness" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(edit).toBeFocused();
  await edit.click();
  const form = page.getByRole("search", { name: "Search Spa & Wellness" });
  await form.getByRole("searchbox", { name: "Treatment or venue" }).fill("Pokhara");
  await form.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page).toHaveURL(`${wellnessSearch}?q=Pokhara`);
  await expect(page.getByRole("status").filter({ hasText: "2 examples" })).toBeVisible();
  await page.getByRole("checkbox", { name: "Spa rituals" }).check();
  await expect(page).toHaveURL(`${wellnessSearch}?q=Pokhara&filter=ritual`);
  await expect(page.getByRole("status").filter({ hasText: "1 example" })).toBeVisible();
  await page.getByRole("link", { name: "Pokhara spa ritual", exact: true }).click();
  await expect(page).toHaveURL(ritual);
  await page.goBack();
  await expect(page.getByRole("button", { name: "Remove Spa rituals filter" })).toBeVisible();
  await page.getByRole("button", { name: "Clear all filters", exact: true }).click();
  await expect(page).toHaveURL(`${wellnessSearch}?q=Pokhara`);
  await expect(page.getByRole("status").filter({ hasText: "2 examples" })).toBeVisible();
});

test("validates a selected pool admission and recovers using the calendar", async ({ page }) => {
  await page.goto(`${hotelPass}?package=invalid&date=2099-02-30&period=evening&adults=95`);
  await expect(page.getByText(/Choose an option for this listing/)).toContainText("Choose a preference listed for this option");
  await page.getByRole("button", { name: "Select admission" }).click();
  const alert = page.getByRole("alert").filter({ hasText: "Choose a preferred visit date." });
  await expect(alert).toBeFocused();
  const date = page.getByRole("button", { name: /^Preferred visit date/ });
  await date.click();
  const calendar = page.getByRole("dialog", { name: "Preferred visit date" });
  await calendar.getByRole("button", { name: /next month/i }).click();
  await calendar.locator("td[data-day]:not([data-outside=true]) button:enabled").first().click();
  await page.keyboard.press("Escape");
  await page.getByLabel("Adults", { exact: true }).selectOption("2");
  await page.getByLabel("Children", { exact: true }).selectOption("3");
  await page.getByRole("button", { name: "Review example admission" }).click();
  await expect(page.getByRole("dialog", { name: "Review your example admission" })).toContainText("NPR 4,500");
});

test("keeps preferred spa time, participants and price on refresh", async ({ page }) => {
  await page.goto(`${ritual}?date=${futureDate}&period=afternoon`);
  const time = page.getByLabel("Preferred appointment time (optional)");
  await time.fill("14:30");
  await page.getByLabel("Participants", { exact: true }).selectOption("2");
  await expect(page).toHaveURL(/time=14%3A30&adults=2/);
  await page.reload();
  await expect(time).toHaveValue("14:30");
  await expect(page.getByLabel("Preferred appointment window")).toHaveValue("");
  const action = page.getByRole("button", { name: "Review example session" });
  await action.click();
  const review = page.getByRole("dialog", { name: "Review your example session" });
  await expect(review).toContainText("90 minutes");
  await expect(review).toContainText("14:30 Nepal time");
  await expect(review).toContainText(/2 × NPR\s4,900/);
  await expect(review).toContainText("NPR 9,800");
  await expect(review).toContainText("supplier must confirm");
  for (let index = 0; index < 5; index++) {
    await page.keyboard.press("Tab");
    await expect(review.locator(":focus")).toHaveCount(1);
  }
  await page.keyboard.press("Escape");
  await expect(action).toBeFocused();
});

test("enables exact appointment input once edits can be saved", async ({ page }) => {
  let releaseScripts: () => void = () => {};
  const scriptsReady = new Promise<void>((resolve) => { releaseScripts = resolve; });
  await page.route("**/_next/static/**/*.js", async (route) => {
    await scriptsReady;
    await route.continue();
  });
  const time = page.getByLabel("Preferred appointment time (optional)");
  try {
    await page.goto(`${ritual}?date=${futureDate}`, { waitUntil: "commit" });
    await expect(time).toBeDisabled();
  } finally {
    releaseScripts();
  }
  await expect(time).toBeEnabled();
  await time.fill("14:30");
  await expect(page).toHaveURL(/time=14%3A30/);
});

test("preserves eligible pool and spa previews below canonical results", async ({ page }) => {
  await page.goto(`${poolSearch}?destination=pokhara&children=1&example=pokhara-hotel#service-example`);
  const preview = page.getByRole("region", { name: "Pokhara hotel pool day pass" });
  await expect(preview.getByRole("link", { name: "View full details" })).toHaveAttribute("href", `${hotelPass}?children=1`);
  await preview.getByRole("link", { name: "Close preview" }).click();
  await expect(preview).toHaveCount(0);
  await page.goto(`${wellnessSearch}?example=pokhara-ritual#service-example`);
  await expect(page.getByRole("region", { name: "Pokhara spa ritual" }).getByRole("link", { name: "View full details" }))
    .toHaveAttribute("href", ritual);
});

test("resolves stale product slugs, strips invalid parameters and returns a missing product 404", async ({ request, page }) => {
  const stale = await request.get(`/listings/wellness-pokhara-ritual/old?date=${futureDate}&time=14%3A30&adults=2&package=foreign&extra=ignore`, { maxRedirects: 0 });
  expect(stale.status()).toBe(308);
  expect(stale.headers().location).toBe(`${ritual}?date=${futureDate}&time=14%3A30&adults=2`);
  expect((await request.get("/listings/wellness-missing/example")).status()).toBe(404);
  await page.goto(stale.headers().location!);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", ritual);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, follow");
});

test("finds leisure products via global suggestions, submitted search and destination collections", async ({ page }) => {
  await page.goto("/");
  const search = page.getByRole("combobox", { name: "Search Ghumioo" });
  await search.fill("Pokhara hotel pool");
  await expect(page.getByRole("option", { name: /Pokhara hotel pool day pass/ })).toHaveAttribute("href", hotelPass);
  await search.press("Enter");
  await expect(page).toHaveURL(/\/search\?q=/);
  await expect(page.getByRole("link", { name: /Pokhara hotel pool day pass/ })).toHaveAttribute("href", hotelPass);
  await page.getByRole("link", { name: /Pokhara hotel pool day pass/ }).click();
  await page.getByRole("link", { name: "Lakeside, Pokhara" }).click();
  await expect(page.getByRole("link", { name: "Pokhara spa ritual", exact: true })).toHaveAttribute("href", ritual);
});

test("serves all eight leisure listings directly from the dedicated landings", async ({ page, request }) => {
  const found = new Set<string>();
  for (const { id } of categories) {
    await page.goto(`/categories/${id}`);
    const cards = page.getByRole("region", { name: id === "swimming-pools" ? "Pool pass ideas" : "Wellness ideas" }).getByRole("article");
    await expect(cards).toHaveCount(4);
    for (const card of await cards.all()) {
      expect(await card.locator('[data-slot="listing-media"]').evaluate((media) => media.clientHeight)).toBeGreaterThan(0);
      const href = await card.getByRole("link").getAttribute("href");
      expect(href).toMatch(/^\/listings\/(pool|wellness)-[^/]+\/[^/]+$/);
      if (!href) throw new Error("Listing card is missing its detail link");
      found.add(href);
      expect((await request.get(href)).status()).toBe(200);
    }
  }
  expect(found.size).toBe(8);
});
