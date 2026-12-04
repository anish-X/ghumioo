import { expect, test } from "@playwright/test";

const landing = "/categories/attraction-tickets";
const results = `${landing}/search`;
const firstTicket = "Bhaktapur heritage square pass";
const cheapestTicket = "Pokhara lakeside garden pass";

test("edits attraction criteria from the normal entry and preserves them through canonical navigation", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("navigation", { name: "Homepage categories" }).getByRole("link", { name: "Attraction Tickets" }).click();
  await expect(page).toHaveURL(landing);
  await page.getByRole("link", { name: "Browse all" }).click();
  await expect(page).toHaveURL(results);

  const edit = page.getByRole("button", { name: /Edit search$/ });
  await edit.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Edit search" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Destination Anywhere" }).press("Enter");
  const destinations = page.getByRole("dialog", { name: "Choose destination" });
  await destinations.getByRole("searchbox").fill("Kathmandu");
  await destinations.getByRole("button", { name: "Kathmandu", exact: true }).press("Enter");
  await dialog.getByLabel("Ticket quantity").selectOption("3");
  await dialog.getByRole("searchbox", { name: "Attraction or venue" }).fill(" MUSEUM ");
  await dialog.getByRole("button", { name: "Search", exact: true }).press("Enter");

  const inventory = page.getByRole("region", { name: "Search results" });
  const query = `${results}?q=MUSEUM&destination=kathmandu&quantity=3`;
  await expect(page).toHaveURL(query);
  await expect(edit).toBeFocused();
  await expect(inventory.getByRole("status")).toHaveText("1 example");
  await page.reload();
  await expect(inventory.getByRole("link", { name: "Kathmandu museum entry" })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(results);
  await expect(inventory.getByRole("status")).toHaveText("4 examples");
  await page.goForward();
  await expect(page).toHaveURL(query);
  await inventory.getByRole("link", { name: "Kathmandu museum entry" }).press("Enter");
  const detail = "/listings/demo-attraction-002/kathmandu-museum-entry?quantity=3";
  await expect(page).toHaveURL(detail);
  await expect(page.getByRole("heading", { name: "Kathmandu museum entry", level: 1 })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Ticket summary" }).getByText("NPR 1,950", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Selected ticket quantity")).toHaveText("3");
  await page.goBack();
  await expect(page).toHaveURL(query);
  await expect(inventory.getByRole("status")).toHaveText("1 example");
  await page.goForward();
  await expect(page).toHaveURL(detail);
});

test("combines attraction filters, clears their chips, and recovers from invalid criteria", async ({ page }) => {
  await page.goto(`${results}?destination=outside-fixtures&date=2000-01-01&sort=unknown&filter=unknown&quantity=999`);
  await expect(page.getByText("Choose today or a future date.")).toBeVisible();
  await expect(page.getByRole("group", { name: "Applied filters" })).toHaveCount(0);
  await page.getByRole("link", { name: "Clear search" }).click();
  await expect(page).toHaveURL(results);

  const inventory = page.getByRole("region", { name: "Search results" });
  const rail = inventory.getByRole("complementary", { name: "Filters" });
  await rail.getByRole("radio", { name: "Bhaktapur" }).check();
  await expect(page).toHaveURL(`${results}?destination=bhaktapur`);
  await expect(inventory.getByRole("article")).toHaveCount(1);
  await rail.getByRole("checkbox", { name: "Timed entry" }).check();
  await expect(inventory.getByRole("heading", { name: "No matching ticket examples" })).toBeVisible();
  await rail.getByRole("button", { name: "Remove Timed entry filter" }).press("Enter");
  await expect(inventory.getByText("1 example", { exact: true })).toBeFocused();
  await expect(inventory.getByRole("link", { name: firstTicket })).toBeVisible();

  const sort = inventory.getByRole("combobox", { name: "Sort by" });
  await sort.press("Enter");
  await page.getByRole("option", { name: "Lowest ticket price" }).press("Enter");
  await rail.getByRole("button", { name: "Clear all filters" }).click();
  await expect(page).toHaveURL(`${results}?sort=price-asc`);
  await expect(inventory.getByRole("group", { name: "Applied filters" })).toHaveCount(0);
  await expect(inventory.getByRole("article").first()).toContainText(cheapestTicket);
});

for (const [width, height] of [[390, 844], [360, 800]] as const) {
  test.describe(`Attraction results at ${width}px with touch`, () => {
    test.use({ viewport: { width, height }, isMobile: true, hasTouch: true });

    test("uses a single feed and operable filter sheets, sorting and canonical cards", async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
      await page.goto(results);

      const inventory = page.getByRole("region", { name: "Search results" });
      const controls = inventory.getByRole("group", { name: "Listing controls" });
      const cards = inventory.getByRole("article");
      const first = (await cards.nth(0).boundingBox())!;
      const second = (await cards.nth(1).boundingBox())!;
      expect(first.width).toBe(width - 40);
      expect(first.x).toBe(second.x);
      expect(first.y).toBeLessThan(350);
      expect(second.y).toBeGreaterThan(first.y + first.height);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);

      const destination = controls.getByRole("button", { name: "Destination" });
      await destination.tap();
      await page.getByRole("dialog", { name: "Destinations" }).getByRole("button", { name: "Kathmandu" }).tap();
      await expect(destination).toBeFocused();
      await expect(page).toHaveURL(`${results}?destination=kathmandu`);

      await controls.getByRole("button", { name: "Categories" }).tap();
      const categories = page.getByRole("dialog", { name: "Categories" });
      await categories.getByRole("checkbox", { name: "Museums" }).tap();
      await categories.getByRole("button", { name: "Apply filters" }).tap();
      await expect(page).toHaveURL(`${results}?destination=kathmandu&filter=museum`);

      const filter = controls.getByRole("button", { name: "Filters", exact: true });
      await filter.tap();
      const sheet = page.getByRole("dialog", { name: "Filters" });
      await expect(sheet).toBeVisible();
      await expect(sheet.getByRole("checkbox", { name: "Museums" })).toBeChecked();
      for (let tab = 0; tab < 10; tab++) {
        await page.keyboard.press("Tab");
        expect(await sheet.evaluate((el) => el.contains(document.activeElement))).toBe(true);
      }
      await sheet.getByRole("checkbox", { name: "Timed entry" }).tap();
      await page.keyboard.press("Escape");
      await expect(filter).toBeFocused();
      await expect(page).toHaveURL(`${results}?destination=kathmandu&filter=museum`);

      await filter.tap();
      await expect(sheet.getByRole("checkbox", { name: "Timed entry" })).not.toBeChecked();
      await sheet.getByRole("checkbox", { name: "Timed entry" }).tap();
      await sheet.getByRole("button", { name: "Apply filters" }).tap();
      await expect(filter).toBeFocused();
      await expect(page).toHaveURL(`${results}?destination=kathmandu&filter=museum&filter=timed-entry`);
      await inventory.getByRole("button", { name: "Clear all filters" }).tap();
      await expect(page).toHaveURL(results);

      await controls.getByRole("combobox", { name: "Sort by" }).tap();
      await page.getByRole("option", { name: "Lowest ticket price" }).tap();
      await expect(page).toHaveURL(`${results}?sort=price-asc`);
      await expect(cards.first()).toContainText(cheapestTicket);
      await cards.first().getByRole("link", { name: cheapestTicket }).tap();
      await expect(page).toHaveURL("/listings/demo-attraction-003/pokhara-lakeside-garden-pass");
      await expect(page.getByRole("heading", { level: 1, name: cheapestTicket })).toBeVisible();
      expect(errors).toEqual([]);
    });
  });
}
