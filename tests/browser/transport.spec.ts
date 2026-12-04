import { expect, test, type Locator, type Page } from "@playwright/test";

const landing = "/categories/transport";
const search = `${landing}/search`;
const sedan = "/listings/demo-transport-001/kathmandu-airport-sedan";
const van = "/listings/demo-transport-002/kathmandu-airport-van";
const date = "2099-12-29";

async function chooseLocation(page: Page, scope: Locator, label: string, location: string) {
  await scope.getByRole("button", { name: new RegExp(label) }).click();
  const chooser = page.getByRole("dialog", { name: label, exact: true });
  await chooser.getByRole("searchbox", { name: new RegExp(`Find ${label}`, "i") }).fill(location);
  await chooser.getByRole("button", { name: new RegExp(location, "i") }).click();
}

test("searches a directed route from landing and carries date, pickup time, passengers and luggage into review", async ({ page }) => {
  await page.goto(landing);
  const form = page.getByRole("search", { name: "Search Transport", exact: true });
  await form.getByRole("button", { name: "Search rides" }).click();
  await expect(form.getByRole("alert")).toBeFocused();

  await form.getByRole("button", { name: /Pickup location/ }).press("Enter");
  const picker = page.getByRole("dialog", { name: "Pickup location", exact: true });
  const input = picker.getByRole("searchbox", { name: "Find pickup location" });
  await input.fill("Atlantis");
  await expect(picker.getByRole("status")).toHaveText(/No matching locations/);
  await input.fill("airport");
  await input.press("Tab");
  await page.keyboard.press("Enter");
  await expect(form.getByRole("button", { name: /Pickup location Tribhuvan Airport/ })).toBeFocused();
  await chooseLocation(page, form, "Drop-off location", "Kathmandu");
  await form.getByRole("button", { name: "Reverse route" }).click();
  await expect(form.getByRole("button", { name: /Pickup location Kathmandu/ })).toBeVisible();

  await form.getByRole("button", { name: /Departure date/ }).click();
  const calendar = page.getByRole("dialog", { name: "Departure date" });
  await calendar.getByRole("button", { name: /next month/i }).click();
  const day = calendar.locator("td[data-day]:not([data-outside=true])").nth(2);
  const date = await day.getAttribute("data-day");
  await day.getByRole("button").click();
  await calendar.getByRole("button", { name: "Done" }).click();
  await form.getByText("Add a preferred pickup time", { exact: true }).click();
  await form.getByLabel("Preferred pickup time").fill("14:30");

  await form.getByRole("button", { name: /Passengers.*1 passenger/ }).click();
  const party = page.getByRole("dialog", { name: "Passengers" });
  for (let index = 0; index < 3; index++) await party.getByRole("button", { name: "Add one passenger" }).click();
  await party.getByRole("button", { name: "Add one luggage item" }).click();
  await party.getByRole("button", { name: "Done" }).click();
  await form.getByRole("button", { name: "Search rides" }).click();
  await expect(page).toHaveURL(new RegExp(`origin=kathmandu&destination=ktm-airport&fromDate=${date}&fromTime=14%3A30&passengers=4&bags=1`));
  await expect(page.getByRole("link", { name: "Kathmandu airport sedan" })).toHaveCount(0);
  await page.getByRole("link", { name: "Kathmandu airport van" }).click();

  await expect(page).toHaveURL(new RegExp(`${van}.*option=van`));
  const section = page.getByRole("region", { name: "Vehicle options" });
  await expect(section.getByRole("radio", { name: /Private van/ })).toBeChecked();
  const review = section.getByRole("button", { name: "Review example journey" });
  await review.focus();
  await review.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Review your example journey" });
  await expect(dialog).toContainText("14:30 Nepal time");
  await expect(dialog).toContainText("NPR 3,200");
  await expect(dialog).toContainText("1 vehicle");
  await expect(dialog).toContainText(/Availability and pickup arrangements require operator confirmation/);
  await page.keyboard.press("Escape");
  await expect(review).toBeFocused();

  await section.getByLabel("One-way route").selectOption("ktm-airport:kathmandu");
  await page.reload();
  await expect(section.getByLabel("One-way route")).toHaveValue("ktm-airport:kathmandu");
  await expect(section.getByRole("button", { name: /4 passengers/ })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`${search}\\?`));
  await page.goForward();
  await expect(section.getByLabel("One-way route")).toHaveValue("ktm-airport:kathmandu");
});

test("sorts fares, filters, handles empty results and recovers from invalid links", async ({ page }) => {
  await page.goto(search);
  const cards = page.locator('[data-slot="transport-card"]');
  await expect(cards).toHaveCount(4);
  await page.getByRole("button", { name: /Sort/ }).click();
  await page.getByRole("menuitemradio", { name: "Highest example fare" }).click();
  await expect(cards.first()).toContainText("Kathmandu–Pokhara private van");
  await page.getByRole("checkbox", { name: "Airport transfer", exact: true }).check();
  await page.getByRole("checkbox", { name: "Sedan", exact: true }).check();
  await expect(cards).toHaveCount(1);
  await page.getByRole("button", { name: "Remove Sedan filter" }).click();
  await expect(cards).toHaveCount(2);
  await page.getByRole("button", { name: "Clear all filters", exact: true }).click();
  await expect(page).toHaveURL(`${search}?sort=price-desc`);

  await page.goto(`${search}?origin=ktm-airport&destination=pokhara`);
  await expect(page.getByText(/No example service covers this pickup and drop-off direction/)).toBeVisible();
  await page.getByRole("button", { name: "Edit search" }).click();
  const editor = page.getByRole("dialog", { name: "Edit transport search" });
  await expect(editor.getByRole("button", { name: "Reverse route" })).toBeDisabled();
  await chooseLocation(page, editor, "Drop-off location", "Kathmandu");
  await editor.getByRole("button", { name: "Search rides" }).click();
  await expect(cards).toHaveCount(2);
  await page.goto(`${search}?origin=ktm-airport&destination=kathmandu&passengers=8`);
  await expect(page.getByRole("heading", { name: "No matching rides" })).toBeVisible();
  await page.getByRole("link", { name: "Clear search" }).click();
  await expect(cards).toHaveCount(4);
  await page.goto(`${search}?fromDate=2020-02-30`);
  await expect(page.getByText("Choose a valid departure date.")).toBeVisible();
});

test("resolves canonical services from destination and global search and validates direct links", async ({ page, request }) => {
  await page.goto("/destinations/bhaktapur");
  await page.getByRole("link", { name: "Kathmandu–Bhaktapur sedan", exact: true }).click();
  await expect(page).toHaveURL(/demo-transport-003\/kathmandu-bhaktapur-sedan\?origin=bhaktapur&destination=kathmandu/);

  const searchbox = page.getByRole("combobox", { name: "Search Ghumioo" });
  await searchbox.fill("airport van");
  await page.getByRole("option", { name: "Kathmandu airport van Transport service" }).click();
  await expect(page).toHaveURL(van);
  await searchbox.fill("airport sedan");
  await searchbox.press("Enter");
  await page.getByRole("link", { name: /Kathmandu airport sedan Transport service/ }).click();
  await expect(page).toHaveURL(sedan);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", sedan);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  for (const href of [sedan, van, "/listings/demo-transport-003/kathmandu-bhaktapur-sedan", "/listings/demo-transport-004/kathmandu-pokhara-private-van"]) {
    expect((await request.get(href, { maxRedirects: 0 })).status()).toBe(200);
  }
  expect((await request.get("/listings/demo-transport-missing/unknown")).status()).toBe(404);
  const stale = await request.get(`/listings/demo-transport-001/old-name?origin=kathmandu&destination=ktm-airport&fromDate=${date}&option=sedan&untrusted=1`, { maxRedirects: 0 });
  expect(stale.status()).toBe(308);
  expect(stale.headers().location).toBe(`${sedan}?origin=kathmandu&destination=ktm-airport&fromDate=${date}&option=sedan`);
  await expect(page.getByRole("link", { name: "Kathmandu airport van", exact: true })).toHaveAttribute("href", /demo-transport-002/);
});

test("validates option ownership and rejects a party beyond the vehicle's capacity", async ({ page }) => {
  await page.goto(`${sedan}?fromDate=${date}&option=van&passengers=4`);
  await expect(page.getByText(/requested vehicle option is unavailable/)).toBeVisible();
  const planner = page.getByRole("region", { name: "Vehicle options" });
  await expect(planner.getByRole("radio", { name: /Private sedan/ })).toBeChecked();
  await planner.getByRole("button", { name: "Plan your journey" }).click();
  await expect(planner.getByRole("alert")).toHaveText("This vehicle can take up to 3 passengers.");
  await expect(page.getByRole("dialog", { name: "Review your example journey" })).toHaveCount(0);
  await planner.getByRole("button", { name: /4 passengers/ }).click();
  const party = page.getByRole("dialog", { name: "Passengers" });
  await party.getByRole("button", { name: "Remove one passenger" }).click();
  await party.getByRole("button", { name: "Done" }).click();
  await planner.getByRole("button", { name: "Review example journey" }).click();
  const dialog = page.getByRole("dialog", { name: "Review your example journey" });
  await expect(dialog).toContainText("NPR 1,800");
  await expect(dialog).toContainText("Any time");
});

test.describe("transport on a 390 px touch screen", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("edits a route in the sheet, filters vehicles and opens the sticky review", async ({ page }) => {
    await page.goto(`${search}?origin=kathmandu&destination=ktm-airport&fromDate=${date}`);
    await page.getByRole("button", { name: "Edit search" }).tap();
    const editor = page.getByRole("dialog", { name: "Edit transport search" });
    await editor.getByRole("button", { name: /Drop-off location/ }).tap();
    const picker = page.getByRole("dialog", { name: "Drop-off location" });
    await picker.getByRole("button", { name: /Clear drop-off location/i }).tap();
    await editor.getByRole("button", { name: /Drop-off location/ }).tap();
    await picker.getByRole("button", { name: /Tribhuvan Airport/ }).tap();
    await editor.getByRole("button", { name: "Reverse route" }).tap();
    await editor.getByRole("button", { name: "Search rides" }).tap();
    await expect(page).toHaveURL(/origin=ktm-airport&destination=kathmandu/);
    await page.getByRole("button", { name: "Filters", exact: true }).tap();
    const filters = page.getByRole("dialog", { name: "Filters" });
    await filters.getByRole("checkbox", { name: "Van", exact: true }).tap();
    await filters.getByRole("button", { name: "Apply filters" }).tap();
    await expect(page.getByRole("button", { name: "Filters (1)", exact: true })).toBeFocused();
    await expect(page.getByRole("link", { name: "Kathmandu airport sedan" })).toHaveCount(0);
    await page.getByRole("link", { name: "Kathmandu airport van" }).tap();
    const action = page.getByRole("complementary", { name: "Mobile journey estimate" }).getByRole("button");
    await action.tap();
    await expect(page.getByRole("dialog", { name: "Review your example journey" })).toContainText("Tribhuvan Airport");
    await page.getByRole("button", { name: "Back to vehicle options" }).tap();
    await expect(action).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  });
});
