import { expect, test } from "@playwright/test";

const name = "Bhaktapur old-town walk";
const detail = "/listings/demo-tour-001/bhaktapur-old-town-walk";
const results = "/categories/tours-experiences/search?destination=bhaktapur&filter=english";

test("uses canonical primary links across marketplace discovery and preserves filtered history", async ({ page }) => {
  for (const path of ["/", "/categories/tours-experiences", "/destinations/bhaktapur"]) {
    await page.goto(path);
    await expect(page.getByRole("link", { name, exact: true })).toHaveAttribute("href", detail);
  }
  await page.goto(results);
  await page.getByRole("link", { name, exact: true }).click();
  await expect(page).toHaveURL(detail);
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", detail);
  await expect(page.getByRole("link", { name: "Bhaktapur, Nepal" })).toHaveAttribute("href", "/destinations/bhaktapur");
  await page.reload();
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(results);
  await expect(page.getByRole("checkbox", { name: "English", exact: true })).toBeChecked();
  await page.goForward();
  await expect(page).toHaveURL(detail);
});

test("keeps explicit itinerary preview URLs below the results", async ({ page }) => {
  await page.goto(results + "&example=bhaktapur-walk#example");
  await expect(page.getByRole("link", { name: /Preview itinerary/ })).toHaveCount(0);
  await expect(page).toHaveURL(/example=bhaktapur-walk#example$/);
  const preview = page.getByRole("region", { name, exact: true });
  await expect(page.locator("#results ~ #example")).toBeVisible();
  await expect(preview.getByText("Example itinerary", { exact: true })).toBeVisible();
  await expect(preview.getByRole("link", { name: "View full details" })).toHaveAttribute("href", detail);
  await preview.getByRole("link", { name: "Close preview" }).click();
  await expect(page).toHaveURL(results + "#results");
  await expect(preview).toHaveCount(0);
});

test("resolves known records and stale slugs and rejects invalid product IDs", async ({ request, page }) => {
  for (const path of [
    detail,
    "/listings/demo-tour-002/boudhanath-heritage-walk",
    "/listings/demo-tour-003/phewa-lakeside-walk",
    "/listings/demo-tour-004/bandipur-village-visit",
    "/listings/demo-tour-005/bhaktapur-heritage-day-trip",
  ]) expect((await request.get(path)).status(), path).toBe(200);
  const stale = await request.get("/listings/demo-tour-001/old-slug", { maxRedirects: 0 });
  expect(stale.status()).toBe(308);
  await page.goto("/listings/demo-tour-001/old-slug");
  await expect(page).toHaveURL(detail);
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  expect((await request.get("/listings/demo-tour-999/bhaktapur-old-town-walk")).status()).toBe(404);
});

test("opens the gallery, reads package terms and updates the example total", async ({ page }) => {
  await page.goto(detail);
  const photos = page.getByRole("button", { name: "View photos" });
  await photos.click();
  const gallery = page.getByRole("dialog", { name: `${name} gallery` });
  await gallery.getByRole("button", { name: "Next photo" }).click();
  await expect(gallery.getByText(/Photo 2 of 2/)).toBeVisible();
  await expect(gallery.getByRole("img", { name: /Pottery Square/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(photos).toBeFocused();

  const packages = page.getByRole("region", { name: "Package options" });
  await packages.getByText("Package details", { exact: true }).click();
  await expect(packages.getByText("Old-town entry fee", { exact: true })).toBeVisible();
  await packages.getByRole("link", { name: "Plan this package" }).click();
  const planner = page.getByRole("complementary", { name: "Plan your visit" });
  await planner.getByLabel("Preferred date").fill("2000-01-01");
  await expect(planner.getByRole("status")).toHaveText("Choose today or a future date in Nepal.");
  await planner.getByLabel("Preferred date").fill("2099-05-01");
  await expect(planner.getByRole("status")).toHaveCount(0);
  await planner.getByLabel("Participants").selectOption("3");
  await expect(planner.getByText("NPR 6,300", { exact: true })).toBeVisible();
  await expect(planner.getByText(/Live availability and booking are unavailable/)).toBeVisible();
  await expect(page.getByRole("region", { name: "Related experiences" })
    .getByRole("link", { name: "Bhaktapur heritage day trip" })).toHaveAttribute("href", "/listings/demo-tour-005/bhaktapur-heritage-day-trip");
});

test.describe("tour detail on touch", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("opens the planning panel from the mobile action area and updates its estimate", async ({ page }) => {
    await page.goto(detail);
    const action = page.getByLabel("Mobile planning action");
    const link = action.getByRole("link", { name: "Plan your visit" });
    await expect(link).toBeInViewport();
    await link.tap();
    await expect(page).toHaveURL(detail + "#plan");
    const planner = page.getByRole("complementary", { name: "Plan your visit" });
    await expect(planner.getByLabel("Participants")).toBeInViewport();
    await planner.getByLabel("Participants").selectOption("2");
    await expect(action.getByText("NPR 4,200", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  });
});
