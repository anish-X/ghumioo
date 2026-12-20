import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { fixtureAddress, fixturePassword, startFoundation } from "../support/foundation";
import { fixtureTotpCode } from "../support/operator-totp";

const operatorRoute = "/operations/foundation/supplier-phone";
const pilotVariable = "GHUMIOO_SUPPLIER_VOICE_PILOT_APPLICATION_ID";
const viewports = [[1440, 900], [768, 1024], [390, 844]] as const;

test("a recent passkey operator verifies only the nominated supplier's current call proof", async ({ browser }, testInfo) => {
  test.setTimeout(115_000);
  const previousPilot = process.env[pilotVariable];
  delete process.env[pilotVariable];
  const app = await startFoundation(3144, true, false, true, false, false, {
    hostname: "localhost", platformFixtures: false, operatorTotp: true,
  });
  const applicantContext = await browser.newContext({ hasTouch: true });
  const operatorContext = await browser.newContext();
  const otherContext = await browser.newContext();
  try {
    const supplier = await app.provision(fixtureAddress(), "Local supplier voice fixture", {}, { verifyPhone: false });
    const other = await app.provision(fixtureAddress(), "Other local applicant", {}, { verifyPhone: false });
    const operator = await app.provision(fixtureAddress(), "Local voice operator", {}, { verifyPhone: false });
    await app.admin.query('INSERT INTO platform_administrator (user_id) SELECT id FROM "user" WHERE email = $1', [operator.email]);

    async function signIn(page: Page, account: typeof supplier) {
      await page.setExtraHTTPHeaders(app.headersFor(app.newIp()));
      await page.goto(app.baseURL + "/login");
      await page.getByLabel("Email address").fill(account.email);
      await page.getByLabel("Password", { exact: true }).fill(fixturePassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await expect(page).toHaveURL(app.baseURL + "/account");
    }

    async function newDraft(page: Page, account: typeof supplier) {
      await signIn(page, account);
      await page.goto(app.baseURL + "/partners/apply");
      await page.getByRole("button", { name: "Start an application" }).click();
      await expect(page).toHaveURL(/\/partners\/application\/[\da-f-]+$/);
      return new URL(page.url()).pathname;
    }

    const applicant = await applicantContext.newPage();
    const otherApplicant = await otherContext.newPage();
    const draft = await newDraft(applicant, supplier);
    const otherDraft = await newDraft(otherApplicant, other);
    const applicationId = draft.split("/").at(-1)!;
    await expect(applicant.getByRole("button", { name: "Generate call code" })).toHaveCount(0);
    process.env[pilotVariable] = applicationId;
    await app.restart();
    await applicant.reload();
    await otherApplicant.goto(app.baseURL + otherDraft);
    await expect(otherApplicant.getByRole("button", { name: "Generate call code" })).toHaveCount(0);
    await otherApplicant.goto(app.baseURL + "/partners/apply");
    await expect(otherApplicant.getByText(/Application submission is currently closed/)).toBeVisible();
    await applicant.goto(app.baseURL + "/partners/apply");
    await expect(applicant.getByText("You can submit your completed application for review.")).toBeVisible();
    await applicant.goto(app.baseURL + draft);
    await otherApplicant.goto(app.baseURL + operatorRoute);
    await expect(otherApplicant.getByRole("heading", { name: "Verify supplier mobile" })).toHaveCount(0);

    const review = await operatorContext.newPage();
    await signIn(review, operator);
    await review.goto(app.baseURL + operatorRoute);
    await expect(review).toHaveURL(/\/account\/security\?operator=recent/);
    const cdp = await operatorContext.newCDPSession(review);
    await cdp.send("WebAuthn.enable");
    await cdp.send("WebAuthn.addVirtualAuthenticator", {
      options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
    });
    const bootstrapCode = execFileSync(process.execPath, ["scripts/operator-security.mjs", "--test", "enroll", operator.email], {
      encoding: "utf8", env: { ...process.env, NODE_ENV: "test", GHUMIOO_LOCAL_DEMO: "false", MIGRATION_DATABASE_URL: process.env.TEST_MIGRATION_DATABASE_URL },
    }).trim().split("\n").at(-1)!;
    await review.getByLabel("One-time enrollment code").fill(bootstrapCode);
    await review.getByRole("button", { name: "Register first authenticator" }).click();
    await expect(review.getByText("Authenticator enrolled.")).toBeVisible();
    await review.getByRole("button", { name: "Verify authenticator", exact: true }).click();
    await expect(review).toHaveURL(app.baseURL + operatorRoute);
    await expect(review.getByText(/No active call code/)).toBeVisible();

    async function operatorCommand(data: Record<string, unknown>) {
      return review.request.post(app.baseURL + "/api/auth/operator", {
        headers: { origin: app.baseURL, ...app.headersFor(app.newIp()) }, data,
      });
    }
    const setupStart = await operatorCommand({ operation: "totp-begin" });
    expect(setupStart.status()).toBe(200);
    const setup = await setupStart.json() as { enrollmentId: string; setupKey: string };
    const step = Math.floor(Date.now() / 30_000);
    const setupFinish = await operatorCommand({ operation: "totp-confirm", enrollmentId: setup.enrollmentId,
      code: fixtureTotpCode(setup.setupKey, step - 1) });
    expect(setupFinish.status()).toBe(200);
    const { recoveryCodes } = await setupFinish.json() as { recoveryCodes: string[] };
    for (const [operation, code] of [
      ["totp-verify", fixtureTotpCode(setup.setupKey, step)],
      ["totp-recover", recoveryCodes[0]],
    ]) {
      expect((await operatorCommand({ operation, code })).status()).toBe(200);
      await review.goto(app.baseURL + operatorRoute);
      await expect(review).toHaveURL(/\/account\/security\?operator=recent/);
      await expect(review.getByRole("status").filter({ hasText: "Verify with your passkey or security key again." })).toBeVisible();
      await expect(review.getByLabel("Code received during the call")).toHaveCount(0);
    }
    await review.getByRole("button", { name: "Verify authenticator", exact: true }).click();
    await expect(review).toHaveURL(app.baseURL + operatorRoute);

    const generate = applicant.getByRole("button", { name: "Generate call code" });
    const mobilePanel = applicant.getByRole("region", { name: "Mobile verification" });
    for (const [width, height] of viewports) {
      await applicant.setViewportSize({ width, height });
      await expect(generate).toBeVisible();
      expect(await applicant.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      expect((await new AxeBuilder({ page: applicant }).include('[aria-labelledby="supplier-mobile-heading"]').analyze()).violations).toEqual([]);
      await mobilePanel.screenshot({ path: testInfo.outputPath(`supplier-phone-${width}.png`) });
    }

    await generate.focus();
    await applicant.keyboard.press("Enter");
    const displayedCode = mobilePanel.locator("code");
    await expect(displayedCode).toHaveText(/^\d{8}$/);
    const firstCode = await displayedCode.innerText();
    await review.reload();
    const codeInput = review.getByLabel("Code received during the call");
    await expect(codeInput).toBeVisible();
    await expect(review.getByText(firstCode, { exact: true })).toHaveCount(0);

    for (const [width, height] of viewports) {
      await review.setViewportSize({ width, height });
      expect(await review.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      expect((await new AxeBuilder({ page: review }).include("main").analyze()).violations).toEqual([]);
      await review.getByRole("main").screenshot({ path: testInfo.outputPath(`operator-call-${width}.png`), mask: [review.getByText(supplier.phone, { exact: true })] });
    }

    async function enterProof(page: Page, code: string) {
      const verify = page.getByRole("button", { name: "Verify number" });
      await expect(verify).toBeEnabled();
      await page.getByLabel("Code received during the call").fill(code);
      await page.getByRole("checkbox").check();
      await verify.click();
    }

    const wrongCode = firstCode === "00000000" ? "10000000" : "00000000";
    await enterProof(review, wrongCode);
    await expect(review.getByRole("main").getByRole("alert")).toHaveText("The code is incorrect.");
    await applicant.getByText("Change saved mobile number").click();
    const phone = applicant.getByLabel("Mobile number, including country code");
    await phone.fill(await app.fixturePhone());
    await applicant.getByRole("button", { name: "Save mobile number" }).click();
    await expect(mobilePanel.getByText("Mobile number saved.")).toBeVisible();
    await enterProof(review, firstCode);
    await expect(review.getByRole("main").getByRole("alert")).toHaveText("Supplier voice verification is unavailable.");

    await generate.tap();
    await expect(displayedCode).toHaveText(/^\d{8}$/);
    const secondCode = await displayedCode.innerText();
    await review.reload();
    const secondWrongCode = secondCode === "00000000" ? "10000000" : "00000000";
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await enterProof(review, secondWrongCode);
      await expect(review.getByRole("main").getByRole("alert")).toHaveText(attempt < 4
        ? "The code is incorrect." : "This code has no attempts left. Ask the supplier to request a new code.");
    }
    await enterProof(review, secondCode);
    await expect(review.getByRole("main").getByRole("alert")).toHaveText("Supplier voice verification is unavailable.");
    await generate.tap();
    await expect(generate).toBeEnabled();
    await expect(displayedCode).toHaveText(/^\d{8}$/);
    const finalCode = await displayedCode.innerText();
    await review.reload();
    const staleReview = await operatorContext.newPage();
    await staleReview.goto(app.baseURL + operatorRoute);
    await expect(staleReview.getByLabel("Code received during the call")).toBeVisible();
    await enterProof(review, finalCode);
    await expect(review.getByText("Supplier mobile number verified.")).toBeVisible();
    await enterProof(staleReview, finalCode);
    await expect(staleReview.getByRole("main").getByRole("alert")).toHaveText("Supplier voice verification is unavailable.");
    await applicant.reload();
    await expect(mobilePanel.getByText("Mobile number verified.")).toBeVisible();

    const { rows } = await app.admin.query<{ status: string; attempts: number; dispatched: boolean }>(
      `SELECT c.status, c.attempts, EXISTS (SELECT 1 FROM phone_otp_dispatch_job j WHERE j.challenge_id = c.id) AS dispatched
         FROM phone_verification_challenge c JOIN "user" u ON c.user_id = u.id
        WHERE u.email = $1 AND c.purpose = 'verify_supplier_voice' ORDER BY c.created_at`, [supplier.email],
    );
    expect(rows).toEqual([
      { status: "invalidated", attempts: 1, dispatched: false },
      { status: "exhausted", attempts: 5, dispatched: false },
      { status: "verified", attempts: 0, dispatched: false },
    ]);
    const recorded = await app.admin.query(
      `SELECT a.action FROM audit_event a JOIN "user" u ON u.id = a.actor_id
        WHERE a.metadata->>'applicationId' = $1 AND u.email = $2 AND a.action LIKE 'phone_verification.voice_%'
        ORDER BY a.id`, [applicationId, operator.email],
    );
    expect(recorded.rows.map(({ action }) => action)).toEqual([
      ...Array<string>(6).fill("phone_verification.voice_failed"), "phone_verification.voice_verified",
    ]);
  } finally {
    if (previousPilot === undefined) delete process.env[pilotVariable];
    else process.env[pilotVariable] = previousPilot;
    await Promise.all([applicantContext.close(), operatorContext.close(), otherContext.close()]);
    await app.close();
  }
});
