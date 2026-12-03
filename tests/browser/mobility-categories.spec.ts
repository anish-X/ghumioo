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

test("filters an airport departure by capacity and preserves the selected direction", async ({ page }) => {
  await page.goto("/categories/transport");
  await page.getByRole("link", { name: /Kathmandu to Tribhuvan Airport/ }).click();
  const form = page.getByRole("search", { name: "Search Transport" });
  await expect(form.getByRole("button", { name: "Pickup location Kathmandu" })).toBeVisible();
  await expect(form.getByRole("button", { name: "Drop-off location Tribhuvan Airport" })).toBeVisible();
  await form.getByLabel("Passengers").fill("5");
  await form.getByLabel("Luggage items").fill("4");
  await form.getByRole("button", { name: "Search rides" }).click();
  await expect(page).toHaveURL(/origin=kathmandu&destination=ktm-airport&passengers=5&bags=4/);
  await expect(page.getByRole("link", { name: "Kathmandu airport sedan" })).toHaveCount(0);
  await page.getByRole("link", { name: "Kathmandu airport van" }).click();
  const preview = page.getByRole("region", { name: "Kathmandu airport van" });
  await expect(preview.getByText(/Kathmandu to Tribhuvan Airport/)).toBeVisible();
  await expect(preview.getByText("per trip", { exact: true })).toBeVisible();
  await expect(preview.getByText(/airport meeting instructions/)).toBeVisible();
});

test("validates rental chronology and estimates a one-way rental with captured licence preference", async ({ page }) => {
  await page.goto("/categories/self-drive-cars");
  const form = page.getByRole("search", { name: "Search Self-drive Cars" });
  await form.getByRole("button", { name: "Pickup location Choose pickup" }).press("Enter");
  await page.getByRole("dialog", { name: "Choose destination" }).getByRole("button", { name: "Kathmandu", exact: true }).click();
  await form.getByLabel("Return to a different location").check();
  await form.getByRole("button", { name: "Return location Choose return" }).click();
  await page.getByRole("dialog", { name: "Choose destination" }).getByRole("button", { name: "Pokhara", exact: true }).click();
  await form.getByLabel("Driver age").fill("23");
  await form.getByLabel("Licence country").selectOption("other");
  await form.getByText("Pickup and return times", { exact: false }).click();
  for (const [label, day] of [["Pickup date", 1], ["Return date", 3]] as const) {
    await form.getByRole("button", { name: `${label} Select date` }).click();
    const calendar = page.getByRole("dialog", { name: label });
    await calendar.getByRole("button", { name: /next month/i }).click();
    await calendar.locator("td[data-day]:not([data-outside=true]) button:enabled").nth(day).click();
    await page.keyboard.press("Escape");
  }
  await form.getByLabel("Pickup time", { exact: true }).fill("10:00");
  await form.getByRole("button", { name: "Search rentals" }).click();
  await expect(form.getByRole("alert")).toHaveText("Choose a return date and time after pickup.");
  await form.getByLabel("Return time", { exact: true }).fill("10:00");
  await form.getByRole("button", { name: "Search rentals" }).click();
  await expect(page).toHaveURL(/origin=kathmandu&destination=pokhara.*age=23&licence=other/);
  await expect(page.getByRole("link", { name: "Kathmandu manual SUV" })).toHaveCount(0);
  await page.getByRole("link", { name: "Kathmandu compact automatic" }).click();
  const preview = page.getByRole("region", { name: "Kathmandu compact automatic" });
  await expect(preview.getByText("NPR 9,600")).toBeVisible();
  await expect(preview.getByText(/foreign licence documents/)).toBeVisible();
});

test("offers the custom-trip entry for a bus group beyond sample capacity", async ({ page }) => {
  await page.goto("/categories/bus-rentals/search?origin=kathmandu&destination=pokhara&passengers=45");
  await expect(page.getByRole("heading", { name: "No matching vehicle examples" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Explore custom trip quotes" })).toHaveAttribute("href", "/custom-trips");
  await page.goto("/categories/bus-rentals/search?passengers=78&fromDate=invalid");
  await expect(page.getByText("Enter a valid passenger, luggage or age value for this category.")).toBeVisible();
  await page.goto("/categories/bus-rentals/search?fromDate=invalid&fromTime=14%3A00");
  await expect(page.getByText("Choose a valid pickup date and time.")).toBeVisible();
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
    const form = page.getByRole("search", { name: "Search Bike & Scooter Rentals" });
    await form.getByRole("button", { name: "Pickup location Choose pickup" }).tap();
    await page.getByRole("dialog", { name: "Choose destination" }).getByRole("button", { name: "Pokhara", exact: true }).tap();
    await form.getByRole("button", { name: "Search rentals" }).tap();
    await expect(page).toHaveURL(/origin=pokhara&filter=scooter&filter=automatic/);
    await expect(page.getByRole("link", { name: "Pokhara automatic scooter" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Kathmandu city scooter" })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  });
});
