import { expect, test } from "@playwright/test";

const attractions = "/categories/attraction-tickets";
const canonical = "/listings/demo-attraction-001/bhaktapur-heritage-square-pass";

test("keeps the shared directory and traveller links reachable on category and detail pages", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto(attractions);
  const nav = page.getByRole("navigation", { name: "Marketplace categories" });
  const directoryButton = nav.getByRole("button", { name: "All categories" });
  await directoryButton.press("Enter");
  const directory = page.getByRole("dialog", { name: "All categories" });
  await expect(directory.getByRole("link", { name: "Attraction Tickets", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(directory.getByRole("link")).toHaveCount(14);
  await page.keyboard.press("Escape");
  await expect(directoryButton).toBeFocused();
  await expect(nav.getByRole("link", { name: "Destinations", exact: true })).toHaveAttribute("href", "/search?type=destination");
  await expect(nav.getByRole("link", { name: "Become a Supplier", exact: true })).toHaveAttribute("href", "/partners");

  await page.goto(canonical);
  const gallery = page.getByRole("region", { name: "Product gallery" });
  const summary = page.getByRole("complementary", { name: "Ticket summary" });
  const galleryBox = (await gallery.boundingBox())!;
  const summaryBox = (await summary.boundingBox())!;
  expect(summaryBox.x).toBeGreaterThan(galleryBox.x + galleryBox.width);
  expect(summaryBox.y).toBeCloseTo(galleryBox.y, 0);
  await expect(summary.getByRole("link", { name: "Choose tickets" })).toBeInViewport();
  await expect(nav).toBeHidden();
  await page.getByRole("button", { name: "Open marketplace navigation" }).click();
  await expect(page.getByRole("dialog", { name: "Marketplace navigation" }).getByRole("link", { name: "Custom Travel Quotes", exact: true }))
    .toHaveAttribute("href", "/custom-trips");
});

test("keeps canonical sparse results usable when an image fails", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route("**/_next/image?**", (route) => route.abort());
  await page.goto(`${attractions}/search?filter=museum`);
  const card = page.locator("#results article");
  await expect(card).toHaveCount(1);
  await expect(card.getByText("Image unavailable")).toBeVisible();
  const result = card.getByRole("link", { name: "Kathmandu museum entry" });
  await expect(result).toHaveAttribute("href", "/listings/demo-attraction-002/kathmandu-museum-entry");
  expect((await card.boundingBox())?.width).toBeCloseTo(275, 0);
  await result.press("Enter");
  await expect(page).toHaveURL("/listings/demo-attraction-002/kathmandu-museum-entry");
});
