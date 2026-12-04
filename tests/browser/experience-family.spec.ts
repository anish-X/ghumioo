import { expect, test } from "@playwright/test";

const products = {
  adventure: [
    ["demo-adventure-001", "poon-hill-sunrise-trek"],
    ["demo-adventure-002", "ghandruk-foothills-hike"],
    ["demo-adventure-003", "phewa-lake-paddle"],
    ["demo-adventure-004", "bhaktapur-countryside-ride"],
  ],
  wildlife: [
    ["demo-wildlife-001", "chitwan-wildlife-outing"],
    ["demo-wildlife-002", "bardiya-forest-safari"],
    ["demo-wildlife-003", "koshi-tappu-birdwatching"],
    ["demo-wildlife-004", "rapti-river-canoe-outing"],
    ["demo-wildlife-005", "bardiya-riverside-nature-walk"],
  ],
} as const;

for (const [category, entries] of Object.entries(products)) {
  test(`serves every canonical ${category} fixture through category results and direct URLs`, async ({ page, request }) => {
    await page.goto(`/categories/${category}`);
    await page.getByRole("link", { name: "Browse all", exact: true }).click();
    await expect(page).toHaveURL(`/categories/${category}/search`);
    const results = page.getByRole("region", { name: "Search results" });
    for (const [id, slug] of entries) {
      const route = `/listings/${id}/${slug}`;
      await expect(results.locator(`a[href="${route}"]`)).toBeVisible();
      expect((await request.get(route)).status(), route).toBe(200);
    }
    const [[id, slug]] = entries;
    const path = `/listings/${id}/${slug}`;
    const stale = await request.get(`/listings/${id}/obsolete?date=2099-06-14&guests=2&debug=true`, { maxRedirects: 0 });
    expect(stale.status()).toBe(308);
    expect(stale.headers().location).toBe(`${path}?date=2099-06-14&guests=2`);
    await results.locator(`a[href="${path}"]`).click();
    await expect(page).toHaveURL(path);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", path);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, follow");
    await page.reload();
    await expect(page.getByRole("region", { name: "Package options" })).toBeVisible();
    await page.goBack();
    await expect(results).toBeVisible();
    await page.goForward();
    await expect(page).toHaveURL(path);
  });
}

test("discovers outdoor experiences from global search, destinations and related cards", async ({ page, request }) => {
  const trek = "/listings/demo-adventure-001/poon-hill-sunrise-trek";
  const safari = "/listings/demo-wildlife-002/bardiya-forest-safari";
  expect((await request.get("/listings/demo-adventure-000/unknown")).status()).toBe(404);
  await page.goto("/");
  const search = page.getByRole("combobox", { name: "Search Ghumioo" });
  await search.fill("Poon Hill sunrise");
  const suggestion = page.getByRole("option", { name: "Poon Hill sunrise trek Experience" });
  await expect(suggestion).toHaveAttribute("href", trek);
  await suggestion.click();
  await expect(page).toHaveURL(trek);
  await search.fill("Bardiya forest safari");
  await search.press("Enter");
  await expect(page.getByRole("link", { name: "Bardiya forest safari Experience" })).toHaveAttribute("href", safari);

  await page.goto("/destinations/bardiya");
  await page.getByRole("link", { name: "Bardiya forest safari", exact: true }).click();
  await expect(page).toHaveURL(safari);
  await page.getByRole("region", { name: "Related experiences" }).getByRole("link", { name: "Bardiya riverside nature walk" }).click();
  await expect(page).toHaveURL("/listings/demo-wildlife-005/bardiya-riverside-nature-walk");
});

test("filters Adventure duration and persists shortest-duration sorting", async ({ page }) => {
  await page.goto("/categories/adventure/search?q=Annapurna");
  const results = page.getByRole("region", { name: "Search results" });
  await expect(results.getByRole("status")).toHaveText("1 example");
  await page.getByRole("button", { name: "Edit search" }).click();
  await page.getByRole("searchbox", { name: "What would you like to do?" }).fill("");
  await page.getByRole("search", { name: "Search Adventure" }).getByRole("button", { name: "Search", exact: true }).press("Enter");
  await page.getByRole("checkbox", { name: "Multi-day" }).check();
  await expect(results.getByRole("status")).toHaveText("1 example");
  await expect(results.getByRole("link", { name: "Poon Hill sunrise trek", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await page.getByRole("button", { name: /^Sort by/ }).click();
  await page.getByRole("menuitemradio", { name: "Shortest duration" }).click();
  await expect(results.getByRole("article").first().getByRole("heading")).toHaveText("Phewa Lake paddle");
  await page.reload();
  await expect(page).toHaveURL("/categories/adventure/search?sort=duration-asc");
  await expect(results.getByRole("status")).toHaveText("4 examples");
});

test("reviews a valid trek estimate and rejects invalid preference links without changing the canonical", async ({ page }) => {
  const path = "/listings/demo-adventure-001/poon-hill-sunrise-trek";
  await page.goto(path + "?date=2099-02-31&guests=9");
  const planner = page.getByRole("complementary", { name: "Plan your visit" });
  const date = planner.getByLabel("Preferred date");
  const review = planner.getByRole("button", { name: "Review selection" });
  await expect(planner.getByText(/Some preferences in this link were invalid/)).toBeVisible();
  await expect(planner.getByLabel("Participants")).toHaveValue("1");
  await expect(planner.getByLabel("Participants").locator("option")).toHaveCount(8);
  await review.press("Enter");
  await expect(date).toBeFocused();
  await expect(date).toHaveAttribute("aria-invalid", "true");
  await date.fill("2099-06-14");
  await planner.getByLabel("Participants").selectOption("3");
  await review.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Review your example experience" });
  await expect(dialog.getByText("NPR 55,200", { exact: true })).toBeVisible();
  await expect(dialog.getByText("3 × NPR 18,400 per guest")).toBeVisible();
  await expect(dialog.getByText("14 Jun 2099")).toBeVisible();
  await expect(dialog.getByText("Three-day Poon Hill trek")).toBeVisible();
  await expect(dialog.getByText(/Live availability and booking are unavailable/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(review).toBeFocused();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", path);
});

test.describe("experience selection on touch", () => {
  test.use({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });

  test("opens the wildlife planner from the sticky action and reviews the example", async ({ page }) => {
    await page.goto("/listings/demo-wildlife-001/chitwan-wildlife-outing");
    const sticky = page.getByRole("group", { name: "Mobile planning action" });
    const plan = sticky.getByRole("link", { name: "Plan your visit" });
    await expect(plan).toBeInViewport();
    await plan.tap();
    const planner = page.getByRole("complementary", { name: "Plan your visit" });
    await expect(planner.getByLabel("Preferred date")).toBeInViewport();
    await planner.getByLabel("Preferred date").fill("2099-06-14");
    await planner.getByLabel("Participants").selectOption("2");
    await expect(sticky.getByText("NPR 8,400", { exact: true })).toBeVisible();
    await sticky.getByRole("button", { name: "Review experience" }).tap();
    const dialog = page.getByRole("dialog", { name: "Review your example experience" });
    await expect(dialog.getByText("NPR 8,400", { exact: true })).toBeVisible();
    await dialog.getByRole("button", { name: "Back to selection" }).tap();
    await expect(dialog).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  });
});
