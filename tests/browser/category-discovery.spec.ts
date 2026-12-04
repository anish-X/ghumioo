import { expect, test } from "@playwright/test";

test("experience landing cards open canonical listings and retain explicit legacy previews", async ({ page }) => {
  await page.goto("/categories/adventure");
  const listing = page.getByRole("link", { name: "Poon Hill sunrise trek", exact: true });
  await expect(listing).toHaveAttribute("href", "/listings/demo-adventure-001/poon-hill-sunrise-trek");
  await expect(page.getByRole("link", { name: /Preview itinerary/ })).toHaveCount(0);
  await listing.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/listings/demo-adventure-001/poon-hill-sunrise-trek");
  await page.goto("/categories/adventure/search?filter=trek&example=poon-hill-trek#example");
  await expect(page.getByRole("region", { name: "Poon Hill sunrise trek" })
    .getByRole("link", { name: "View full details" })).toHaveAttribute("href", "/listings/demo-adventure-001/poon-hill-sunrise-trek");
});

test("sparse destination discovery shows priced products and canonical category links", async ({ page }) => {
  await page.goto("/destinations/ghandruk");
  const things = page.getByRole("region", { name: "Things to do" });
  const stays = page.getByRole("region", { name: "Hotels & Stays" });
  await expect(things.getByRole("article")).toHaveCount(1);
  await expect(stays.getByRole("article")).toHaveCount(1);
  await expect(stays.getByText("per room per night", { exact: true })).toBeVisible();
  await expect(stays.getByText("Area photo", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Transport & rentals" })).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Categories in Ghandruk" })
    .getByRole("link", { name: "Adventure" })).toHaveAttribute("href", "/categories/adventure/search?destination=ghandruk");
  await things.getByRole("link", { name: "Ghandruk foothills hike" }).click();
  await expect(page).toHaveURL(/\/listings\/demo-adventure-002\//);
});

for (const width of [360, 390]) {
  test(`supports touch discovery and secondary global search at ${width} px`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({
      baseURL,
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 1,
      viewport: { width, height: width === 360 ? 800 : 844 },
      reducedMotion: "reduce",
    });
    try {
      const page = await context.newPage();
      await page.goto("/categories/club-tickets");
      const search = page.getByRole("search", { name: "Search Club Tickets" });
      const action = search.getByRole("button", { name: "Search", exact: true });
      expect((await action.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      const rail = page.getByRole("region", { name: "Club entry ideas" });
      const first = rail.getByRole("article").first();
      await first.scrollIntoViewIfNeeded();
      const start = (await first.boundingBox())!;
      const client = await context.newCDPSession(page);
      const touchPoint = { x: Math.round(start.x + start.width - 24), y: Math.round(start.y + 55) };
      await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [touchPoint] });
      for (const delta of [36, 72, 108, 144]) {
        await client.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ ...touchPoint, x: touchPoint.x - delta }] });
      }
      await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await expect.poll(async () => (await first.boundingBox())!.x).toBeLessThan(start.x - 40);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await page.getByRole("link", { name: "Search Ghumioo" }).tap();
      const global = page.getByRole("combobox", { name: "Search Ghumioo" });
      await global.fill("Ghandruk");
      await global.press("ArrowDown");
      await global.press("Enter");
      await expect(page).toHaveURL("/destinations/ghandruk");
    } finally {
      await context.close();
    }
  });
}
