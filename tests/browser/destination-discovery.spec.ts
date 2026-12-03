import { devices, expect, test, type Page } from "@playwright/test";
import { categories } from "../../src/config/categories";
import { destinations } from "../../src/config/destinations";

function bhaktapurCard(page: Page) {
  return page.getByRole("region", { name: "Popular destinations" })
    .getByRole("link", { name: /Bhaktapur/ });
}

test("opens the Bhaktapur destination and keeps it through reload and history navigation", async ({ page }) => {
  await page.goto("/");
  const card = bhaktapurCard(page);
  await expect(card).toHaveAttribute("href", "/destinations/bhaktapur");
  await card.focus();
  await card.press("Enter");
  await expect(page).toHaveURL(/\/destinations\/bhaktapur$/);
  await expect(page.getByRole("heading", { level: 1, name: "Bhaktapur" })).toBeVisible();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/destinations\/bhaktapur$/);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Bhaktapur" })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(card).toBeAttached();
  await page.goForward();
  await expect(page).toHaveURL(/\/destinations\/bhaktapur$/);
});

test("uses native links on a category rail and preserves category criteria from the destination", async ({ page, context }) => {
  await page.goto("/categories/attraction-tickets");
  const card = page.getByRole("region", { name: "Find attractions by destination" })
    .getByRole("link", { name: /Bhaktapur/ });
  const [destination] = await Promise.all([
    context.waitForEvent("page"),
    card.click({ modifiers: ["ControlOrMeta"] }),
  ]);
  await expect(page).toHaveURL(/\/categories\/attraction-tickets$/);
  await expect(destination).toHaveURL(/\/destinations\/bhaktapur$/);
  const categoryNav = destination.getByRole("navigation", { name: "Categories in Bhaktapur" });
  await expect(categoryNav.getByRole("link", { name: "Transport", exact: true }))
    .toHaveAttribute("href", "/categories/transport/search?origin=bhaktapur");
  await expect(categoryNav.getByRole("link", { name: "Hotels & Stays" }))
    .toHaveAttribute("href", "/categories/hotels-stays/search?destination=bhaktapur");
  await categoryNav.getByRole("link", { name: "Attraction Tickets" }).click();
  await expect(destination).toHaveURL(/\/categories\/attraction-tickets\/search\?destination=bhaktapur$/);
  await expect(destination.getByRole("link", { name: "Bhaktapur heritage square pass" })).toBeVisible();
  await expect(destination.getByRole("link", { name: "Pokhara lakeside garden pass" })).toHaveCount(0);
});

test("suggests typed destinations and shows them in submitted marketplace search", async ({ page }) => {
  await page.goto("/");
  const search = page.getByRole("combobox", { name: "Search Ghumioo" });
  await search.fill("Bhaktapur");
  await expect(page.getByRole("option", { name: "Bhaktapur Destination", exact: true })).toBeVisible();
  await search.press("ArrowDown");
  await search.press("Enter");
  await expect(page).toHaveURL(/\/destinations\/bhaktapur$/);
  for (const name of ["Kathmandu", "Pokhara"]) {
    await search.fill(name);
    await search.press("Enter");
    await expect(page).toHaveURL(new RegExp(`/search\\?q=${name}$`));
    const result = page.getByRole("list", { name: "Search matches" }).getByRole("link", { name: `${name} Destination` });
    await expect(result).toHaveAttribute("href", `/destinations/${name.toLowerCase()}`);
  }
});

test("filters examples within a destination and presents an accessible empty state", async ({ page }) => {
  await page.goto("/destinations/bhaktapur");
  const search = page.getByRole("search", { name: "Search in Bhaktapur" });
  await search.getByRole("searchbox").fill("heritage square pass");
  await search.getByRole("button", { name: "Search" }).click();
  await expect(page).toHaveURL(/\/destinations\/bhaktapur\?q=heritage\+square\+pass$/);
  await expect(page.getByRole("navigation", { name: "Categories in Bhaktapur" })
    .getByRole("link", { name: "Attraction Tickets" }))
    .toHaveAttribute("href", /[?&]destination=bhaktapur(?:&|$)/);
  await expect(page.getByRole("heading", { name: "Hotels & Stays", exact: true })).toHaveCount(0);
  await search.getByRole("searchbox").fill("not-an-existing-example");
  await search.getByRole("button", { name: "Search" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "No matching examples" })).toBeVisible();
  await page.getByRole("link", { name: "Clear search" }).click();
  await expect(page.getByRole("heading", { name: "Hotels & Stays", exact: true })).toBeVisible();
});

test("serves configured places and returns 404 for unknown destination slugs", async ({ request }) => {
  for (const { id } of destinations) {
    expect((await request.get(`/destinations/${id}`)).status(), id).toBe(200);
  }
  expect((await request.get("/destinations/not-a-nepal-destination")).status()).toBe(404);
  expect((await request.get("/partners")).status()).toBe(200);
});

test("keeps all category landings and results available", async ({ request }) => {
  for (const { route, searchRoute } of categories) {
    expect((await request.get(route)).status(), route).toBe(200);
    expect((await request.get(searchRoute)).status(), searchRoute).toBe(200);
  }
});

test.describe("touch discovery", () => {
  const { userAgent, deviceScaleFactor, isMobile, hasTouch } = devices["iPhone 13"];
  test.use({ userAgent, deviceScaleFactor, isMobile, hasTouch, viewport: { width: 390, height: 844 } });

  test("scrolls the destination carousel and opens a destination on tap", async ({ page }) => {
    await page.goto("/");
    const carousel = page.getByRole("region", { name: "Popular destinations" });
    await carousel.scrollIntoViewIfNeeded();
    const viewport = carousel.locator("ul");
    const box = await viewport.boundingBox();
    if (!box) throw new Error("Missing destination carousel track");
    const first = carousel.getByRole("link", { name: /Pokhara/ });
    const initialX = (await first.boundingBox())?.x ?? 0;
    const y = Math.round(box.y + box.height / 2);
    const cdp = await page.context().newCDPSession(page);
    const x = Math.round(box.x + 320);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (const offset of [20, 60, 120, 180, 230]) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x - offset, y }] });
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect.poll(async () => (await first.boundingBox())?.x).toBeLessThan(initialX - 100);
    await expect(page).toHaveURL(/\/$/);
    await bhaktapurCard(page).tap();
    await expect(page).toHaveURL(/\/destinations\/bhaktapur$/);
    await expect(page.getByRole("heading", { level: 1, name: "Bhaktapur" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  });
});
