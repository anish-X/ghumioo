import { expect, test } from "@playwright/test";

const cases = [
  {
    category: "club-tickets", name: "Club Tickets", title: "Thamel DJ night", destination: "thamel",
    featured: "Club entry ideas", keyword: "DJ", keywordLabel: "Club, venue or night", place: "Thamel", facet: "Late night", filter: "late-night",
    sourceId: "thamel-dj", product: "/listings/demo-club-001/thamel-dj-night", schedule: "Session",
    admission: "Late-night session", priceForThree: "NPR 4,800", kind: "Club ticket",
  },
  {
    category: "mela-tickets", name: "Mela Tickets", title: "Kathmandu makers’ mela", destination: "kathmandu",
    featured: "Mela pass ideas", keyword: "makers", keywordLabel: "Fair, mela or location", place: "Kathmandu", facet: "Weekend pass", filter: "weekend",
    sourceId: "kathmandu-craft", product: "/listings/demo-mela-001/kathmandu-makers-mela", schedule: "Fair edition",
    admission: "Two-day edition example", priceForThree: "NPR 2,400", kind: "Mela ticket",
  },
  {
    category: "event-tickets", name: "Event Tickets", title: "Kathmandu concert evening", destination: "kathmandu",
    featured: "Event ticket ideas", keyword: "concert", keywordLabel: "Event or venue", place: "Kathmandu", facet: "General admission", filter: "general",
    sourceId: "kathmandu-concert", product: "/listings/demo-event-001/kathmandu-concert-evening", schedule: "Event schedule",
    admission: "Evening show example", priceForThree: "NPR 4,500", kind: "Event ticket",
  },
] as const;

for (const item of cases) {
  const landing = `/categories/${item.category}`;
  const results = `${landing}/search`;
  const requestedDate = "2099-01-01";

  test(`${item.name} searches from its landing and opens a canonical selection`, async ({ page }) => {
    await page.goto(landing);
    const main = page.getByRole("main");
    await expect(main.getByRole("link", { name: item.title })).toHaveAttribute("href", item.product);
    const form = main.getByRole("search", { name: `Search ${item.name}` });
    const keyword = form.getByRole("searchbox", { name: item.keywordLabel });
    await keyword.fill(item.keyword);
    await form.getByRole("button", { name: "Destination Anywhere" }).press("Enter");
    await page.getByRole("dialog", { name: "Choose destination" }).getByRole("button", { name: item.place, exact: true }).click();
    await expect(form.getByRole("button", { name: `Destination ${item.place}` })).toBeFocused();
    await keyword.press("Enter");
    await expect(page).toHaveURL(`${results}?q=${item.keyword}&destination=${item.destination}`);

    const inventory = main.getByRole("region", { name: "Search results" });
    const sidebar = inventory.getByRole("complementary", { name: "Filters" });
    await sidebar.getByRole("checkbox", { name: item.facet, exact: true }).check();
    await expect(inventory.getByRole("status")).toHaveText("1 example");
    await expect(page).toHaveURL(`${results}?q=${item.keyword}&destination=${item.destination}&filter=${item.filter}`);
    await inventory.getByRole("link", { name: item.title }).press("Enter");
    await expect(page).toHaveURL(item.product);
    await expect(main.getByRole("heading", { level: 1 })).toHaveText(item.title);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", item.product);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, follow");
    await expect(main.getByText(item.admission, { exact: true }).first()).toBeVisible();
    await expect(main.getByRole("button", { name: /Preferred visit date/ })).toHaveCount(0);

    const quantity = main.getByRole("group", { name: "Ticket quantity" });
    await expect(quantity.getByRole("button", { name: "Remove one ticket" })).toBeDisabled();
    const add = quantity.getByRole("button", { name: "Add one ticket" });
    await add.click({ clickCount: 2 });
    const reviewButton = main.getByRole("button", { name: "Review selection" });
    await reviewButton.press("Enter");
    const review = page.getByRole("dialog", { name: "Review your example tickets" });
    await expect(review.getByText(item.priceForThree, { exact: true })).toBeVisible();
    await expect(review.getByText(item.schedule, { exact: true })).toBeVisible();
    await expect(review.getByText("Live availability and booking are unavailable for this example.")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(reviewButton).toBeFocused();
    await main.getByRole("button", { name: "Reset selection" }).click();
    await expect(quantity.getByLabel("Selected ticket quantity")).toHaveText("1");
    await page.goBack();
    await expect(page).toHaveURL(`${results}?q=${item.keyword}&destination=${item.destination}&filter=${item.filter}`);
    await page.goForward();
    await expect(page).toHaveURL(item.product);
  });

  test(`${item.name} handles legacy search, invalid schedule preferences and direct URLs`, async ({ page }) => {
    await page.goto(`${results}?date=${requestedDate}&example=${item.sourceId}#ticket-example`);
    await expect(page.getByText("No examples have a published schedule for this date.")).toBeVisible();
    const preview = page.getByRole("region", { name: item.title });
    await expect(preview.getByRole("link", { name: "View full details" })).toHaveAttribute("href", item.product);
    await page.getByRole("link", { name: "Clear search" }).click();
    await expect(page).toHaveURL(results);
    await expect(page.getByText("4 examples", { exact: true })).toBeVisible();

    await page.goto(`${item.product}?date=${requestedDate}&quantity=999&package=unknown`);
    await expect(page.getByText(/unsupported date, package or quantity/)).toBeVisible();
    const quantity = page.getByRole("group", { name: "Ticket quantity" });
    await expect(quantity.getByLabel("Selected ticket quantity")).toHaveText("1");
    await page.reload();
    await expect(page.getByText(/unsupported date, package or quantity/)).toBeVisible();

    const oldSlug = item.product.replace(/[^/]+$/, "old-slug");
    await page.goto(`${oldSlug}?quantity=8&date=${requestedDate}`);
    await expect(page).toHaveURL(`${item.product}?quantity=8`);
    await expect(quantity.getByLabel("Selected ticket quantity")).toHaveText("8");
    await expect(quantity.getByRole("button", { name: "Add one ticket" })).toBeDisabled();
    expect((await page.goto(`${item.product.replace(/demo-[^/]+/, "demo-ticket-unknown")}`))?.status()).toBe(404);
  });

  test(`${item.name} is discoverable through global search and destination links`, async ({ page }) => {
    await page.goto(landing);
    const search = page.getByRole("combobox", { name: "Search Ghumioo" });
    await search.fill(item.title);
    await expect(page.getByRole("option", { name: new RegExp(item.kind) })).toBeVisible();
    await search.press("ArrowDown");
    await search.press("Enter");
    await expect(page).toHaveURL(item.product);

    await search.fill(item.title);
    await search.press("Enter");
    await page.getByRole("list", { name: "Search matches" }).getByRole("link", { name: `${item.title} ${item.kind}` }).click();
    await expect(page).toHaveURL(item.product);

    await page.goto(`/destinations/${item.destination}`);
    await expect(page.getByRole("link", { name: item.title })).toHaveAttribute("href", item.product);
  });

  test.describe(`${item.name} on touch`, () => {
    test.use({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });

    test("applies a filter sheet and reviews a ticket estimate without overflow", async ({ page }) => {
      await page.goto(landing);
      await page.getByRole("link", { name: item.facet, exact: true }).tap();
      const filters = page.getByRole("button", { name: "Filters (1)", exact: true });
      await filters.tap();
      const sheet = page.getByRole("dialog", { name: "Filters" });
      await expect(sheet.getByRole("checkbox", { name: item.facet, exact: true })).toBeChecked();
      await sheet.getByRole("button", { name: "Apply filters" }).tap();
      await expect(filters).toBeFocused();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
      await page.getByRole("link", { name: item.title }).tap();
      await page.getByRole("group", { name: "Mobile ticket summary" }).getByRole("link", { name: "Choose tickets" }).tap();
      await expect(page).toHaveURL(`${item.product}#packages`);
      const add = page.getByRole("button", { name: "Add one ticket" });
      await add.tap();
      await add.tap();
      await page.getByRole("button", { name: "Review selection" }).tap();
      await expect(page.getByRole("dialog").getByText(item.priceForThree, { exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
    });
  });
}


test("resolves all twelve product cards from their dedicated landings", async ({ page }) => {
  const targets = new Set<string>();
  for (const { category, featured, name } of cases) {
    await page.goto(`/categories/${category}`);
    const cards = page.getByRole("region", { name: featured }).getByRole("article");
    await expect(cards).toHaveCount(4);
    for (const link of await cards.getByRole("link").all()) {
      const href = await link.getAttribute("href");
      if (!href) throw new Error(`Missing product URL in ${name}`);
      targets.add(href);
      const response = await page.request.get(href, { maxRedirects: 0 });
      expect(response.status()).toBe(200);
      expect(await response.text()).toContain(`<link rel="canonical" href="${href}"/>`);
    }
  }
  expect(targets.size).toBe(12);
});
