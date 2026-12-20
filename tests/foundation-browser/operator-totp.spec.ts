import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { startFoundation, fixturePassword } from "../support/foundation";
import { fixtureTotpCode } from "../support/operator-totp";

test.use({ hasTouch: true });

let app: Awaited<ReturnType<typeof startFoundation>>;

test.beforeAll(async () => {
  app = await startFoundation(3137, true, false, false, false, false, {
    hostname: "localhost", platformFixtures: false, operatorTotp: true,
  });
});

test.afterAll(async () => app?.close());

async function signIn(page: Page, email: string) {
  await page.setExtraHTTPHeaders(app.headersFor(app.newIp()));
  await page.goto(`${app.baseURL}/login`);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(fixturePassword);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(`${app.baseURL}/account`);
}

test("an administrator enrolls an app and uses fresh TOTP to suspend and reinstate a customer", async ({ page }, info) => {
  test.setTimeout(90_000);
  const operator = await app.provision(undefined, "Authenticator App Operator", {}, { verifyPhone: false });
  const customer = await app.provision();
  await app.admin.query('INSERT INTO platform_administrator (user_id) SELECT id FROM "user" WHERE email = $1', [operator.email]);
  const output = execFileSync(process.execPath, ["scripts/operator-security.mjs", "--test", "enroll-totp", operator.email], {
    env: { ...process.env, NODE_ENV: "test", MIGRATION_DATABASE_URL: process.env.TEST_MIGRATION_DATABASE_URL },
    encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
  });
  const bootstrap = output.trim().split("\n").at(-1)!;
  await page.addInitScript(() => {
    const denyCeremony = () => { throw new Error("Unexpected WebAuthn ceremony"); };
    Object.defineProperties(navigator.credentials, { get: { value: denyCeremony }, create: { value: denyCeremony } });
  });

  await signIn(page, operator.email);
  await page.getByRole("link", { name: "Platform operations" }).click();
  await expect(page).toHaveURL(`${app.baseURL}/account/security?operator=1&next=%2Foperations%2Ffoundation`);
  await expect(page.getByRole("heading", { name: "Administrator authenticator app" })).toBeVisible();
  const enrollment = page.getByLabel("Authenticator-app enrollment code");
  await enrollment.fill(bootstrap);
  await enrollment.press("Enter");
  const qr = page.getByRole("img", { name: /Scan this QR code/ });
  const setupKey = page.getByText("Manual setup key", { exact: true }).locator("+ code");
  await expect(qr).toBeVisible();
  const seed = (await setupKey.innerText()).trim();
  expect(/^[A-Z2-7]{32}$/.test(seed)).toBe(true);
  const confirmation = page.getByLabel("Six-digit confirmation code");
  const panel = page.getByRole("region", { name: "Administrator authenticator app" });
  await expect(panel.getByRole("heading", { name: "Connect your authenticator app" })).toBeFocused();
  for (const [width, height] of [[390, 844], [768, 1024], [1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const violations = await new AxeBuilder({ page }).include('[aria-labelledby="totp-heading"]')
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(violations.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) }))).toEqual([]);
    await panel.screenshot({ path: info.outputPath(`totp-setup-${width}.png`), mask: [qr, setupKey], maskColor: "#64748b" });
  }
  const currentStep = Math.floor(Date.now() / 30_000);
  await confirmation.fill(fixtureTotpCode(seed, currentStep - 1));
  await confirmation.press("Enter");
  await expect(page.getByRole("heading", { name: "Save your recovery codes" })).toBeFocused();
  await expect(page.getByRole("list", { name: "One-time recovery codes" }).getByRole("listitem")).toHaveCount(10);
  await page.getByRole("button", { name: "I’ve saved my codes" }).click();
  await expect(page.getByRole("list", { name: "One-time recovery codes" })).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("Manual setup key")).toHaveCount(0);
  await page.goto(`${app.baseURL}/operations/foundation`);
  await expect(page).toHaveURL(`${app.baseURL}/account/security?operator=1&next=%2Foperations%2Ffoundation`);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByLabel("Six-digit authenticator code")).toHaveAttribute("inputmode", "numeric");
  await panel.screenshot({ path: info.outputPath("totp-verify-390.png") });
  const verifiedStep = Math.floor(Date.now() / 30_000);
  await page.getByLabel("Six-digit authenticator code").fill(fixtureTotpCode(seed, verifiedStep));
  await page.getByRole("button", { name: "Verify authenticator app", exact: true }).tap();
  await expect(page).toHaveURL(`${app.baseURL}/operations/foundation`);
  await page.goto(`${app.baseURL}/operations/foundation/supplier-applications`);
  await expect(page.getByRole("heading", { name: "Supplier review queue" })).toBeVisible();

  const users = `${app.baseURL}/operations/foundation/users`;
  await page.goto(users);
  async function setStatus(status: "active" | "suspended") {
    await page.getByLabel("Customer email").fill(customer.email);
    await page.getByLabel("Account status").selectOption(status);
    await page.getByRole("button", { name: "Save account status" }).click();
  }
  await setStatus("suspended");
  await expect(page.getByRole("status").filter({ hasText: "Account status updated" })).toBeVisible();
  await app.admin.query(`UPDATE operator_assurance a SET verified_at = now() - interval '6 minutes',
    expires_at = now() + interval '23 minutes' FROM "user" u WHERE u.id = a.user_id AND u.email = $1`, [operator.email]);
  await setStatus("active");
  await expect(page.getByRole("alert").filter({ hasText: "Verify your authenticator app again" })).toBeVisible();
  await page.getByRole("link", { name: /Verify/ }).filter({ hasText: /authenticator/i }).click();
  await expect(page).toHaveURL(/\/account\/security\?operator=recent/);
  await expect(page.getByRole("status").filter({ hasText: "Verify your authenticator app again" })).toBeVisible();
  for (const [width, height] of [[390, 844], [768, 1024], [1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const violations = await new AxeBuilder({ page }).include('[aria-labelledby="totp-heading"]')
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(violations.violations.map(({ id }) => id)).toEqual([]);
    await panel.screenshot({ path: info.outputPath(`totp-step-up-${width}.png`) });
  }
  await page.getByLabel("Six-digit authenticator code").fill(fixtureTotpCode(seed, Math.max(verifiedStep + 1, Math.floor(Date.now() / 30_000))));
  await page.getByRole("button", { name: "Verify authenticator app", exact: true }).tap();
  await expect(page).toHaveURL(users);
  await setStatus("active");
  await expect(page.getByRole("status").filter({ hasText: "Account status updated" })).toBeVisible();

  await app.admin.query(`UPDATE operator_totp_credential c SET revoked_at = clock_timestamp()
    FROM "user" u WHERE u.id = c.user_id AND u.email = $1`, [operator.email]);
  await page.goto(`${app.baseURL}/operations/foundation`);
  await expect(page).toHaveURL(/\/account\/security\?operator=1/);

  await page.context().clearCookies();
  const standard = await app.provision(undefined, "Standard Customer");
  await signIn(page, standard.email);
  await page.goto(`${app.baseURL}/account/security`);
  await expect(page.getByRole("heading", { name: "Administrator authenticator app" })).toHaveCount(0);
  const denied = await page.goto(`${app.baseURL}/operations/foundation`);
  expect(denied?.status()).toBe(404);
});
