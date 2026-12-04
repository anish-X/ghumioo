import { expect, test } from "@playwright/test";

const name = "Bhaktapur heritage square pass";
const landing = "/categories/attraction-tickets";
const detail = "/listings/demo-attraction-001/bhaktapur-heritage-square-pass";
const museum = "/listings/demo-attraction-002/kathmandu-museum-entry";

test("resolves all four products and validates canonical IDs and old slugs", async ({ page, request }) => {
  const products = [
    [detail, name, "bhaktapur", "One daytime entry", "850"],
    [museum, "Kathmandu museum entry", "kathmandu", "Timed gallery entry", "650"],
    ["/listings/demo-attraction-003/pokhara-lakeside-garden-pass", "Pokhara lakeside garden pass", "pokhara", "Daytime admission", "450"],
    ["/listings/demo-attraction-004/bandipur-hillside-viewpoint-entry", "Bandipur hillside viewpoint entry", "bandipur", "Timed viewpoint visit", "500"],
  ] as const;

  for (const [path, title, place, admission, price] of products) {
    expect((await page.goto(path))?.status()).toBe(200);
    await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
    await expect(page).toHaveTitle(`${title} · Ghumioo`);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", path);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /visit/i);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, follow");
    await expect(page.locator('main a[href="/destinations/' + place + '"]')).toBeVisible();
    const packages = page.getByRole("region", { name: "Package options" });
    await expect(packages.getByRole("radio")).toHaveCount(1);
    await expect(packages.getByRole("radio", { name: new RegExp(admission) })).toBeChecked();
    await expect(page.getByRole("complementary", { name: "Ticket summary" }).getByText(`NPR ${price}`, { exact: true })).toBeVisible();
  }

  const stale = await request.get("/listings/demo-attraction-001/old-slug?date=2099-05-01&quantity=3&q=ignored", { maxRedirects: 0 });
  expect(stale.status()).toBe(308);
  expect(stale.headers().location).toBe(detail + "?date=2099-05-01&quantity=3");
  expect((await request.get("/listings/demo-attraction-999/unknown-attraction")).status()).toBe(404);
});

test("links destination examples, typed search, related cards and legacy previews to the same product", async ({ page }) => {
  await page.goto("/destinations/bhaktapur?q=heritage+square+pass");
  await page.getByRole("link", { name, exact: true }).click();
  await expect(page).toHaveURL(detail);
  await page.getByRole("region", { name: "Related attractions" }).getByRole("link", { name: "Kathmandu museum entry" }).click();
  await expect(page).toHaveURL(museum);

  await page.goto("/");
  const search = page.getByRole("combobox", { name: "Search Ghumioo" });
  await search.fill("heritage square pass");
  const option = page.getByRole("option", { name: `${name} Attraction ticket` });
  await expect(option).toBeVisible();
  await search.press("ArrowDown");
  await search.press("Enter");
  await expect(page).toHaveURL(detail);
  await search.fill("heritage square pass");
  await search.press("Enter");
  await page.getByRole("list", { name: "Search matches" }).getByRole("link", { name: `${name} Attraction ticket` }).click();
  await expect(page).toHaveURL(detail);

  const results = `${landing}/search?destination=bhaktapur&quantity=3`;
  await page.goto(`${results}&example=bhaktapur-heritage#ticket-example`);
  const preview = page.getByRole("region", { name, exact: true });
  await expect(preview.getByText("Example admission")).toBeVisible();
  await expect(preview.getByText("NPR 2,550", { exact: true })).toBeVisible();
  await expect(preview.getByRole("link", { name: "View full details" })).toHaveAttribute("href", detail + "?quantity=3");
  await preview.getByRole("link", { name: "Close preview" }).click();
  await expect(page).toHaveURL(results + "#results");
});

test("reviews a validated selection by keyboard and resets the example", async ({ page }) => {
  await page.goto(detail + "?quantity=3&package=general-admission");
  const galleryButton = page.getByRole("button", { name: "View photo" });
  await galleryButton.press("Enter");
  const gallery = page.getByRole("dialog", { name: `${name} gallery` });
  await expect(gallery.getByText(/Photo 1 of 1/)).toBeVisible();
  await expect(gallery.getByRole("img", { name: /Bhaktapur/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(galleryButton).toBeFocused();

  const packages = page.getByRole("region", { name: "Package options" });
  const entry = packages.getByRole("radio", { name: /One daytime entry/ });
  await entry.press("Space");
  await expect(entry).toBeChecked();
  await packages.getByRole("button", { name: "Choose visit date" }).press("Enter");
  await expect(packages.getByRole("alert")).toHaveText(/Choose today or a future date/);
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const date = packages.getByRole("button", { name: /Preferred visit date/ });
  await date.press("Enter");
  const calendar = page.getByRole("dialog", { name: "Preferred visit date" });
  await expect(calendar).toBeVisible();
  const day = calendar.locator("td[data-day]:not([data-outside=true]) button:enabled").first();
  await expect(day).toHaveAccessibleName(new RegExp(`\\b${await day.innerText()}\\b`));
  await day.press("Enter");
  await page.keyboard.press("Escape");
  await expect(date).toBeFocused();
  await expect(packages.getByRole("alert")).toHaveCount(0);

  await packages.getByRole("button", { name: "Add one ticket" }).press("Enter");
  await expect(packages.getByLabel("Selected ticket quantity")).toHaveText("4");
  const summary = page.getByRole("complementary", { name: "Ticket summary" });
  await expect(summary.getByText("NPR 3,400", { exact: true })).toBeVisible();
  const review = packages.getByRole("button", { name: "Review selection" });
  await review.press("Enter");
  const order = page.getByRole("dialog", { name: "Review your example tickets" });
  await expect(order.getByText("4 × NPR 850", { exact: true })).toBeVisible();
  await expect(order.getByText("NPR 3,400", { exact: true })).toBeVisible();
  await expect(order.getByText(/Live availability and booking are unavailable/)).toBeVisible();
  for (let tab = 0; tab < 4; tab++) {
    await page.keyboard.press("Tab");
    expect(await order.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(review).toBeFocused();
  await packages.getByRole("button", { name: "Reset selection" }).press("Enter");
  await expect(packages.getByLabel("Selected ticket quantity")).toHaveText("1");
  await expect(date).toHaveAccessibleName("Preferred visit date Select date");
  await expect(packages.getByRole("button", { name: "Remove one ticket" })).toBeDisabled();
  await expect(summary.getByText("NPR 850", { exact: true })).toBeVisible();
});

test("rejects unknown packages, invalid dates and out-of-range quantities in shared URLs", async ({ page }) => {
  for (const query of [
    "package=standard-entry&date=2000-01-01&quantity=9",
    "package=&date=2099-02-29&quantity=2.5",
    "package=general-admission&package=bad&date=2099-05-01&date=2099-05-02&quantity=2&quantity=3",
  ]) {
    await page.goto(`${detail}?${query}`);
    const packages = page.getByRole("region", { name: "Package options" });
    await expect(packages.getByRole("status").filter({ hasText: /Some preferences in this link were invalid/ })).toBeVisible();
    await expect(packages.getByRole("radio", { name: /One daytime entry/ })).toBeChecked();
    await expect(packages.getByRole("button", { name: "Preferred visit date Select date" })).toBeVisible();
    await expect(packages.getByLabel("Selected ticket quantity")).toHaveText("1");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", detail);
  }
});

for (const [width, height] of [[390, 844], [360, 800]] as const) {
  test.describe(`Attraction detail and landing at ${width}px`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    test("keeps the landing cards in their own slides and preserves touch scrolling", async ({ page }) => {
      await page.goto(landing);
      const logo = page.locator("header").getByRole("link", { name: "Ghumioo home" });
      await expect(logo.locator("img")).toHaveCount(1);
      await expect(logo.locator("img")).toHaveAttribute("src", /home-lockup\.png/);
      const rail = page.getByRole("region", { name: "Attraction ideas" });
      await rail.scrollIntoViewIfNeeded();
      const slides = rail.getByRole("listitem");
      const first = (await slides.first().boundingBox())!;
      const card = (await slides.first().getByRole("article").boundingBox())!;
      const second = (await slides.nth(1).boundingBox())!;
      expect(card.width).toBe(first.width);
      expect(card.x + card.width).toBeLessThan(second.x);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);

      const cdp = await page.context().newCDPSession(page);
      const y = Math.round(card.y + card.height / 2);
      const x = width - 36;
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      for (const offset of [20, 60, 120, 180, 225]) {
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x - offset, y }] });
      }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await expect.poll(async () => (await slides.first().boundingBox())!.x).toBeLessThan(first.x - 100);
      await expect(page).toHaveURL(landing);
    });

    test("uses the sticky action, respects quantity limits and reviews a preferred date", async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
      await page.goto(detail + "?date=2099-05-01&quantity=7");
      const mobile = page.getByRole("group", { name: "Mobile ticket summary" });
      const review = mobile.getByRole("button", { name: "Review tickets" });
      await expect(review).toBeInViewport();
      await page.getByRole("navigation", { name: "On this page" }).getByRole("link", { name: "Packages" }).tap();
      await expect(page).toHaveURL(detail + "?date=2099-05-01&quantity=7#packages");
      await expect(page.getByRole("region", { name: "Package options" })).toBeFocused();
      const add = page.getByRole("button", { name: "Add one ticket" });
      await add.tap();
      await expect(add).toBeDisabled();
      await expect(mobile.getByText("NPR 6,800", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Remove one ticket" }).tap();
      await expect(mobile.getByText("NPR 5,950", { exact: true })).toBeVisible();
      const date = page.getByRole("button", { name: /Preferred visit date/ });
      await date.tap();
      const calendar = page.getByRole("dialog", { name: "Preferred visit date" });
      await calendar.getByRole("button", { name: /\b2 May 2099\b/ }).tap();
      await page.keyboard.press("Escape");
      await expect(date).toBeFocused();
      await review.tap();
      const order = page.getByRole("dialog", { name: "Review your example tickets" });
      await expect(order.getByText("2 May 2099", { exact: true })).toBeVisible();
      await order.getByRole("button", { name: "Back to selection" }).tap();
      await expect(review).toBeFocused();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      expect(errors).toEqual([]);
    });
  });
}
