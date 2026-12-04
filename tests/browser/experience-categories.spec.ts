import { expect, test } from "@playwright/test";

const categories = [
  { id: "tours-experiences", title: "Tours & Experiences", activity: "Browse by experience", discovery: "Explore by destination" },
  { id: "adventure", title: "Adventure", activity: "Browse outdoor activities", discovery: "Where to go outdoors" },
  { id: "wildlife", title: "Wildlife", activity: "Ways to see wildlife", discovery: "Explore parks and reserves" },
] as const;

for (const { id, title, activity, discovery } of categories) {
  test(`opens the ${title} landing from marketplace navigation`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Marketplace categories", exact: true });
    await nav.getByRole("button", { name: "Things to do", exact: true }).click();
    await page.getByRole("dialog", { name: "Things to do", exact: true }).getByRole("link", { name: title, exact: true }).click();

    await expect(page).toHaveURL(`/categories/${id}`);
    await expect(page).toHaveTitle(`${title} · Ghumioo`);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `/categories/${id}`);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /Nepal/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await expect(page.getByRole("search", { name: `Search ${title}` })).toBeVisible();
    await expect(page.getByRole("region", { name: activity })).toBeVisible();
    await expect(page.getByRole("region", { name: discovery })).toBeVisible();
    await expect(page.getByText("Catalogue preview. Example itineraries and prices in NPR per guest.")).toBeVisible();
    await expect(page.getByRole("main").locator("[data-slot=listing-card]")).toHaveCount(id === "tours-experiences" ? 5 : 4);
  });
}

test("searches tours by destination, keyword and party size and carries a date preference", async ({ page }) => {
  await page.goto("/categories/tours-experiences");
  const form = page.getByRole("search", { name: "Search Tours & Experiences" });
  const destination = form.getByRole("button", { name: "Destination Anywhere" });
  await destination.press("Enter");
  const picker = page.getByRole("dialog", { name: "Choose destination" });
  await picker.getByRole("searchbox", { name: "Find a destination" }).fill("Pokhara");
  await picker.getByRole("button", { name: "Pokhara", exact: true }).click();
  await expect(destination).toHaveCount(0);
  await expect(form.getByRole("button", { name: "Destination Pokhara" })).toBeFocused();

  await form.getByRole("button", { name: "Date & guests" }).click();
  await form.getByRole("button", { name: "Travel date Select date" }).click();
  const calendar = page.getByRole("dialog", { name: "Travel date" });
  await calendar.locator("td[data-day] button:enabled").first().click();
  await page.keyboard.press("Escape");
  await form.getByRole("button", { name: "Guests 1 guest" }).click();
  await page.getByRole("button", { name: "Add one to adults" }).click();
  await page.keyboard.press("Escape");
  await form.getByRole("searchbox", { name: "What would you like to do?" }).fill(" Phewa   walk ");
  await form.getByRole("button", { name: "Search", exact: true }).click();

  await expect(page).toHaveURL(/\/categories\/tours-experiences\/search\?/);
  const criteria = new URL(page.url()).searchParams;
  expect(criteria.get("q")).toBe("Phewa walk");
  expect(criteria.get("destination")).toBe("pokhara");
  expect(criteria.get("adults")).toBe("2");
  expect(criteria.get("date")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  await expect(page.getByText(/Preferred date:/)).toBeVisible();
  await expect(page.getByRole("region", { name: "Search results" }).getByRole("status")).toHaveText("1 example");
  const product = page.getByRole("link", { name: "Phewa lakeside walk", exact: true });
  await expect(product).toHaveAttribute("href", `/listings/demo-tour-003/phewa-lakeside-walk?date=${criteria.get("date")}&guests=2`);
  await product.click();
  await expect(page.getByLabel("Preferred date")).toHaveValue(criteria.get("date")!);
  await expect(page.getByLabel("Participants")).toHaveValue("2");
  await page.goBack();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, follow");
});

test("combines Adventure facets, clears empty results and preserves criteria in previews", async ({ page }) => {
  await page.goto("/categories/adventure");
  await page.getByRole("link", { name: "Trekking", exact: true }).click();
  await expect(page).toHaveURL("/categories/adventure/search?filter=trek");
  const filters = page.getByRole("complementary", { name: "Filters" });
  await expect(filters.getByRole("checkbox", { name: "Trekking" })).toBeChecked();
  await filters.getByRole("checkbox", { name: "Easy", exact: true }).check();
  await expect(page.getByRole("heading", { name: "No matching examples" })).toBeVisible();
  await page.getByRole("button", { name: "Remove Easy filter" }).click();
  await expect(page).toHaveURL("/categories/adventure/search?filter=trek");
  await page.goto("/categories/adventure/search?filter=trek&example=poon-hill-trek#example");
  const preview = page.getByRole("region", { name: "Poon Hill sunrise trek" });
  await expect(preview.getByText("Challenging", { exact: true })).toBeVisible();
  await expect(preview.getByText("NPR 18,400")).toBeVisible();
  await expect(preview.getByRole("link", { name: "View full details" })).toHaveAttribute("href", "/listings/demo-adventure-001/poon-hill-sunrise-trek");
  await preview.getByRole("link", { name: "Close preview" }).click();
  await expect(page).toHaveURL("/categories/adventure/search?filter=trek#results");
  await expect(preview).toHaveCount(0);
});

test.describe("Wildlife on touch", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("filters a park by session with a touch sheet and keeps query state on reload", async ({ page }) => {
    await page.goto("/categories/wildlife");
    const form = page.getByRole("search", { name: "Search Wildlife" });
    await form.getByRole("button", { name: "Park or reserve All parks" }).tap();
    const parkDialog = page.getByRole("dialog", { name: "Choose destination" });
    await parkDialog.getByRole("button", { name: "Bardiya National Park" }).tap();
    await form.getByRole("button", { name: "Search", exact: true }).tap();
    await expect(page).toHaveURL("/categories/wildlife/search?destination=bardiya");
    await expect(page.getByRole("link", { name: "Bardiya forest safari", exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Filters", exact: true }).tap();
    const sheet = page.getByRole("dialog", { name: "Filters" });
    await expect(sheet.getByRole("button", { name: "Apply filters" })).toBeInViewport();
    await sheet.getByRole("checkbox", { name: "Morning", exact: true }).tap();
    await sheet.getByRole("button", { name: "Apply filters" }).tap();
    await expect(page).toHaveURL("/categories/wildlife/search?destination=bardiya&filter=morning");
    await expect(sheet).toBeHidden();
    await expect(page.getByRole("button", { name: "Filters (1)", exact: true })).toBeFocused();
    await page.reload();
    await expect(page.getByRole("link", { name: "Bardiya riverside nature walk", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Bardiya forest safari", exact: true })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  });
});

test("validates experience search inputs and rejects unknown category URLs", async ({ page, request }) => {
  await page.goto("/categories/wildlife/search?destination=unknown&date=2026-02-31&filter=unsupported&example=unknown");
  await expect(page.getByRole("heading", { name: "Destination outside this preview" })).toBeVisible();
  await expect(page.getByText("Choose today or a future travel date.")).toBeVisible();
  await expect(page.getByRole("group", { name: "Applied filters" })).toHaveCount(0);
  await page.getByRole("link", { name: "Clear search" }).click();
  const results = page.getByRole("region", { name: "Search results" });
  await expect(results.getByText("5 examples", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: /^Sort by/ }).click();
  await page.getByRole("menuitemradio", { name: "Lowest per-guest price" }).click();
  await expect(page).toHaveURL("/categories/wildlife/search?sort=price-asc");
  await expect(results.getByRole("article").first().getByRole("heading")).toHaveText("Rapti River canoe outing");

  expect((await request.get("/categories/unknown")).status()).toBe(404);
  expect((await request.get("/categories/unknown/search")).status()).toBe(404);
});
