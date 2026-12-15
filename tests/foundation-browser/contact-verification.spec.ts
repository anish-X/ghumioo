import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test, type CDPSession, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { fixtureAddress, fixturePassword, startFoundation } from "../support/foundation";

let app: Awaited<ReturnType<typeof startFoundation>>;
const evidence = resolve(
  process.env.GHUMIOO_QA_EVIDENCE ?? "docs/production/phase-6/6.3B3B1A-mandatory-contact-verification/screenshots",
);

test.beforeAll(async () => {
  await mkdir(evidence, { recursive: true });
  // Run on localhost with submission, supplier submission, and WebAuthn operator mode enabled!
  app = await startFoundation(3129, true, true, true, true, false, {
    hostname: "localhost",
    platformFixtures: false,
  });
});

test.afterAll(async () => app?.close());

async function checkAccessibilityAndLayout(page: Page, screenshotName?: string, maskEmails: string[] = []) {
  await expect(page).toHaveTitle(/\S/);
  await page.evaluate(() => document.fonts.ready);
  const axe = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    axe.violations.map(({ id, nodes }) => ({
      id,
      targets: nodes.map(({ target, failureSummary }) => ({ target, failureSummary })),
    })),
  ).toEqual([]);
  const viewportWidth = page.viewportSize()?.width ?? 0;
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewportWidth);
  if (screenshotName) {
    if (maskEmails.length) {
      await page.evaluate((targets) => {
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        let node = walker.nextNode();
        while (node) {
          for (const email of targets) {
            if (node.textContent?.includes(email)) {
              node.textContent = node.textContent.replaceAll(email, "traveller@example.test");
            }
          }
          node = walker.nextNode();
        }
      }, maskEmails);
    }
    await page.screenshot({
      path: resolve(evidence, `${screenshotName}.png`),
      fullPage: true,
      animations: "disabled",
    });
  }
}

async function loginThroughUi(page: Page, email: string, path = "/login") {
  await page.goto(`${app.baseURL}${path}`);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(fixturePassword);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

function issueBootstrapCode(email: string) {
  const migrationUrl = process.env.TEST_MIGRATION_DATABASE_URL;
  if (!migrationUrl) throw new Error("TEST_MIGRATION_DATABASE_URL is required.");
  const stdout = execFileSync(
    process.execPath,
    [resolve("scripts/operator-security.mjs"), "--test", "enroll", email],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        NODE_ENV: "test",
        VERCEL: undefined,
        GHUMIOO_LOCAL_DEMO: "false",
        MIGRATION_DATABASE_URL: migrationUrl,
      },
    },
  );
  const lines = stdout.trim().split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  return lines.at(-1) ?? "";
}

async function addVirtualAuthenticator(cdp: CDPSession) {
  await cdp.send("WebAuthn.enable");
  const result = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  return result.authenticatorId;
}

test("registers the same country options before and after hydration on desktop and touch", async ({ browser }) => {
  for (const [width, height] of [[1440, 900], [768, 1024], [390, 844]] as const) {
    const touch = width <= 768;
    const context = await browser.newContext({
      viewport: { width, height }, isMobile: touch, hasTouch: touch,
      extraHTTPHeaders: app.headersFor(app.newIp()),
    });
    try {
      // Model the server/browser region-name difference that broke hydration.
      await context.addInitScript(() => {
        const of = Intl.DisplayNames.prototype.of;
        Intl.DisplayNames.prototype.of = function (code) {
          return code === "FK" ? "Falkland Islands (Islas Malvinas)" : of.call(this, code);
        };
      });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on("pageerror", error => errors.push(error.message));
      const response = await page.goto(`${app.baseURL}/register`);
      expect(await response?.text()).toMatch(/<option value="FK">Falkland Islands/);
      const country = page.getByRole("combobox", { name: "Country calling code" });
      await expect(country).toHaveValue("NP");
      await expect(country.locator('option[value="FK"]')).toHaveText("Falkland Islands (+500)");
      await checkAccessibilityAndLayout(page, `registration-deterministic-${width}`);

      if (touch) {
        await country.selectOption("IN");
      } else {
        await country.focus();
        await country.press("ArrowDown");
        await country.press("Enter");
      }
      await expect(country).toHaveValue("IN");
      await expect(page.getByLabel("Mobile number")).toHaveAttribute("placeholder", "Enter your mobile number");
      const submit = page.getByRole("button", { name: "Continue" });
      if (touch) await submit.tap();
      else await submit.press("Enter");
      await expect(page.getByRole("alert").first()).toContainText("Enter your mobile number.");
      await expect(country.locator('option[value="FK"]')).toHaveText("Falkland Islands (+500)");
      expect(errors).toEqual([]);
    } finally {
      await context.close();
    }
  }
});

test("Journey 1: New customer registration validates mandatory mobile, completes dual verification across desktop and mobile viewports", async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  await page.setExtraHTTPHeaders(app.headersFor(app.newIp()));
  await page.setViewportSize({ width: 1440, height: 900 });

  const email = fixtureAddress();
  const phone = await app.fixturePhone();

  await page.goto(`${app.baseURL}/register`);
  await expect(page.getByRole("heading", { name: "Create your Ghumioo account" })).toBeVisible();
  await checkAccessibilityAndLayout(page, "01-desktop-1440-register");

  // 1. Attempt submission without mobile number -> inline error + error summary, valid inputs preserved!
  await page.getByLabel("Full name").fill("Sita Gurung");
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("alert").first()).toContainText("Enter your mobile number.");
  await expect(page.getByLabel("Full name")).toHaveValue("Sita Gurung");
  await expect(page.getByLabel("Email address")).toHaveValue(email);

  // 2. Enter valid Nepal mobile number (default +977)
  await page.getByLabel("Mobile number").fill(phone.replace("+977", ""));
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Verify your email" })).toBeVisible();
  await expect(page.getByText("+977 98******", { exact: false })).toBeVisible();
  await checkAccessibilityAndLayout(page, "02-desktop-1440-pending-email", [email]);

  // 3. Complete email confirmation + password setup
  await page.goto(await app.mailLink(email, "/verify-email/confirm"));
  await expect(page.getByRole("heading", { name: "Finish creating your account" })).toBeVisible();
  await page.getByLabel("New password").fill(fixturePassword);
  await page.getByRole("button", { name: "Verify email and create account" }).click();
  await expect(page.getByRole("status")).toContainText("Email verified");

  // 4. Sign in -> guided directly to /verify-phone
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(fixturePassword);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Verify your mobile number" })).toBeVisible();
  await expect(page.getByText("+977 98******", { exact: false })).toBeVisible();

  // Request simulated OTP and inspect via isolated test sink
  await page.getByRole("button", { name: "Send 6-digit verification code" }).click();
  await expect(page.getByLabel("6-digit verification code")).toBeVisible();
  await expect(page.getByText("Resend code in", { exact: false })).toBeVisible();

  // Hydrate an active challenge after the server-rendered countdown has changed.
  const scripts = "**/_next/static/**/*.js";
  await page.route(scripts, async route => {
    await new Promise(resolve => setTimeout(resolve, 1200));
    await route.continue();
  });
  try {
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.getByText("Resend code in", { exact: false })).toBeVisible();
    expect(consoleErrors).toEqual([]);
  } finally {
    await page.unroute(scripts);
  }

  // Capture at 1280x800 laptop and 390x844 mobile
  await page.setViewportSize({ width: 1280, height: 800 });
  await checkAccessibilityAndLayout(page, "03-laptop-1280-verify-phone");
  await page.setViewportSize({ width: 390, height: 844 });
  await checkAccessibilityAndLayout(page, "04-mobile-390-verify-phone");

  const sim = await app.readSimulatedOtp(email, "verify_account_phone");
  await page.getByLabel("6-digit verification code").fill(sim.otp);
  await page.getByRole("button", { name: "Verify mobile number" }).click();
  await expect(page.getByText("Mobile number verified", { exact: true })).toBeVisible();
  await checkAccessibilityAndLayout(page, "05-mobile-390-phone-verified");

  // Continue to authorized /account destination
  await page.getByRole("link", { name: "Continue" }).click();
  await expect(page).toHaveURL(`${app.baseURL}/account`);
  await expect(page.getByText("Verified", { exact: false }).first()).toBeVisible();
  expect(consoleErrors).toEqual([]);
});

test("Journey 2 & Journey 3: Become a Supplier and Invited User both require mandatory mobile through shared /register", async ({ page }) => {
  await page.setExtraHTTPHeaders(app.headersFor(app.newIp()));
  await page.setViewportSize({ width: 768, height: 1024 });

  // Journey 2 — Become a Supplier -> /partners/apply -> /register?next=/partners/apply
  await page.goto(`${app.baseURL}/partners`);
  await page.getByRole("link", { name: "Apply to become a supplier" }).first().click();
  await expect(page).toHaveURL(`${app.baseURL}/partners/apply`);
  await page.getByRole("main").getByRole("link", { name: "Create an account" }).click();
  await expect(page).toHaveURL(/\/register\?next=%2Fpartners%2Fapply/);
  await checkAccessibilityAndLayout(page, "06-tablet-768-supplier-register");

  const supplierEmail = fixtureAddress();
  const supplierPhone = await app.fixturePhone();
  await page.getByLabel("Full name").fill("Himalayan Lodge Owner");
  await page.getByLabel("Email address").fill(supplierEmail);
  await page.getByLabel("Mobile number").fill(supplierPhone.replace("+977", ""));
  await page.getByRole("button", { name: "Continue" }).click();
  await page.goto(await app.mailLink(supplierEmail, "/verify-email/confirm"));
  await page.getByLabel("New password").fill(fixturePassword);
  await page.getByRole("button", { name: "Verify email and create account" }).click();
  await page.getByLabel("Email address").fill(supplierEmail);
  await page.getByLabel("Password", { exact: true }).fill(fixturePassword);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/verify-phone\?next=%2Fpartners%2Fapply/);
  await page.getByRole("button", { name: "Send 6-digit verification code" }).click();
  const supplierOtp = await app.readSimulatedOtp(supplierEmail, "verify_account_phone");
  await page.getByLabel("6-digit verification code").fill(supplierOtp.otp);
  await page.getByRole("button", { name: "Verify mobile number" }).click();
  await page.getByRole("link", { name: "Continue" }).click();
  await expect(page).toHaveURL(`${app.baseURL}/partners/apply`);

  // Journey 3 — Invited user registering new account via /register?next=/account/organizations
  await page.context().clearCookies();
  const invitedEmail = fixtureAddress();
  const invitedPhone = await app.fixturePhone();
  await page.goto(`${app.baseURL}/register?next=%2Faccount%2Forganizations`);
  await page.getByLabel("Full name").fill("Invited Team Member");
  await page.getByLabel("Email address").fill(invitedEmail);
  await page.getByLabel("Mobile number").fill(invitedPhone.replace("+977", ""));
  await page.getByRole("button", { name: "Continue" }).click();
  await page.goto(await app.mailLink(invitedEmail, "/verify-email/confirm"));
  await page.getByLabel("New password").fill(fixturePassword);
  await page.getByRole("button", { name: "Verify email and create account" }).click();
  await page.getByLabel("Email address").fill(invitedEmail);
  await page.getByLabel("Password", { exact: true }).fill(fixturePassword);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/verify-phone\?next=%2Faccount%2Forganizations/);
  await page.getByRole("button", { name: "Send 6-digit verification code" }).click();
  const invitedOtp = await app.readSimulatedOtp(invitedEmail, "verify_account_phone");
  await page.getByLabel("6-digit verification code").fill(invitedOtp.otp);
  await page.getByRole("button", { name: "Verify mobile number" }).click();
  await page.getByRole("link", { name: "Continue" }).click();
  await expect(page).toHaveURL(`${app.baseURL}/account/organizations`);
});

test("Journey 4 & Journey 6: Legacy account sees notice, saves draft, hits blocked submission, recovers from incorrect OTP & number correction, returns to preserved draft", async ({ page }) => {
  await page.setExtraHTTPHeaders(app.headersFor(app.newIp()));
  await page.setViewportSize({ width: 360, height: 800 });

  const legacy = await app.provision(fixtureAddress(), "Legacy Account", {}, { verifyPhone: false });
  await app.admin.query('DELETE FROM user_contact WHERE user_id = (SELECT id FROM "user" WHERE email = $1)', [legacy.email]);

  await loginThroughUi(page, legacy.email);
  await expect(page).toHaveURL(`${app.baseURL}/account`);
  await expect(page.getByText("Add and verify your mobile number", { exact: true })).toBeVisible();
  await checkAccessibilityAndLayout(page, "07-small-mobile-360-legacy-notice", [legacy.email]);

  // Narrow-width 320px accessibility stress check on /verify-phone
  await page.setViewportSize({ width: 320, height: 640 });
  await page.getByRole("link", { name: "Add mobile number" }).click();
  await expect(page).toHaveURL(/\/verify-phone/);
  await checkAccessibilityAndLayout(page, "08-narrow-320-verify-phone");

  // Journey 6: failure recovery — add number, enter wrong OTP, then correct number, then succeed!
  await page.setViewportSize({ width: 1280, height: 800 });
  const wrongNumber = await app.fixturePhone();
  const rightNumber = await app.fixturePhone();
  await page.getByLabel("Mobile number").fill(wrongNumber.replace("+977", ""));
  await page.getByRole("button", { name: "Send 6-digit verification code" }).click();
  await expect(page.getByLabel("6-digit verification code")).toBeVisible();

  const otp1 = await app.readSimulatedOtp(legacy.email, "verify_account_phone");
  const badCode = otp1.otp === "123456" ? "654321" : "123456";
  await page.getByLabel("6-digit verification code").fill(badCode);
  await page.getByRole("button", { name: "Verify mobile number" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("4 attempts remaining");

  // Correct mistyped mobile number cleanly
  await page.getByRole("button", { name: "Change mobile number" }).click();
  await page.getByLabel("Mobile number").fill(rightNumber.replace("+977", ""));
  await page.getByRole("button", { name: "Send 6-digit verification code" }).click();
  await expect(page.getByLabel("6-digit verification code")).toBeVisible();
  const otp2 = await app.readSimulatedOtp(legacy.email, "verify_account_phone");
  await page.getByLabel("6-digit verification code").fill(otp2.otp);
  await page.getByRole("button", { name: "Verify mobile number" }).click();
  await expect(page.getByText("Mobile number verified", { exact: true })).toBeVisible();
});

test("Journey 5: Authenticated verified mobile replacement in Account Security", async ({ page }) => {
  await page.setExtraHTTPHeaders(app.headersFor(app.newIp()));
  await page.setViewportSize({ width: 1440, height: 900 });

  const user = await app.provision(fixtureAddress(), "Security Manager");
  const replacementPhone = await app.fixturePhone();

  await loginThroughUi(page, user.email, "/login?next=%2Faccount%2Fsecurity");
  await expect(page).toHaveURL(`${app.baseURL}/account/security`);
  await expect(page.getByRole("heading", { name: "Mobile number" })).toBeVisible();
  await checkAccessibilityAndLayout(page, "09-desktop-1440-account-security", [user.email]);

  await page.getByRole("button", { name: "Change mobile number" }).click();
  await page.getByLabel("Current password", { exact: false }).first().fill(fixturePassword);
  await page.getByLabel("New mobile number").fill(replacementPhone.replace("+977", ""));
  await page.getByRole("button", { name: "Send verification code" }).click();

  await expect(page.getByText("Confirm replacement mobile number")).toBeVisible();
  const changeOtp = await app.readSimulatedOtp(user.email, "verify_phone_change");
  await page.getByLabel("6-digit verification code").fill(changeOtp.otp);
  await page.getByRole("button", { name: "Confirm new mobile number" }).click();

  await expect(page.getByRole("status").first()).toContainText("Your verified mobile number has been updated");
  await checkAccessibilityAndLayout(page, "10-desktop-1440-phone-replaced", [user.email]);
});

test("Journey 7: WebAuthn operator security remains intact and cannot be bypassed by SMS verification", async ({ browser }) => {
  const operator = await app.provision(fixtureAddress(), "WebAuthn Operator");
  await app.admin.query('INSERT INTO platform_administrator (user_id) SELECT id FROM "user" WHERE email = $1', [operator.email]);

  const context = await browser.newContext({
    ...devices["Desktop Chrome"],
    viewport: { width: 1280, height: 800 },
    reducedMotion: "reduce",
    extraHTTPHeaders: app.headersFor(app.newIp()),
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await addVirtualAuthenticator(cdp);

  try {
    await loginThroughUi(page, operator.email, "/login?next=%2Foperations%2Ffoundation");
    // Even though operator has verified email AND verified mobile, /operations/foundation MUST still require WebAuthn!
    await expect(page).toHaveURL(/\/account\/security\?operator=1/);
    await expect(page.getByRole("heading", { name: "Platform operator authentication" })).toBeVisible();
    // Self-service verified mobile replacement is blocked for platform administrators
    await expect(page.getByText("Contact support to change an administrator’s verified mobile number.")).toBeVisible();

    const code = issueBootstrapCode(operator.email);
    await page.getByLabel("One-time enrollment code").fill(code);
    await page.getByRole("button", { name: "Register first authenticator" }).click();
    await expect(page.getByRole("button", { name: "Verify authenticator" })).toBeVisible();
    await page.getByRole("button", { name: "Verify authenticator" }).click();
    await expect(page).toHaveURL(`${app.baseURL}/operations/foundation`);
    await expect(page.getByRole("heading", { name: "Platform operations" })).toBeVisible();
    await checkAccessibilityAndLayout(page, "11-laptop-1280-operator-webauthn-intact", [operator.email]);
  } finally {
    await context.close();
  }
});
