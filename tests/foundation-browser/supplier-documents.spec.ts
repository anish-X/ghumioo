import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { fixturePassword, startFoundation } from "../support/foundation";

async function capture(page: Page, testInfo: TestInfo, name: string) {
  const panel = page.getByRole("region", { name: "Verification documents" });
  for (const [width, height] of [[390, 844], [768, 1024], [1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const result = await new AxeBuilder({ page }).include("#verification-documents")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(result.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target) }))).toEqual([]);
    await panel.screenshot({ path: testInfo.outputPath(`${name}-${width}.png`), animations: "disabled" });
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

test("applicant and passkey reviewer verify the exact synthetic document revision", async ({ browser }, testInfo) => {
  test.setTimeout(135_000);
  const flag = "GHUMIOO_SUPPLIER_DOCUMENT_FIXTURES";
  const previous = process.env[flag];
  process.env[flag] = "true";
  const app = await startFoundation(3266, true, false, true, false, false, {
    hostname: "localhost", platformFixtures: false,
  }).finally(() => {
    if (previous === undefined) delete process.env[flag];
    else process.env[flag] = previous;
  });
  try {
    const [supplier, operator, other] = await Promise.all([
      app.provision(undefined, "Synthetic applicant"),
      app.provision(undefined, "Synthetic reviewer"),
      app.provision(undefined, "Different applicant"),
    ]);
    await app.admin.query('INSERT INTO platform_administrator (user_id) SELECT id FROM "user" WHERE email = $1', [operator.email]);

    async function signIn(email: string) {
      const context = await browser.newContext({ hasTouch: true, viewport: { width: 390, height: 844 },
        extraHTTPHeaders: app.headersFor(app.newIp()) });
      const page = await context.newPage();
      await page.goto(app.baseURL + "/login");
      await page.getByLabel("Email address").fill(email);
      await page.getByLabel("Password", { exact: true }).fill(fixturePassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).tap();
      await expect(page).toHaveURL(app.baseURL + "/account");
      return page;
    }

    const applicant = await signIn(supplier.email);
    await applicant.goto(app.baseURL + "/partners/apply");
    await applicant.getByRole("button", { name: "Start an application" }).tap();
    await expect(applicant).toHaveURL(/\/partners\/application\/[\da-f-]+$/);
    const applicationUrl = applicant.url();
    const id = new URL(applicationUrl).pathname.split("/").at(-1)!;
    const reviewPath = `/operations/foundation/supplier-applications/${id}`;
    const documents = applicant.getByRole("region", { name: "Verification documents" });
    await expect(documents.getByText("No synthetic documents for this revision.")).toBeVisible();
    await documents.getByLabel("Synthetic sample").selectOption("invalid");
    await documents.getByRole("button", { name: "Add sample document" }).tap();
    await expect(documents.getByRole("alert")).toHaveText(/Choose a valid synthetic PDF/);

    await documents.getByLabel("Synthetic sample").selectOption("clean");
    const add = documents.getByRole("button", { name: "Add sample document" });
    await add.focus();
    await expect(add).toBeFocused();
    await applicant.keyboard.press("Enter");
    await expect(documents.getByText("Quarantined", { exact: true })).toBeVisible();
    await capture(applicant, testInfo, "applicant-quarantine");
    const { rows: [initial] } = await app.admin.query<{ id: string }>(
      "SELECT id FROM supplier_application_document WHERE application_id=$1 AND version=1", [id],
    );
    const firstUrl = `${app.baseURL}${reviewPath}/documents/${initial!.id}`;

    // Seed the submitted business snapshot independently of the document flow.
    // The integration suite performs the real application submit transition.
    await app.admin.query(`UPDATE supplier_application_revision SET business_name='Synthetic Transport'
      WHERE application_id=$1 AND revision=1`, [id]);
    await app.admin.query(`WITH submitted AS (
      UPDATE supplier_application SET status='submitted', version=version+1 WHERE id=$1
        RETURNING id, version, revision, applicant_id
    ) INSERT INTO supplier_application_event (application_id,version,revision,actor_id,action,from_status,to_status)
      SELECT id,version,revision,applicant_id,'submit','draft','submitted' FROM submitted`, [id]);

    const outsider = await signIn(other.email);
    expect((await outsider.goto(applicationUrl))?.status()).toBe(404);
    expect((await outsider.request.get(firstUrl)).status()).toBe(404);

    const review = await signIn(operator.email);
    await review.goto(app.baseURL + reviewPath);
    await expect(review).toHaveURL(/\/account\/security\?operator=1/);
    expect((await review.request.get(firstUrl)).status()).toBe(404);
    const cdp = await review.context().newCDPSession(review);
    await cdp.send("WebAuthn.enable");
    await cdp.send("WebAuthn.addVirtualAuthenticator", { options: {
      protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true,
      isUserVerified: true, automaticPresenceSimulation: true,
    } });
    const code = execFileSync(process.execPath, ["scripts/operator-security.mjs", "--test", "enroll", operator.email], {
      encoding: "utf8", env: { ...process.env, NODE_ENV: "test", MIGRATION_DATABASE_URL: process.env.TEST_MIGRATION_DATABASE_URL },
    }).trim().split("\n").at(-1)!;
    await review.getByLabel("One-time enrollment code").fill(code);
    await review.getByRole("button", { name: "Register first authenticator" }).tap();
    await expect(review.getByText("Authenticator enrolled.")).toBeVisible();
    await review.getByRole("button", { name: "Verify authenticator", exact: true }).tap();
    await expect(review).toHaveURL(app.baseURL + reviewPath);
    await review.getByRole("button", { name: "Begin review" }).tap();
    const panel = review.getByRole("region", { name: "Verification documents" });
    await expect(panel.getByText("Quarantined", { exact: true })).toBeVisible();
    await expect(panel.getByRole("link", { name: "Download synthetic PDF" })).toHaveCount(0);
    expect((await review.request.get(firstUrl)).status()).toBe(404);

    await applicant.reload();
    await documents.getByRole("button", { name: "Run simulated scan" }).tap();
    await expect(documents.getByText("Scan passed", { exact: true })).toBeVisible();
    await review.reload();
    const download = panel.getByRole("link", { name: "Download synthetic PDF" });
    await expect(download).toBeVisible();
    const [file] = await Promise.all([review.waitForEvent("download"), download.tap()]);
    expect(file.suggestedFilename()).toBe("ghumioo-synthetic-document.pdf");
    await capture(review, testInfo, "operator-document-review");

    await panel.getByLabel("Correction reason").selectOption("unreadable");
    await panel.getByRole("button", { name: "Request document correction" }).tap();
    await expect(panel.getByText("Correction requested", { exact: true })).toBeVisible();
    await applicant.reload();
    await expect(documents.getByText("Provide a readable copy.", { exact: true })).toBeVisible();
    await documents.getByRole("button", { name: "Add sample document" }).tap();
    await expect(documents.getByText("Version 2 · Application revision 1", { exact: true })).toBeVisible();
    await documents.getByRole("button", { name: "Run simulated scan" }).tap();
    await expect(documents.getByText("Scan passed", { exact: true })).toBeVisible();
    await review.reload();
    expect((await review.request.get(firstUrl)).status()).toBe(404);
    await panel.getByRole("button", { name: "Approve document" }).tap();
    await expect(panel.getByText("Document approved", { exact: true })).toBeVisible();
    await expect(review.getByRole("button", { name: "Approve application", exact: true })).toBeVisible();
    const path = await panel.getByRole("link", { name: "Download synthetic PDF" }).getAttribute("href");
    expect((await review.request.get(app.baseURL + path)).status()).toBe(200);

    await app.admin.query(`UPDATE operator_assurance SET verified_at=now()-interval '6 minutes',
      expires_at=now()+interval '20 minutes' WHERE user_id=(SELECT id FROM "user" WHERE email=$1)`, [operator.email]);
    expect((await review.request.get(app.baseURL + path)).status()).toBe(404);
    await review.reload();
    await expect(panel.getByRole("link", { name: "Verify passkey to review documents" })).toBeVisible();
    await expect(panel.getByText("Document approved", { exact: true })).toHaveCount(0);
    for (const page of [applicant, review, outsider]) await page.context().close();
  } finally {
    await app.close();
  }
});
