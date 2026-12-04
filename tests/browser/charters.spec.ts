import { expect, test, type Locator, type Page } from "@playwright/test";

const landing = "/categories/bus-rentals";
const search = `${landing}/search`;
const coach = "/listings/demo-charter-001/kathmandu-pokhara-coach";
const futureDate = "2099-12-04";
const pokharaSearch = "origin=kathmandu&destination=pokhara";
const reverseSearch = "origin=pokhara&destination=kathmandu";

async function chooseStop(page: Page, form: Locator, label: string, location: string) {
  await form.getByRole("button", { name: new RegExp(label) }).click();
  const picker = page.getByRole("dialog", { name: label, exact: true });
  await picker.getByRole("searchbox").fill(location);
  await picker.getByRole("button", { name: new RegExp(`^${location}`) }).click();
}

async function selectParty(page: Page, scope: Locator, passengers: string, bags: string) {
  await scope.getByRole("button", { name: /^Group & luggage/ }).click();
  const party = page.getByRole("dialog", { name: "Group & luggage" });
  await party.getByRole("combobox", { name: "Passengers" }).selectOption(passengers);
  await party.getByRole("combobox", { name: "Luggage items" }).selectOption(bags);
  await party.getByRole("button", { name: "Done" }).click();
}

test("searches a reversible charter from landing and reviews the same fare for groups of 20 and 30", async ({ page }) => {
  await page.goto(landing);
  const form = page.getByRole("search", { name: "Search Bus Rentals" });
  await form.getByRole("button", { name: "Search charters" }).click();
  await expect(form.getByRole("alert")).toBeFocused();
  const pickup = form.getByRole("button", { name: /^Pickup location/ });
  await pickup.press("Enter");
  const picker = page.getByRole("dialog", { name: "Pickup location" });
  await picker.getByRole("searchbox").fill("Atlantis");
  await expect(picker.getByRole("status")).toContainText("No matching locations");
  await page.keyboard.press("Escape");
  await expect(pickup).toBeFocused();
  await chooseStop(page, form, "Pickup location", "Kathmandu");
  await chooseStop(page, form, "Drop-off location", "Pokhara");
  await form.getByRole("button", { name: "Reverse route" }).click();

  await form.getByRole("button", { name: /^Departure date/ }).click();
  const calendar = page.getByRole("dialog", { name: "Departure date" });
  await calendar.getByRole("button", { name: /next month/i }).click();
  const day = calendar.locator("td[data-day]:not([data-outside=true])").nth(2);
  const date = await day.getAttribute("data-day");
  await day.getByRole("button").click();
  await calendar.getByRole("button", { name: "Done" }).click();
  await form.getByText("Add a preferred pickup time").click();
  await form.getByLabel("Preferred pickup time").fill("09:30");
  await selectParty(page, form, "20", "15");
  await form.getByRole("button", { name: "Search charters" }).click();

  await expect(page).toHaveURL(`${search}?${reverseSearch}&fromDate=${date}&fromTime=09%3A30&passengers=20&bags=15`);
  await page.reload();
  await expect(page.locator('[data-slot="charter-card"]')).toHaveCount(1);
  await page.getByRole("link", { name: "Kathmandu–Pokhara coach", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${coach}\\?${reverseSearch}`));
  await expect(page.getByLabel("One-way route")).toHaveValue("pokhara:kathmandu");

  const planner = page.getByRole("region", { name: "Plan your charter" });
  const review = planner.getByRole("button", { name: "Review example charter" });
  const dialog = page.getByRole("dialog", { name: "Review your example charter" });
  await review.press("Enter");
  await expect(dialog).toContainText("NPR 49,000");
  await expect(dialog).toContainText("20 passengers");
  await expect(dialog).toContainText("15 bags");
  await expect(dialog).toContainText("09:30 Nepal time");
  await expect(dialog).toContainText("1 vehicle");
  await expect(dialog).toContainText(/require supplier confirmation/);
  await page.keyboard.press("Escape");
  await expect(review).toBeFocused();
  await selectParty(page, planner, "30", "15");
  await page.reload();
  await review.click();
  await expect(dialog).toContainText("NPR 49,000");
  await expect(dialog).toContainText("30 passengers");
  await dialog.getByRole("button", { name: "Done" }).click();
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`${search}.*passengers=20`));
  await page.goForward();
  await expect(page).toHaveURL(new RegExp(`${coach}.*passengers=30`));
});

test("applies class and capacity filters, sorts fares and resolves eligible legacy previews", async ({ page }) => {
  await page.goto(search);
  const cards = page.locator('[data-slot="charter-card"]');
  await expect(cards).toHaveCount(4);
  await page.getByRole("button", { name: /Sort/ }).click();
  await page.getByRole("menuitemradio", { name: "Highest example fare" }).click();
  await expect(cards.first()).toContainText("Kathmandu–Chitwan coach");
  const filters = page.getByRole("complementary", { name: "Filters" });
  await filters.getByRole("checkbox", { name: "30 seats or more" }).check();
  await expect(cards).toHaveCount(2);
  await filters.getByRole("checkbox", { name: "Minibus" }).check();
  await expect(page.getByRole("heading", { name: "No matching vehicle examples" })).toBeVisible();
  await page.getByRole("button", { name: "Remove Minibus filter" }).click();
  await expect(cards).toHaveCount(2);
  await page.getByRole("button", { name: "Clear all filters" }).click();
  await expect(cards).toHaveCount(4);

  await page.goto(`${search}?${reverseSearch}&example=pokhara-coach#vehicle-example`);
  const preview = page.getByRole("region", { name: "Kathmandu–Pokhara coach" });
  await expect(preview.getByRole("link", { name: "View charter details" })).toHaveAttribute("href", `${coach}?${reverseSearch}`);
  expect(await page.locator("#results").evaluate((element) =>
    Boolean(element.compareDocumentPosition(document.querySelector("#vehicle-example")!) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
  await page.goto(`${search}?${reverseSearch}&passengers=36&example=pokhara-coach#vehicle-example`);
  await expect(page.locator("#vehicle-example")).toHaveCount(0);
});

test("preserves valid preferences on stale redirects and links discovery to canonical charters", async ({ page, request }) => {
  const response = await request.get(`/listings/demo-charter-001/stale?${reverseSearch}&fromDate=${futureDate}&passengers=30&private=ignored`, { maxRedirects: 0 });
  expect(response.status()).toBe(308);
  expect(response.headers().location).toBe(`${coach}?${reverseSearch}&fromDate=${futureDate}&passengers=30`);
  expect((await request.get("/listings/demo-charter-900/unknown")).status()).toBe(404);
  await page.goto(`/destinations/pokhara?q=coach`);
  await page.getByRole("link", { name: "Kathmandu–Pokhara coach", exact: true }).click();
  await expect(page).toHaveURL(`${coach}?${reverseSearch}`);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", coach);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);

  await page.goto(landing);
  const global = page.getByRole("combobox", { name: "Search Ghumioo" });
  await global.fill("Kathmandu Pokhara coach");
  await expect(page.getByRole("option", { name: /Kathmandu–Pokhara coach/ })).toBeVisible();
  await global.press("Enter");
  await expect(page).toHaveURL(/\/search\?q=Kathmandu\+Pokhara\+coach/);
  await page.getByRole("link", { name: /Kathmandu–Pokhara coach/ }).click();
  await expect(page).toHaveURL(coach);
});

test("carries unsupported routes and oversized groups to the existing Travel Bidding status", async ({ page }) => {
  await page.goto(`${search}?origin=pokhara&destination=chitwan&passengers=36&bags=20`);
  await expect(page.getByText(/no charter example in this direction/)).toBeVisible();
  await page.getByRole("link", { name: "Explore custom trip quotes", exact: true }).click();
  await expect(page).toHaveURL(/\/custom-trips\?.*source=bus-rentals/);
  const context = page.getByRole("region", { name: "Your charter planning details" });
  await expect(context).toContainText("Request submission is not available yet.");
  await expect(context).toContainText("Chitwan");
  await expect(context).toContainText("36 passengers");
  await expect(context).toContainText("20 bags");
  await page.goto(`${coach}?${pokharaSearch}&fromDate=${futureDate}&passengers=36`);
  await expect(page.getByText("This vehicle seats up to 35 passengers.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Review example charter" })).toHaveCount(0);
  await page.getByRole("link", { name: "Explore custom trip quotes", exact: true }).click();
  await expect(context).toContainText("Kathmandu–Pokhara coach");
  await expect(context).toContainText("36 passengers");
  await expect(page.getByRole("main").getByRole("button", { name: /submit|book|pay/i })).toHaveCount(0);
  await page.goto(`${coach}?${pokharaSearch}&fromDate=${futureDate}&bags=26`);
  await expect(page.getByText("This vehicle carries up to 25 bags.")).toBeVisible();
  await page.goto(`${search}?origin=kathmandu&destination=kathmandu`);
  await expect(page.getByText("Choose different pickup and drop-off locations.")).toBeVisible();
  await page.goto(`${search}?bags=-1`);
  await expect(page.getByText("Enter a luggage count between 0 and 50 bags.")).toBeVisible();
});

test.describe("charter filters and search editing on touch", () => {
  test.use({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });

  test("restores focus after filtering and edits a route in the responsive search sheet", async ({ page }) => {
    await page.goto(`${search}?${pokharaSearch}`);
    await page.getByRole("button", { name: "Filters", exact: true }).tap();
    const filters = page.getByRole("dialog", { name: "Filters" });
    await filters.getByRole("checkbox", { name: "20 bags or more" }).tap();
    await filters.getByRole("button", { name: "Apply filters" }).tap();
    await expect(page.getByRole("button", { name: "Filters (1)" })).toBeFocused();
    await page.getByRole("button", { name: "Edit search" }).tap();
    const editor = page.getByRole("dialog", { name: "Edit charter search" });
    await editor.getByRole("button", { name: "Reverse route" }).tap();
    await selectParty(page, editor, "20", "15");
    const summary = editor.getByText("20 guests, 15 bags", { exact: true });
    expect(await summary.evaluate((value) => {
      const button = value.closest("button")!.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(value);
      return Array.from(range.getClientRects()).every((line) =>
        line.left >= button.left && line.right <= button.right
        && line.top >= button.top && line.bottom <= button.bottom);
    })).toBe(true);
    await editor.getByRole("button", { name: "Search charters" }).tap();
    await expect(page).toHaveURL(`${search}?${reverseSearch}&passengers=20&bags=15&filter=bags-20`);
    await expect(page.getByRole("link", { name: "Kathmandu–Pokhara coach", exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  });
});
