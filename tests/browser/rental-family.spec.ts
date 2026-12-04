import { expect, test } from "@playwright/test";

const car = "/categories/self-drive-cars";
const bike = "/categories/bike-scooter-rentals";
const carDetail = "/listings/demo-car-001/kathmandu-compact-automatic";
const bikeDetail = "/listings/demo-bike-001/pokhara-automatic-scooter";
const timing = "fromDate=2099-12-31&fromTime=10%3A00&toDate=2100-01-01&toTime=10%3A01";

test("opens canonical vehicles from both category landings and restores valid preferences across stale slugs", async ({ page }) => {
  for (const [category, title, canonical] of [
    [car, "Kathmandu compact automatic", carDetail], [bike, "Pokhara automatic scooter", bikeDetail],
  ] as const) {
    await page.goto(category);
    await page.getByRole("link", { name: title, exact: true }).click();
    await expect(page).toHaveURL(canonical);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", canonical);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  }
  const response = await page.goto(`/listings/demo-car-001/old-car?origin=kathmandu&destination=pokhara&${timing}&option=kathmandu-compact&noise=1`);
  expect(response?.status()).toBe(200);
  await expect(page).toHaveURL(`${carDetail}?origin=kathmandu&destination=pokhara&${timing}&option=kathmandu-compact`);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", carDetail);
  await expect(page.getByLabel("Return location", { exact: true })).toHaveValue("pokhara");
  await expect(page.getByRole("complementary", { name: "Rental price summary" }).getByText("NPR 9,600")).toBeVisible();
  const missing = await page.goto("/listings/demo-car-999/missing");
  expect(missing?.status()).toBe(404);
});

test("recovers from unsupported and invalid routes and offers searchable valid alternatives", async ({ page }) => {
  await page.goto(`${bike}/search?origin=pokhara&destination=kathmandu`);
  await expect(page.getByText("No rental example supports this pickup and return combination.")).toBeVisible();
  await page.getByRole("button", { name: "Edit search" }).click();
  const sheet = page.getByRole("dialog", { name: "Edit rental search" });
  await sheet.getByLabel("Return to a different location").uncheck();
  await sheet.getByRole("button", { name: "Search rentals" }).click();
  await expect(page).toHaveURL(`${bike}/search?origin=pokhara`);
  await expect(page.getByRole("link", { name: "Pokhara automatic scooter" })).toBeVisible();
  await page.goto(`${car}/search?origin=kathmandu&fromDate=2099-02-29&fromTime=10:00`);
  await expect(page.getByText("Choose a valid pickup date and time.")).toBeVisible();
  await page.goto(car);
  const form = page.getByRole("search", { name: "Search Self-drive Cars" });
  await form.getByRole("button", { name: /Pickup location/ }).click();
  const picker = page.getByRole("dialog", { name: "Pickup location" });
  await picker.getByRole("searchbox").fill("nonsense");
  await expect(picker.getByText("No locations match. Try a different city name.")).toBeVisible();
  await picker.getByRole("searchbox").fill("bhakt");
  await picker.getByRole("button", { name: /^Bhaktapur/ }).click();
  await expect(form.getByLabel("Return to a different location")).toBeDisabled();
});

test("filters real rental attributes, sorts daily prices and preserves URL history", async ({ page }) => {
  await page.goto(`${car}/search?origin=kathmandu&${timing}`);
  const cards = page.locator('[data-slot="rental-card"]');
  await expect(cards).toHaveCount(2);
  await page.getByRole("button", { name: /^Sort by/ }).click();
  await page.getByRole("menuitemradio", { name: "Highest daily rate" }).click();
  await expect(cards.first()).toContainText("Kathmandu manual SUV");
  await expect(cards.first()).toContainText("NPR 15,800");
  await page.getByRole("checkbox", { name: "Automatic", exact: true }).check();
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText("Kathmandu compact automatic");
  await page.getByRole("checkbox", { name: "SUV", exact: true }).check();
  await expect(page.getByRole("heading", { name: "No matching rental examples" })).toBeVisible();
  await page.getByRole("button", { name: "Clear all filters" }).click();
  await expect(cards).toHaveCount(2);
  await page.goBack();
  await expect(page.getByRole("heading", { name: "No matching rental examples" })).toBeVisible();
  await page.goBack();
  await expect(cards).toHaveCount(1);
  await page.reload();
  await expect(cards.first()).toContainText("Kathmandu compact automatic");
  await page.goForward();
  await expect(page.getByRole("heading", { name: "No matching rental examples" })).toBeVisible();
});

test("keeps legacy preview URLs and adjusts options from different listings", async ({ page }) => {
  await page.goto(`${bike}/search?origin=kathmandu&destination=pokhara&${timing}&example=kathmandu-bike#vehicle-example`);
  const preview = page.getByRole("region", { name: "Kathmandu manual motorcycle" });
  await expect(preview.getByText("NPR 5,700 example total")).toBeVisible();
  await preview.getByRole("link", { name: "View vehicle details" }).click();
  await expect(page).toHaveURL(/demo-bike-002.*origin=kathmandu&destination=pokhara/);
  await page.goto(`${bikeDetail}?origin=bhaktapur&destination=kathmandu&${timing}&option=kathmandu-bike`);
  await expect(page.getByText(/Some preferences were adjusted for this vehicle/)).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Rental price summary" }).getByText("NPR 2,800")).toBeVisible();
});

test("finds rentals from global suggestions, submitted search and canonical destinations", async ({ page }) => {
  await page.goto("/");
  const search = page.getByRole("combobox", { name: "Search Ghumioo" });
  await search.fill("Pokhara automatic scooter");
  await expect(page.getByRole("option", { name: "Pokhara automatic scooter Vehicle rental" })).toBeVisible();
  await search.press("ArrowDown");
  await search.press("Enter");
  await expect(page).toHaveURL(bikeDetail);
  await search.fill("Kathmandu manual SUV");
  await search.press("Enter");
  await page.getByRole("link", { name: /Kathmandu manual SUV/ }).click();
  await expect(page).toHaveURL("/listings/demo-car-002/kathmandu-manual-suv");
  await page.getByRole("link", { name: "Kathmandu pickup" }).click();
  await expect(page).toHaveURL("/destinations/kathmandu");
  await page.getByRole("link", { name: "Kathmandu city scooter", exact: true }).click();
  await expect(page).toHaveURL("/listings/demo-bike-003/kathmandu-city-scooter");
});

test.describe("rental planner on a narrow touch screen", () => {
  test.use({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });

  test("keeps the price and review synchronized through time edits, reload, focus return and reset", async ({ page }) => {
    await page.goto(`${bikeDetail}?origin=pokhara&${timing}&option=pokhara-scooter`);
    const action = page.getByRole("complementary", { name: "Mobile rental action" });
    await expect(action.getByText("NPR 2,800")).toBeVisible();
    await page.getByRole("button", { name: "Return time 10:01" }).tap();
    const time = page.getByRole("dialog", { name: "Return time" });
    await time.getByRole("button", { name: "10:00", exact: true }).tap();
    await expect(action.getByText("NPR 1,400")).toBeVisible();
    await page.reload();
    const trigger = action.getByRole("button", { name: "Review example rental" });
    await trigger.tap();
    const review = page.getByRole("dialog", { name: "Review your example rental" });
    await expect(review.getByText("1 day", { exact: true })).toHaveCount(2);
    await expect(review.getByText("NPR 1,400", { exact: true })).toHaveCount(2);
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await page.getByRole("button", { name: "Reset rental preferences" }).tap();
    await action.getByRole("button", { name: "Select rental options" }).tap();
    await expect(page.locator("#rental-options").getByRole("alert")).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  });
});
