import { expect, test } from "@playwright/test";

const admission = "/listings/demo-attraction-001/bhaktapur-heritage-square-pass";
const tour = "/listings/demo-tour-001/bhaktapur-old-town-walk";
const charter = "/listings/demo-charter-001/kathmandu-pokhara-coach";
const transfer = "/listings/demo-transport-001/kathmandu-airport-sedan";

test("keeps a neutral sedan fallback and presents the journey total above the terms", async ({ page }) => {
  await page.goto(transfer);
  const gallery = page.locator('[data-slot="product-gallery"]');
  await expect(gallery.getByText("Image unavailable")).toBeVisible();
  await expect(gallery.getByRole("button", { name: "View photo" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Plan your journey" })).toBeVisible();

  await page.goto(`${transfer}?fromDate=2099-05-01`);
  await page.getByRole("button", { name: "Review example journey" }).press("Enter");
  const review = page.getByRole("dialog", { name: "Review your example journey" });
  await expect(review.getByRole("heading")).toBeFocused();
  await expect(review.getByText("per vehicle per one-way trip")).toBeVisible();
  const total = review.locator('[data-slot="review-total"]');
  await expect(total).toHaveText("NPR 1,800");
  await review.getByRole("button", { name: "Back to vehicle options" }).click();
  await expect(page.getByRole("button", { name: "Review example journey" })).toBeFocused();
});

test("keeps detail section links in one row and restores direct hashes with history", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(`${tour}#itinerary-title`);
  const sections = page.getByRole("navigation", { name: "Experience sections" });
  const itinerary = sections.getByRole("link", { name: "Itinerary" });
  await expect(itinerary).toHaveAttribute("aria-current", "location");
  expect((await sections.boundingBox())?.height).toBeLessThan(50);
  await sections.getByRole("link", { name: "Related" }).press("Enter");
  await expect(page).toHaveURL(`${tour}#related`);
  await expect(sections.getByRole("link", { name: "Related" })).toHaveAttribute("aria-current", "location");
  await page.goBack();
  await expect(itinerary).toHaveAttribute("aria-current", "location");
  await page.goForward();
  await expect(page).toHaveURL(`${tour}#related`);
});

test("updates the transfer direction in the opening, pickup section and review", async ({ page }) => {
  await page.goto(`${transfer}?fromDate=2099-05-01&passengers=2`);
  const route = page.getByLabel("One-way route");
  await route.selectOption("kathmandu:ktm-airport");
  const heading = page.locator('[data-slot="detail-route"]');
  await expect(heading.getByRole("link").first()).toHaveText("Kathmandu");
  await expect(heading.getByRole("link").last()).toHaveText("Tribhuvan Airport");
  await expect(page.locator("#pickup").getByText(/Kathmandu.*Tribhuvan Airport/)).toBeVisible();
  const trigger = page.getByRole("button", { name: "Review example journey" });
  await trigger.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Review your example journey" });
  await expect(dialog.getByText("Pickup location", { exact: true }).locator("..")).toContainText("Kathmandu");
  await expect(dialog.getByText("Drop-off location", { exact: true }).locator("..")).toContainText("Tribhuvan Airport");
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await page.reload();
  await expect(route).toHaveValue("kathmandu:ktm-airport");
});

test("persists valid charter itinerary intent through stale URLs and quotation handoff", async ({ page }) => {
  const query = "?origin=kathmandu&destination=pokhara&fromDate=2099-05-01&passengers=20";
  const planner = page.getByRole("region", { name: "Plan your charter" });
  await page.goto(`${charter}${query}`);
  for (const itinerary of ["return", "multi-day", "multiple-stops"]) {
    await planner.getByLabel("Trip type").selectOption(itinerary);
    await expect(page).toHaveURL(`${charter}${query}&itinerary=${itinerary}`);
    await expect(planner.getByRole("button", { name: "Review example charter" })).toHaveCount(0);
  }
  await page.goto(`${charter.replace(/[^/]+$/, "stale")}${query}&itinerary=multiple-stops&extra=discard`);
  await expect(page).toHaveURL(`${charter}${query}&itinerary=multiple-stops`);
  await expect(planner.getByLabel("Trip type")).toHaveValue("multiple-stops");
  await planner.getByRole("link", { name: "Explore custom trip quotes" }).click();
  const quote = page.getByRole("region", { name: "Your charter planning details" });
  await expect(quote).toContainText("Multiple stops");
  await expect(quote).toContainText("20 passengers");
  await expect(quote).toContainText("Request submission is not available yet.");
});

test.describe("short touch reviews", () => {
  test.use({ viewport: { width: 360, height: 420 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });

  test("restores ticket quantity and reviews from the sticky action with a short viewport", async ({ page }) => {
    await page.goto(`${admission}?date=2099-05-01`);
    const bar = page.getByRole("group", { name: "Mobile ticket summary" });
    const action = bar.getByRole("button", { name: "Review tickets" });
    await expect(action).toBeInViewport();
    await page.getByRole("button", { name: "Add one ticket" }).tap();
    await expect(page).toHaveURL(`${admission}?date=2099-05-01&quantity=2`);
    await page.reload();
    await expect(bar).toContainText("NPR 1,700");
    await expect(page.getByLabel("Selected ticket quantity")).toHaveText("2");
    await action.tap();
    const review = page.getByRole("dialog", { name: "Review your example tickets" });
    await expect(review).toContainText("2 × NPR 850 per ticket");
    await expect(review).toContainText("NPR 1,700");
    await page.keyboard.press("Shift+Tab");
    await expect(review.locator(":focus")).toHaveCount(1);
    await review.getByRole("button", { name: "Back to selection" }).tap();
    await expect(action).toBeFocused();
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", admission);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  });
});

test.describe("landscape touch gallery", () => {
  test.use({ viewport: { width: 667, height: 375 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });

  test("keeps photo navigation tappable below the image", async ({ page }) => {
    await page.goto(tour);
    const viewer = page.getByRole("region", { name: "Product gallery" }).getByRole("button", { name: "View photos", exact: true });
    await viewer.tap();
    const gallery = page.getByRole("dialog", { name: "Bhaktapur old-town walk gallery" });
    await gallery.getByRole("button", { name: "Previous photo" }).tap();
    await expect(gallery.getByText(/Photo 2 of 2/)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(viewer).toBeFocused();
  });
});

test("associates the automatic SUV cabin photo with the matching transmission", async ({ page }) => {
  const gallery = page.getByRole("region", { name: "Product gallery" });
  await page.goto("/listings/demo-car-002/kathmandu-manual-suv");
  await expect(gallery.getByRole("button", { name: "View photo", exact: true })).toBeVisible();
  await expect(gallery.getByRole("button", { name: /automatic SUV dashboard/ })).toHaveCount(0);
  await page.goto("/listings/demo-car-004/bhaktapur-automatic-suv");
  await expect(gallery.getByRole("button", { name: /View photo 2: .*automatic SUV dashboard/ })).toBeVisible();
});
