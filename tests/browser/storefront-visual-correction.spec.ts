import { expect, test } from "@playwright/test";

const attractions = "/categories/attraction-tickets";
const attraction = "/listings/demo-attraction-001/bhaktapur-heritage-square-pass";
const tour = "/listings/demo-tour-001/bhaktapur-old-town-walk";

test("uses browse and compact headers while keeping the marketplace pathways in reach", async ({ page }) => {
  await page.goto("/");
  const header = page.locator("header[data-slot=marketplace-header]");
  const browse = header.getByRole("navigation", { name: "Marketplace categories" });
  await expect(browse).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Homepage categories" }).getByRole("link")).toHaveCount(6);
  await page.goto(attractions);
  await expect(browse).toBeVisible();

  for (const path of ["/search?q=Bhaktapur", `${attractions}/search`, attraction, tour]) {
    await page.goto(path);
    await expect(browse).toBeHidden();
    await expect(header.getByRole("combobox", { name: "Search Ghumioo" })).toBeVisible();
    const trigger = header.getByRole("button", { name: "Open marketplace navigation" });
    await trigger.press("Enter");
    const menu = page.getByRole("dialog", { name: "Marketplace navigation" });
    await expect(menu.getByRole("link", { name: "Destinations", exact: true })).toHaveAttribute("href", "/search?type=destination");
    await expect(menu.getByRole("link", { name: "Custom Travel Quotes", exact: true })).toHaveAttribute("href", "/custom-trips");
    await expect(menu.getByRole("link", { name: "Become a Supplier", exact: true })).toHaveAttribute("href", "/partners");
    await expect(menu.locator('a[href^="/categories/"]')).toHaveCount(14);
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
  }
});

test("preserves global query, category, canonical result and sorting history", async ({ page }) => {
  await page.goto("/search?q=Bhaktapur");
  await expect(page.getByRole("combobox", { name: "Search Ghumioo" })).toHaveValue("Bhaktapur");
  const types = page.getByRole("navigation", { name: "Result types" });
  const list = page.getByRole("list", { name: "Search matches" });
  await expect(types.getByRole("link", { name: "All", exact: true })).toHaveAttribute("aria-current", "page");
  await types.getByRole("link", { name: "Experiences", exact: true }).click();
  await expect(page).toHaveURL("/search?q=Bhaktapur&kind=experience");
  await expect(types.getByRole("link", { name: "Experiences", exact: true })).toHaveAttribute("aria-current", "page");
  const result = list.getByRole("link", { name: "Bhaktapur old-town walk Experience", exact: true });
  await expect(result).toHaveAttribute("href", tour);
  await page.getByRole("link", { name: "Sort by name" }).click();
  await expect(page).toHaveURL("/search?q=Bhaktapur&kind=experience&sort=name");
  await page.goBack();
  await expect(page).toHaveURL("/search?q=Bhaktapur&kind=experience");
  await result.click();
  await expect(page).toHaveURL(tour);
});

test("presents a single attraction photo and a commercial offer with running totals", async ({ page }) => {
  await page.goto(attraction);
  const gallery = page.getByRole("region", { name: "Product gallery" });
  await expect(gallery.getByRole("img")).toHaveCount(1);
  const summary = page.getByRole("complementary", { name: "Ticket summary" });
  await expect(summary.locator("dl")).toHaveCount(0);
  await summary.getByRole("link", { name: "Choose tickets" }).press("Enter");
  const nav = page.getByRole("navigation", { name: "On this page" });
  await expect(nav.getByRole("link", { name: "Packages" })).toHaveAttribute("aria-current", "location");
  const offer = page.locator('[data-slot="package-offer"]');
  await expect(offer.getByRole("radio")).toBeChecked();
  await offer.getByText("Package details", { exact: true }).press("Enter");
  await expect(offer.locator("details")).toHaveAttribute("open", "");
  await page.getByRole("button", { name: "Add one ticket" }).press("Enter");
  await expect(summary.getByText("NPR 1,700", { exact: true })).toBeVisible();
  await expect(nav).toBeInViewport();
});

test("shows a tour itinerary with real stages and reports the active section", async ({ page }) => {
  await page.goto(tour);
  const summary = page.getByRole("complementary", { name: "Experience summary" });
  await expect(summary.getByRole("textbox")).toHaveCount(0);
  await expect(summary.getByRole("link", { name: "See package options" })).toBeInViewport();
  const nav = page.getByRole("navigation", { name: "Experience sections" });
  const itineraryLink = nav.getByRole("link", { name: "Itinerary" });
  await itineraryLink.press("Enter");
  await expect(itineraryLink).toHaveAttribute("aria-current", "location");
  const itinerary = page.getByRole("region", { name: "Example itinerary" });
  await expect(itinerary.getByRole("listitem")).toHaveCount(2);
  await expect(itinerary.getByText("Meet near Durbar Square", { exact: true })).toBeVisible();
  await expect(itinerary.getByText("Activity", { exact: true })).toBeVisible();
  await expect(nav).toBeInViewport();
});

test("keeps a failed product photo usable without repeating the lead", async ({ page }) => {
  await page.route("**/_next/image?**", (route) => route.abort());
  await page.goto(attraction);
  const gallery = page.getByRole("region", { name: "Product gallery" });
  await expect(gallery.getByText("Image unavailable", { exact: true })).toBeVisible();
  await expect(gallery.getByRole("img")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Bhaktapur heritage square pass", level: 1 })).toBeVisible();
});

test.describe("tour commerce at 360px", () => {
  test.use({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });

  test("uses the same participant estimate in the inline plan and pinned action", async ({ page }) => {
    await page.goto(tour);
    const action = page.getByRole("group", { name: "Mobile planning action" });
    await action.getByRole("link", { name: "Plan your visit" }).tap();
    const planner = page.getByRole("complementary", { name: "Plan your visit" });
    await planner.getByLabel("Participants").selectOption("3");
    await expect(action.getByText("NPR 6,300", { exact: true })).toBeInViewport();
    await expect(planner.getByText("NPR 6,300", { exact: true })).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  });
});
