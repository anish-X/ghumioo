import { expect, test } from "@playwright/test";

const tours = "/categories/tours-experiences/search";
const wildlife = "/categories/wildlife/search";
const rentals = "/categories/self-drive-cars/search";

test("restores a normalized search and cancels unsaved editor changes", async ({ page }) => {
  await page.goto(`${tours}?q=%20Bhaktapur%20%20walk%20&adults=2&date=2099-12-05`);
  const edit = page.getByRole("button", { name: "Edit search" });
  const summary = page.locator('[data-slot="results-search"]');
  await expect(summary).toContainText("Bhaktapur walk");
  await expect(summary).toContainText("2 guests");
  await edit.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Edit experience search" });
  const keyword = dialog.getByRole("searchbox");
  await expect(keyword).toHaveValue("Bhaktapur walk");
  await expect(dialog.getByRole("button", { name: "Date & guests" })).toHaveAttribute("aria-expanded", "false");
  await keyword.fill("Pokhara");
  await page.keyboard.press("Escape");
  await expect(edit).toBeFocused();
  await edit.click();
  await expect(keyword).toHaveValue("Bhaktapur walk");
});

test("keeps the nightly amount and stay total separate for selected rooms and nights", async ({ page }) => {
  await page.goto("/categories/hotels-stays/search?destination=lakeside&fromDate=2099-12-05&toDate=2099-12-08&rooms=2&adults=4");
  const card = page.locator('[data-slot="stay-card"]').filter({ hasText: "Pokhara family stay" });
  await expect(card).toContainText("NPR 7,200 per room per night");
  await expect(card).toContainText("NPR 43,200 total for 2 rooms and 3 nights");
  await expect(card.getByText("View rooms", { exact: true })).toBeVisible();
  await card.getByRole("link", { name: "Pokhara family stay" }).click();
  await expect(page).toHaveURL(/pokhara-family-stay\?.*rooms=2/);
});

test("uses the same rental class facet from shortcuts and the comparison rail", async ({ page }) => {
  const query = "?origin=kathmandu&age=28&licence=nepal&sort=price-desc";
  await page.goto(rentals + query);
  const edit = page.getByRole("button", { name: "Edit search" });
  await edit.click();
  const editor = page.getByRole("dialog", { name: "Edit rental search" });
  const age = editor.getByLabel("Driver age");
  await expect(age).toBeHidden();
  await editor.getByText("Driver preferences", { exact: false }).click();
  await expect(age).toHaveValue("28");
  await expect(editor.getByLabel("Licence country")).toHaveValue("nepal");
  await page.keyboard.press("Escape");
  await expect(edit).toBeFocused();
  const shortcuts = page.getByRole("group", { name: "Vehicle class", exact: true });
  const suv = shortcuts.getByRole("button", { name: "SUV" });
  await suv.click();
  await expect(suv).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("checkbox", { name: "SUV", exact: true })).toBeChecked();
  await expect(page.locator('[data-slot="rental-card"]')).toHaveCount(1);
  await page.getByRole("button", { name: "Clear all filters" }).click();
  await expect(page).toHaveURL(rentals + query);
  await expect(page.getByRole("button", { name: "Clear all filters" })).toHaveCount(0);
  await expect(page.locator('[data-slot="rental-card"]')).toHaveCount(2);
});

test.describe("short phone viewports", () => {
  test.use({ viewport: { width: 360, height: 450 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });

  test("keeps filter actions visible and applies only the committed draft", async ({ page }) => {
    await page.goto(`${wildlife}?destination=bardiya&filter=morning`);
    const trigger = page.getByRole("button", { name: "Filters (1)" });
    await trigger.tap();
    const sheet = page.getByRole("dialog", { name: "Filters" });
    const clear = sheet.getByRole("button", { name: "Clear filters" });
    const apply = sheet.getByRole("button", { name: "Apply filters" });
    await expect(clear).toBeInViewport();
    await expect(apply).toBeInViewport();
    await clear.tap();
    await expect(page).toHaveURL(/&filter=morning$/);
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await trigger.tap();
    await expect(sheet.getByRole("checkbox", { name: "Morning", exact: true })).toBeChecked();
    await clear.tap();
    await apply.tap();
    await expect(page).toHaveURL(`${wildlife}?destination=bardiya`);
    await expect(page.getByRole("button", { name: "Filters", exact: true })).toBeFocused();
    await expect(page.locator("#results article")).toHaveCount(2);
    const sort = page.getByRole("button", { name: /^Sort by/ });
    await sort.press("Enter");
    const menu = page.getByRole("menu", { name: "Sort by" });
    await expect(menu.getByRole("menuitemradio", { name: "Catalogue order" })).toHaveAttribute("aria-checked", "true");
    await page.keyboard.press("Escape");
    await expect(sort).toBeFocused();
    await sort.tap();
    await menu.getByRole("menuitemradio", { name: "Shortest duration" }).tap();
    await expect(page).toHaveURL(`${wildlife}?destination=bardiya&sort=duration-asc`);
  });

  test("keeps compact vehicle media and canonical navigation when the image fails", async ({ page }) => {
    await page.route(/\/_next\/image\?.*taxi\./, (route) => route.fulfill({ status: 404 }));
    await page.goto("/categories/transport/search?origin=ktm-airport&destination=kathmandu&filter=sedan");
    const card = page.locator('[data-slot="transport-card"]');
    await expect(card).toHaveCount(1);
    await expect(card.getByText("Image unavailable")).toBeVisible();
    await expect(card).toContainText("per vehicle per one-way trip");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
    await card.getByRole("link", { name: "Kathmandu airport sedan" }).tap();
    await expect(page).toHaveURL(/\/listings\/demo-transport-001\//);
  });
});
