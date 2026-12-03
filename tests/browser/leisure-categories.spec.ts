import { expect, test } from "@playwright/test";

const categories = [
  { id: "swimming-pools", title: "Swimming Pools", browse: "Browse pool experiences", unit: "per ticket" },
  { id: "spa-wellness", title: "Spa & Wellness", browse: "Browse treatments", unit: "per guest" },
] as const;

for (const { id, title, browse, unit } of categories) {
  test(`opens ${title} through the marketplace menu`, async ({ page }) => {
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Marketplace categories", exact: true });
    await nav.getByRole("button", { name: "Things to do", exact: true }).click();
    await page.getByRole("dialog", { name: "Things to do", exact: true }).getByRole("link", { name: title, exact: true }).click();

    await expect(page).toHaveURL(`/categories/${id}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await expect(page).toHaveTitle(`${title} · Ghumioo`);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `/categories/${id}`);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /Nepal/);
    await expect(page.getByRole("region", { name: browse })).toBeVisible();
    await expect(page.getByRole("main").getByText(unit, { exact: true })).toHaveCount(4);
  });
}

test("prices adult and child pool admission after selecting date, time and party size", async ({ page }) => {
  await page.goto("/categories/swimming-pools");
  const form = page.getByRole("search", { name: "Search Swimming Pools" });
  await form.getByRole("button", { name: "Destination Anywhere" }).press("Enter");
  await page.getByRole("dialog", { name: "Choose destination" }).getByRole("button", { name: "Pokhara", exact: true }).click();
  await expect(form.getByRole("button", { name: "Destination Pokhara" })).toBeFocused();
  await form.getByRole("button", { name: /Visit details/ }).click();
  await form.getByRole("button", { name: "Visit date Select date" }).click();
  await page.getByRole("dialog", { name: "Visit date" }).locator("td[data-day]:not([data-outside=true]) button:enabled").first().click();
  await page.keyboard.press("Escape");
  await form.getByLabel("Preferred time (Nepal time)").selectOption("afternoon");
  await form.getByRole("button", { name: "Guests 1 guest" }).click();
  await page.getByRole("button", { name: "Add one to children" }).click();
  await page.keyboard.press("Escape");
  await form.getByRole("button", { name: "Search", exact: true }).click();

  await expect(page).toHaveURL(/destination=pokhara&date=\d{4}-\d{2}-\d{2}&period=afternoon&children=1/);
  await expect(page.getByRole("status").filter({ hasText: "1 example" })).toBeVisible();
  await page.getByRole("link", { name: "Pokhara hotel pool day pass" }).click();
  const preview = page.getByRole("region", { name: "Pokhara hotel pool day pass" });
  await expect(preview.getByText("Adult admission", { exact: true })).toBeVisible();
  await expect(preview.getByText("Child admission", { exact: true })).toBeVisible();
  await expect(preview.getByText("NPR 1,900", { exact: true })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, follow");
});

test("validates preferences and filters out admission that excludes children", async ({ page }) => {
  await page.goto("/categories/swimming-pools/search?date=2099-02-31&adults=9");
  await expect(page.getByText("Choose today or a future date.")).toBeVisible();
  await page.goto("/categories/swimming-pools/search?adults=8&children=1");
  await expect(page.getByText("Choose between 1 and 8 guests.")).toBeVisible();
  await page.goto("/categories/swimming-pools/search?destination=pokhara&children=1&filter=timed-entry");
  await expect(page.getByRole("heading", { name: "No matching pool examples" })).toBeVisible();
  await page.getByRole("link", { name: "Clear search" }).click();
  await expect(page.getByRole("status").filter({ hasText: "4 examples" })).toBeVisible();
  await page.getByRole("combobox", { name: "Sort by" }).click();
  await page.getByRole("option", { name: "Lowest estimated total" }).click();
  await expect(page.getByRole("region", { name: "Search results" }).getByRole("article").first())
    .toContainText("Pokhara indoor lap swim");
});

test.describe("wellness discovery on touch", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("keeps time and party size when filtering by duration and opening a treatment", async ({ page }) => {
    await page.goto("/categories/spa-wellness");
    const form = page.getByRole("search", { name: "Search Spa & Wellness" });
    const destination = form.getByRole("button", { name: "Destination Anywhere" }).getByText("Anywhere", { exact: true });
    expect(await destination.evaluate((label) => label.scrollWidth)).toBeLessThanOrEqual(
      await destination.evaluate((label) => label.clientWidth),
    );
    await form.getByRole("button", { name: /Session details/ }).tap();
    await form.getByLabel("Preferred time (Nepal time)").selectOption("afternoon");
    await form.getByLabel("Guests", { exact: true }).selectOption("2");
    await form.getByRole("button", { name: "Search", exact: true }).tap();
    await page.getByRole("button", { name: "Filters", exact: true }).tap();
    const sheet = page.getByRole("dialog", { name: "Filters" });
    await sheet.getByRole("checkbox", { name: "60 minutes or more" }).tap();
    await sheet.getByRole("button", { name: "Apply filters" }).tap();
    await expect(page.getByRole("button", { name: "Filters (1)", exact: true })).toBeFocused();
    await expect(page).toHaveURL("/categories/spa-wellness/search?period=afternoon&adults=2&filter=hour-plus");
    await page.reload();
    await expect(page.getByRole("status").filter({ hasText: "2 examples" })).toBeVisible();
    await page.getByRole("link", { name: "Kathmandu relaxation massage" }).tap();
    const preview = page.getByRole("region", { name: "Kathmandu relaxation massage" });
    await expect(preview.getByText(/short consultation/)).toBeVisible();
    await expect(preview.getByText("NPR 6,400", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  });
});
