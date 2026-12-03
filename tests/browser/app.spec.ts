import { expect, test } from "@playwright/test";

test("serves the application shell", async ({ page }) => {
  const response = await page.goto("/");

  expect(response?.status()).toBe(200);
  await expect(page).toHaveTitle("Ghumioo");
  await expect(page.getByRole("main")).toBeVisible();
});

test("keeps the design system showcase private to development", async ({ request }) => {
  const response = await request.get("/design-system");

  expect(response.status()).toBe(404);
});

test("keeps the marketplace component showcase private to development", async ({ request }) => {
  const response = await request.get("/components");

  expect(response.status()).toBe(404);
});
