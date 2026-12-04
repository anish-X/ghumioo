import { expect, test } from "@playwright/test";

const categories = [
  { id: "attraction-tickets", title: "Attraction Tickets", group: "Things to do", browse: "Browse by attraction" },
  { id: "club-tickets", title: "Club Tickets", group: "Events & nightlife", browse: "Find your night out" },
  { id: "mela-tickets", title: "Mela Tickets", group: "Events & nightlife", browse: "Browse by fair type" },
  { id: "event-tickets", title: "Event Tickets", group: "Events & nightlife", browse: "Browse event formats" },
] as const;

for (const { id, title, group, browse } of categories) {
  test(`opens ${title} through the marketplace menu`, async ({ page }) => {
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Marketplace categories", exact: true });
    await nav.getByRole("button", { name: group, exact: true }).click();
    await page.getByRole("dialog", { name: group, exact: true }).getByRole("link", { name: title, exact: true }).click();

    await expect(page).toHaveURL(`/categories/${id}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await expect(page).toHaveTitle(`${title} · Ghumioo`);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `/categories/${id}`);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /Nepal/);
    await expect(page.getByRole("region", { name: browse })).toBeVisible();
    await expect(page.getByRole("main").getByText("per ticket", { exact: true })).toHaveCount(4);
  });
}

test("filters attractions by destination and entry validity with a date preference", async ({ page }) => {
  await page.goto("/categories/attraction-tickets");
  const form = page.getByRole("search", { name: "Search Attraction Tickets" });
  await form.getByRole("button", { name: "Destination Anywhere" }).press("Enter");
  const picker = page.getByRole("dialog", { name: "Choose destination" });
  await picker.getByRole("searchbox", { name: "Find a destination" }).fill("Kathmandu");
  await picker.getByRole("button", { name: "Kathmandu", exact: true }).click();
  await expect(form.getByRole("button", { name: "Destination Kathmandu" })).toBeFocused();

  await form.getByRole("button", { name: "Visit date Select date" }).click();
  const calendar = page.getByRole("dialog", { name: "Visit date" });
  await calendar.locator("td[data-day]:not([data-outside=true]) button:enabled").first().click();
  await page.keyboard.press("Escape");
  await form.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page).toHaveURL(/destination=kathmandu&date=\d{4}-\d{2}-\d{2}/);
  const filters = page.getByRole("complementary", { name: "Filters" });
  await filters.getByRole("checkbox", { name: "Timed entry" }).check();
  const museum = page.getByRole("link", { name: "Kathmandu museum entry" });
  await expect(museum).toBeVisible();
  await expect(page.getByText("1 example", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/filter=timed-entry/);
  const date = new URL(page.url()).searchParams.get("date");
  await museum.click();
  await expect(page).toHaveURL(`/listings/demo-attraction-002/kathmandu-museum-entry?date=${date}`);
  await expect(page.getByRole("button", { name: /Preferred visit date .*\d{4}/ })).toBeVisible();
});

test("filters mela passes and keeps ticket quantity through event results and legacy previews", async ({ page }) => {
  await page.goto("/categories/mela-tickets/search?filter=weekend");
  await expect(page.getByText("2 examples", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Pokhara food mela" })).toHaveCount(0);
  await page.goto("/categories/event-tickets/search?filter=reserved");
  await page.getByRole("button", { name: /Edit search$/ }).click();
  const form = page.getByRole("search", { name: "Search Event Tickets" });
  await form.getByLabel("Ticket quantity").selectOption("3");
  await form.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page).toHaveURL(/quantity=3&filter=reserved/);
  await page.getByRole("link", { name: "Bhaktapur courtyard performance" }).click();
  await expect(page).toHaveURL("/listings/demo-event-002/bhaktapur-courtyard-performance?quantity=3");
  await page.getByRole("button", { name: "Review selection" }).click();
  await expect(page.getByRole("dialog").getByText("NPR 3,300")).toBeVisible();
  await page.goto("/categories/event-tickets/search?quantity=3&filter=reserved&example=bhaktapur-show#ticket-example");
  const preview = page.getByRole("region", { name: "Bhaktapur courtyard performance" });
  await expect(preview.getByRole("link", { name: "View full details" })).toHaveAttribute("href",
    "/listings/demo-event-002/bhaktapur-courtyard-performance?quantity=3");
  await expect(preview.getByText("NPR 3,300")).toBeVisible();
  await expect(preview.getByText(/estimated total for 3 tickets/)).toBeVisible();
  await preview.getByRole("link", { name: "Close preview" }).click();
  await expect(page).toHaveURL(/quantity=3&filter=reserved#results$/);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, follow");
});

test.describe("club discovery on touch", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("applies a late-night filter and opens the age and ID terms", async ({ page }) => {
    await page.goto("/categories/club-tickets");
    await page.getByRole("link", { name: "Club entry", exact: true }).tap();
    await page.getByRole("button", { name: "Filters", exact: true }).tap();
    const sheet = page.getByRole("dialog", { name: "Filters" });
    await sheet.getByRole("checkbox", { name: "Late night" }).tap();
    await sheet.getByRole("button", { name: "Apply filters" }).tap();
    await expect(page.getByRole("button", { name: "Filters", exact: true })).toBeFocused();
    await expect(page).toHaveURL("/categories/club-tickets/search?filter=club&filter=late-night");
    await page.reload();
    await page.getByRole("link", { name: "Lakeside late club entry" }).tap();
    await expect(page).toHaveURL("/listings/demo-club-004/lakeside-late-club-entry");
    await expect(page.getByRole("region", { name: "Entry and terms" }).getByText(/minimum age/)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  });
});

test("validates ticket query values and supports empty-state recovery and price sorting", async ({ page }) => {
  await page.goto("/categories/mela-tickets/search?date=2026-02-31&quantity=999&filter=unknown");
  await expect(page.getByText("Choose today or a future date.")).toBeVisible();
  await page.getByRole("button", { name: /Edit search$/ }).click();
  await expect(page.getByLabel("Ticket quantity")).toHaveValue("1");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("group", { name: "Applied filters" })).toHaveCount(0);
  await page.getByRole("link", { name: "Clear search" }).click();
  await page.getByRole("combobox", { name: "Sort by" }).click();
  await page.getByRole("option", { name: "Lowest ticket price" }).click();
  await expect(page.getByRole("region", { name: "Search results" }).getByRole("article").first())
    .toContainText("Pokhara food mela");
});
