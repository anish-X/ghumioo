import { expect, test } from "@playwright/test";

const categories = [
  { id: "transport", name: "Transport", discovery: "Explore popular routes" },
  { id: "self-drive-cars", name: "Self-drive Cars", discovery: "Choose a pickup city" },
  { id: "bus-rentals", name: "Bus Rentals", discovery: "Explore charter routes" },
  { id: "bike-scooter-rentals", name: "Bike & Scooter Rentals", discovery: "Explore pickup locations" },
] as const;

for (const { id, name, discovery } of categories) {
  test(`opens ${name} from the marketplace navigation`, async ({ page }) => {
    await page.goto("/");
    const navigation = page.getByRole("navigation", { name: "Marketplace categories", exact: true });
    await navigation.getByRole("button", { name: "Transport & rentals", exact: true }).click();
    await page.getByRole("dialog", { name: "Transport & rentals" }).getByRole("link", { name, exact: true }).click();
    await expect(page).toHaveURL(`/categories/${id}`);
    await expect(page).toHaveTitle(`${name} · Ghumioo`);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `/categories/${id}`);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /Nepal/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
    await expect(page.getByRole("search", { name: `Search ${name}` })).toBeVisible();
    await expect(page.getByRole("region", { name: discovery })).toBeVisible();
  });
}

test("opens a canonical airport service and preserves legacy preview links", async ({ page }) => {
  await page.goto("/categories/transport");
  await page.getByRole("link", { name: /Kathmandu to Tribhuvan Airport/ }).click();
  await expect(page).toHaveURL(/origin=kathmandu&destination=ktm-airport/);
  await page.getByRole("link", { name: "Kathmandu airport van", exact: true }).click();
  await expect(page).toHaveURL(/demo-transport-002\/kathmandu-airport-van\?origin=kathmandu&destination=ktm-airport/);
  await expect(page.getByLabel("One-way route")).toHaveValue("kathmandu:ktm-airport");
  await expect(page.getByRole("region", { name: "Pickup and drop-off" }).getByText(/airport meeting instructions/)).toBeVisible();

  await page.goto("/categories/transport/search?origin=kathmandu&destination=ktm-airport&passengers=5&bags=4&example=airport-van#vehicle-example");
  const preview = page.getByRole("region", { name: "Kathmandu airport van" });
  await expect(preview.getByText(/Kathmandu.*to.*Tribhuvan Airport/)).toBeVisible();
  await expect(preview.getByRole("link", { name: "View service details" })).toHaveAttribute("href", /demo-transport-002/);
  await expect(page.getByRole("link", { name: "Kathmandu airport sedan" })).toHaveCount(0);
});

test("validates rental chronology and estimates a one-way rental with captured licence preference", async ({ page }) => {
  await page.goto("/categories/self-drive-cars");
  const form = page.getByRole("search", { name: "Search Self-drive Cars" });
  await form.getByRole("button", { name: "Pickup location Choose location" }).press("Enter");
  await page.getByRole("dialog", { name: "Pickup location" }).getByRole("button", { name: /^Kathmandu/ }).click();
  await form.getByLabel("Return to a different location").check();
  await form.getByRole("button", { name: "Return location Choose location" }).click();
  await page.getByRole("dialog", { name: "Return location" }).getByRole("button", { name: /^Pokhara/ }).click();
  await form.getByText("Driver preferences").click();
  await form.getByLabel("Driver age").fill("23");
  await form.getByLabel("Licence country").selectOption("other");

  await form.getByRole("button", { name: "Pickup date Select date" }).click();
  const pickup = page.getByRole("dialog", { name: "Pickup date" });
  await pickup.getByRole("button", { name: /next month/i }).click();
  await pickup.locator("td[data-day]:not([data-outside=true]) button:enabled").nth(1).click();
  await pickup.getByRole("button", { name: "Done" }).click();
  await form.getByRole("button", { name: "Return date Select date" }).click();
  const returnCalendar = page.getByRole("dialog", { name: "Return date" });
  await returnCalendar.locator("td[data-day]:not([data-outside=true]) button:enabled").nth(2).click();
  await returnCalendar.getByRole("button", { name: "Done" }).click();

  await form.getByRole("button", { name: "Pickup time Select time" }).click();
  await page.getByRole("dialog", { name: "Pickup time" }).getByRole("button", { name: "10:00", exact: true }).click();
  await form.getByRole("button", { name: "Search rentals" }).click();
  await expect(form.getByRole("alert")).toHaveText("Choose a valid return date and time.");
  await expect(form.getByRole("alert")).toBeFocused();
  await form.getByRole("button", { name: "Return time Select time" }).click();
  await page.getByRole("dialog", { name: "Return time" }).getByRole("button", { name: "10:00", exact: true }).click();
  await form.getByRole("button", { name: "Search rentals" }).click();
  await expect(page).toHaveURL(/origin=kathmandu&destination=pokhara.*age=23&licence=other/);
  await expect(page.getByRole("link", { name: "Kathmandu manual SUV" })).toHaveCount(0);
  await page.getByRole("link", { name: "Kathmandu compact automatic" }).click();
  await expect(page).toHaveURL(/demo-car-001.*age=23&licence=other/);
  await page.getByRole("button", { name: "Review example rental" }).click();
  const review = page.getByRole("dialog", { name: "Review your example rental" });
  await expect(review.getByText("NPR 9,600")).toBeVisible();
  await expect(review.getByText("Other country")).toBeVisible();
});

test("offers the custom-trip entry for a bus group beyond sample capacity", async ({ page }) => {
  await page.goto("/categories/bus-rentals/search?origin=kathmandu&destination=pokhara&passengers=45");
  await expect(page.getByRole("heading", { name: "No matching vehicle examples" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Explore custom trip quotes" })).toHaveAttribute("href", /\/custom-trips\?.*passengers=45.*source=bus-rentals/);
  await page.goto("/categories/bus-rentals/search?passengers=78&fromDate=invalid");
  await expect(page.getByText("Enter a group size between 1 and 56 passengers.")).toBeVisible();
  await page.goto("/categories/bus-rentals/search?fromDate=invalid&fromTime=14%3A00");
  await expect(page.getByText("Choose a valid departure date.")).toBeVisible();
});

test.describe("bike and scooter search on touch", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("applies a transmission filter and keeps it when editing pickup", async ({ page }) => {
    await page.goto("/categories/bike-scooter-rentals");
    await page.getByRole("link", { name: "Scooter", exact: true }).tap();
    await page.getByRole("button", { name: "Filters (1)", exact: true }).tap();
    const sheet = page.getByRole("dialog", { name: "Filters" });
    await sheet.getByRole("checkbox", { name: "Automatic", exact: true }).tap();
    await sheet.getByRole("button", { name: "Apply filters" }).tap();
    await expect(page.getByRole("button", { name: "Filters (2)", exact: true })).toBeFocused();
    await page.getByRole("button", { name: "Edit search" }).tap();
    const form = page.getByRole("search", { name: "Search Bike & Scooter Rentals" });
    await form.getByRole("button", { name: "Pickup location Choose location" }).tap();
    await page.getByRole("dialog", { name: "Pickup location" }).getByRole("button", { name: /^Pokhara/ }).tap();
    await form.getByRole("button", { name: "Search rentals" }).tap();
    await expect(page).toHaveURL(/origin=pokhara&filter=scooter&filter=automatic/);
    await expect(page.getByRole("link", { name: "Pokhara automatic scooter" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Kathmandu city scooter" })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  });
});
