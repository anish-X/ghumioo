import { expect, test, type Locator } from "@playwright/test";

const landing = "/categories/attraction-tickets";

async function expectSize(locator: Locator, width: number, height: number) {
  await expect(locator).toBeVisible();
  const box = await locator.boundingBox();
  expect(box?.width).toBeCloseTo(width, 0);
  expect(box?.height).toBeCloseTo(height, 0);
}

test("uses the measured desktop roles only on the Attractions landing", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(landing);
  const utility = page.locator('[data-slot="marketplace-utility"]');
  const searchGroup = page.locator('[data-slot="attractions-search-group"]');
  const hero = page.locator('[data-slot="attractions-hero"]');
  const subtypes = page.getByRole("region", { name: "Browse by attraction" });
  const firstCard = page.getByRole("region", { name: "Attraction ideas" })
    .locator('[data-slot="listing-card"]').first();
  await expectSize(utility, 1160, 60);
  await expectSize(hero, 1440, 340);
  await expectSize(searchGroup, 800, 56);
  await expectSize(searchGroup.getByRole("button", { name: "Search", exact: true }), 140, 44);
  await expectSize(subtypes.getByRole("link").first(), 148, 119);
  await expectSize(subtypes.locator("svg").first(), 40, 40);
  const frame = firstCard.locator('[data-slot="listing-media"]');
  await expectSize(frame, 214, 133.75);
  await expect(firstCard).toHaveCSS("border-radius", "12px");
  await expect(firstCard.getByRole("heading")).toHaveCSS("font-size", "14px");

  await searchGroup.getByRole("searchbox", { name: "Attraction or venue" }).fill("museum");
  await searchGroup.getByRole("searchbox").press("Enter");
  await expect(page).toHaveURL(/\/categories\/attraction-tickets\/search\?q=museum$/);
  await expect(utility).toHaveCSS("min-height", "56px");
  await page.goto("/categories/club-tickets");
  await expect(searchGroup).toHaveCount(0);
  await expectSize(utility, 1200, 64);
});

test.describe("Attractions on touch", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("keeps search first and opens canonical destinations and tickets", async ({ page }) => {
    await page.goto(landing);
    const searchGroup = page.locator('[data-slot="attractions-search-group"]');
    const searchBox = await searchGroup.boundingBox();
    const heading = await page.getByRole("heading", { level: 1 }).boundingBox();
    expect(searchBox!.y).toBeLessThan(heading!.y);
    await expect(searchGroup.getByRole("button", { name: "Search", exact: true })).toHaveCSS("height", "44px");

    const form = page.getByRole("search", { name: "Search Attraction Tickets" });
    const trigger = form.getByRole("button", { name: "Destination Anywhere" });
    await trigger.tap();
    const picker = page.getByRole("dialog", { name: "Choose destination" });
    await expect(picker).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await trigger.tap();
    await picker.getByRole("button", { name: "Bhaktapur", exact: true }).tap();
    await expect(form.getByRole("button", { name: "Destination Bhaktapur" })).toBeFocused();
    await form.getByRole("button", { name: "Search", exact: true }).tap();
    await expect(page).toHaveURL(/search\?destination=bhaktapur$/);
    await expect(page.getByRole("link", { name: "Bhaktapur heritage square pass" })).toBeVisible();

    await page.goBack();
    const rail = page.getByRole("region", { name: "Attraction ideas" });
    await rail.getByRole("link", { name: /Kathmandu/ }).first().tap();
    await expect(page).toHaveURL("/destinations/kathmandu");
    await page.goBack();
    await rail.getByRole("link", { name: "Bhaktapur heritage square pass" }).tap();
    await expect(page).toHaveURL("/listings/demo-attraction-001/bhaktapur-heritage-square-pass");
    await expect(page.getByRole("heading", { level: 1, name: "Bhaktapur heritage square pass" })).toBeVisible();
  });
});
