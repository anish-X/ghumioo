import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test, type CDPSession, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { fixtureAddress, fixturePassword, startFoundation } from "../support/foundation";

let app: Awaited<ReturnType<typeof startFoundation>>;
const evidence = process.env.GHUMIOO_QA_EVIDENCE
  ? resolve(process.env.GHUMIOO_QA_EVIDENCE, "operator-security")
  : resolve("docs/production/phase-6/6.3A-secure-administration/evidence");

test.beforeAll(async () => {
  await mkdir(evidence, { recursive: true });
  // Run on localhost with legacy platform fixture bypass explicitly disabled.
  app = await startFoundation(3128, true, false, false, false, false, {
    hostname: "localhost",
    platformFixtures: false,
  });
});

test.afterAll(async () => app?.close());

function issueBootstrapCode(email: string, operation: "enroll" | "recover" = "enroll") {
  const migrationUrl = process.env.TEST_MIGRATION_DATABASE_URL;
  if (!migrationUrl) throw new Error("TEST_MIGRATION_DATABASE_URL is required for operator security CLI.");
  const args = [
    resolve("scripts/operator-security.mjs"),
    "--test",
    operation,
    email,
    ...(operation === "recover" ? [`--confirm-recover=${email}`] : []),
  ];
  const stdout = execFileSync(process.execPath, args, {
    encoding: "utf8",
    env: {
      ...process.env,
      NODE_ENV: "test",
      VERCEL: undefined,
      GHUMIOO_LOCAL_DEMO: "false",
      MIGRATION_DATABASE_URL: migrationUrl,
    },
  });
  const lines = stdout.trim().split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const code = lines.at(-1) ?? "";
  if (!/^[A-Za-z0-9_-]{43}$/.test(code)) {
    throw new Error("Operator security CLI did not return a 43-character enrollment code.");
  }
  return code;
}

async function grantPlatformAdmin(email: string) {
  await app.admin.query('INSERT INTO platform_administrator (user_id) SELECT id FROM "user" WHERE email = $1', [email]);
}

async function addVirtualAuthenticator(cdp: CDPSession, transport: "internal" | "usb" = "internal") {
  const result = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport,
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  return result.authenticatorId;
}

async function check(page: Page, file?: string, maskEmail?: string) {
  await expect(page).toHaveTitle(/\S/);
  await page.evaluate(() => document.fonts.ready);
  const accessibility = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    accessibility.violations.map(({ id, nodes }) => ({
      id,
      targets: nodes.map(({ target, failureSummary }) => ({ target, failureSummary })),
    })),
  ).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()?.width ?? 0,
  );
  if (file) {
    if (maskEmail) {
      await page.evaluate((targetEmail) => {
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        let node = walker.nextNode();
        while (node) {
          if (node.textContent?.includes(targetEmail)) {
            node.textContent = node.textContent.replaceAll(targetEmail, "operator@example.test");
          }
          node = walker.nextNode();
        }
      }, maskEmail);
    }
    await page.screenshot({ path: resolve(evidence, `${file}.png`), fullPage: true, animations: "disabled" });
  }
}

async function logIn(page: Page, email: string, path = "/login") {
  await page.goto(`${app.baseURL}${path}`);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(fixturePassword);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

test("operator completes genuine WebAuthn enrollment, step-up verification, revocation and session invalidation", async ({
  context,
  page,
}) => {
  test.setTimeout(90_000);
  await page.setExtraHTTPHeaders(app.headersFor(app.newIp()));
  await page.setViewportSize({ width: 1440, height: 900 });

  const [operator, owner, customer] = await Promise.all([
    app.provision(fixtureAddress(), "WebAuthn Platform Operator"),
    app.provision(fixtureAddress(), "Himalayan Supplier Owner"),
    app.provision(fixtureAddress(), "Standard Customer"),
  ]);
  await grantPlatformAdmin(operator.email);

  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const primaryAuthId = await addVirtualAuthenticator(cdp, "internal");

  // 1. Password-only sign-in cannot enter platform operations.
  await logIn(page, operator.email);
  await expect(page).toHaveURL(`${app.baseURL}/account`);
  await expect(page.getByRole("link", { name: "Platform operations" })).toBeVisible();
  await page.getByRole("link", { name: "Platform operations" }).click();
  await expect(page).toHaveURL(`${app.baseURL}/account/security?operator=1&next=%2Foperations%2Ffoundation`);
  await expect(page.getByRole("heading", { name: "Platform operator authentication" })).toBeVisible();
  await expect(page.getByText("Enrollment required", { exact: true })).toBeVisible();
  await check(page, "desktop-operator-enrollment", operator.email);

  // 2. Safe return routing rejects open redirects and self-redirect loops.
  await page.goto(`${app.baseURL}/account/security?operator=1&next=https%3A%2F%2Fevil.example%2Fphish`);
  await expect(page).toHaveURL(`${app.baseURL}/account/security?operator=1&next=https%3A%2F%2Fevil.example%2Fphish`);
  await page.goto(`${app.baseURL}/account/security?operator=1&next=%2Faccount%2Fsecurity%3Floop%3D1`);
  await expect(page).toHaveURL(`${app.baseURL}/account/security?operator=1&next=%2Faccount%2Fsecurity%3Floop%3D1`);
  await page.goto(`${app.baseURL}/account/security?operator=1&next=%2Foperations%2Ffoundation`);

  // 3. Invalid bootstrap code is rejected with zero credentials created.
  await page.getByLabel("One-time enrollment code").fill("A".repeat(43));
  await page.getByRole("button", { name: "Register first authenticator" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Enrollment is unavailable.");
  const preEnrollCount = await app.admin.query(
    'SELECT COUNT(*)::int AS count FROM operator_credential c JOIN "user" u ON u.id = c.user_id WHERE u.email = $1',
    [operator.email],
  );
  expect(preEnrollCount.rows[0]?.count).toBe(0);

  // 4. Controlled enrollment via trusted local maintenance CLI + genuine virtual authenticator.
  const bootstrapCode = issueBootstrapCode(operator.email, "enroll");
  await page.getByLabel("One-time enrollment code").fill(bootstrapCode);
  await page.getByRole("button", { name: "Register first authenticator" }).click();
  await expect(page.getByRole("main").getByRole("status").filter({ hasText: "Authenticator enrolled." })).toBeVisible();
  await expect(page.getByText("1 of 5 active", { exact: true })).toBeVisible();
  await expect(page.getByText("Verification required", { exact: true })).toBeVisible();

  // Password session alone is STILL rejected from /operations/foundation after enrollment.
  await page.goto(`${app.baseURL}/operations/foundation`);
  await expect(page).toHaveURL(`${app.baseURL}/account/security?operator=1&next=%2Foperations%2Ffoundation`);
  await check(page, "desktop-operator-verification-required", operator.email);
  await page.setViewportSize({ width: 768, height: 1024 });
  await check(page, "tablet-operator-verification-required", operator.email);
  await page.setViewportSize({ width: 1440, height: 900 });

  // 5. Failed / unverified WebAuthn ceremony shows accessible alert and grants zero assurance.
  await cdp.send("WebAuthn.setUserVerified", { authenticatorId: primaryAuthId, isUserVerified: false });
  await page.getByRole("button", { name: "Verify authenticator", exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  await page.goto(`${app.baseURL}/operations/foundation`);
  await expect(page).toHaveURL(`${app.baseURL}/account/security?operator=1&next=%2Foperations%2Ffoundation`);

  // 6. Genuine WebAuthn authentication succeeds and honors safe return routing.
  await cdp.send("WebAuthn.setUserVerified", { authenticatorId: primaryAuthId, isUserVerified: true });
  await page.getByRole("button", { name: "Verify authenticator", exact: true }).click();
  await expect(page).toHaveURL(`${app.baseURL}/operations/foundation`);
  await expect(page.getByRole("link", { name: "Account security", exact: true })).toBeVisible();

  // Verify malicious ?next=... falls back safely to /operations/foundation when already verified.
  await page.goto(`${app.baseURL}/account/security?operator=1&next=https%3A%2F%2Fevil.example%2Fphish`);
  await expect(page.getByRole("link", { name: "Open platform operations" })).toHaveAttribute(
    "href",
    "/operations/foundation",
  );
  await page.getByRole("button", { name: "Verify authenticator again", exact: true }).click();
  await expect(page).toHaveURL(`${app.baseURL}/account/security?operator=1&next=https%3A%2F%2Fevil.example%2Fphish`);
  await expect(page.getByRole("main").getByRole("status")).toContainText("Authenticator verified for this session.");

  // 7. Authorized platform operation succeeds with recent authentication.
  await page.goto(`${app.baseURL}/operations/foundation/supplier-organizations`);
  await expect(page.getByRole("heading", { name: "Supplier organizations", exact: true })).toBeVisible();
  const orgTitle = `Annapurna Trails ${randomBytes(3).toString("hex")}`;
  await page.getByLabel("Organization display name").fill(orgTitle);
  await page.getByLabel("Business name").fill(`${orgTitle} Pvt Ltd`);
  await page.getByLabel("Verified owner email").fill(owner.email);
  await page.getByRole("button", { name: "Create organization" }).click();
  await expect(page.getByRole("heading", { name: orgTitle })).toBeVisible();

  // 8. 5-minute recent authentication enforcement on high-risk mutation while 30-minute session assurance remains valid.
  await app.admin.query(
    `UPDATE operator_assurance oa
        SET verified_at = statement_timestamp() - interval '6 minutes',
            expires_at = statement_timestamp() + interval '24 minutes'
       FROM "user" u
      WHERE oa.user_id = u.id AND u.email = $1`,
    [operator.email],
  );
  await page.goto(`${app.baseURL}/operations/foundation/users`);
  await expect(page.getByRole("heading", { name: "User administration", exact: true })).toBeVisible();
  await page.getByLabel("Customer email").fill(customer.email);
  await page.getByLabel("Account status").selectOption("suspended");
  await page.getByRole("button", { name: "Save account status" }).click();
  const recentAlert = page.getByRole("main").getByRole("alert");
  await expect(recentAlert).toContainText("Verify with your passkey or security key again to continue.");
  const reverifyLink = page.getByRole("main").getByRole("link", { name: "Verify your authenticator" });
  await expect(reverifyLink).toHaveAttribute(
    "href",
    "/account/security?operator=recent&next=%2Foperations%2Ffoundation%2Fusers",
  );
  await reverifyLink.click();
  await expect(page).toHaveURL(
    `${app.baseURL}/account/security?operator=recent&next=%2Foperations%2Ffoundation%2Fusers`,
  );
  await expect(page.getByText("Recent verification required", { exact: true })).toBeVisible();
  await check(page, "desktop-operator-recent-required", operator.email);

  // Re-verify via genuine WebAuthn -> returns cleanly to /operations/foundation/users -> mutation now succeeds.
  await page.getByRole("button", { name: "Verify authenticator again", exact: true }).click();
  await expect(page).toHaveURL(`${app.baseURL}/operations/foundation/users`);
  await page.getByLabel("Customer email").fill(customer.email);
  await page.getByLabel("Account status").selectOption("suspended");
  await page.getByRole("button", { name: "Save account status" }).click();
  await expect(page.getByRole("main").getByRole("status")).toContainText("Account status updated.");

  // Reinstate customer so account remains active.
  await page.getByLabel("Customer email").fill(customer.email);
  await page.getByLabel("Account status").selectOption("active");
  await page.getByRole("button", { name: "Save account status" }).click();
  await expect(page.getByRole("main").getByRole("status")).toContainText("Account status updated.");

  // 9. Sole-credential removal block, backup enrollment, and credential revocation clearing assurance.
  await page.getByRole("link", { name: "Account security", exact: true }).click();
  await expect(page).toHaveURL(`${app.baseURL}/account/security`);
  await expect(page.getByText("Verified for this session", { exact: true })).toBeVisible();
  await check(page, "desktop-operator-verified", operator.email);
  await page.setViewportSize({ width: 768, height: 1024 });
  await check(page, "tablet-operator-verified", operator.email);
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.getByRole("button", { name: "Remove authenticator 1" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "At least one active authenticator must remain enrolled",
  );
  await expect(page.getByText("1 of 5 active", { exact: true })).toBeVisible();

  // Add second distinct virtual authenticator for backup enrollment.
  await cdp.send("WebAuthn.setAutomaticPresenceSimulation", {
    authenticatorId: primaryAuthId,
    enabled: false,
  });
  const backupAuthId = await addVirtualAuthenticator(cdp, "usb");
  await page.getByRole("button", { name: "Add backup authenticator" }).click();
  await expect(page.getByRole("main").getByRole("status")).toContainText("Backup authenticator enrolled.");
  await expect(page.getByText("2 of 5 active", { exact: true })).toBeVisible();

  // Revoke primary authenticator -> clears active session assurance immediately.
  await cdp.send("WebAuthn.removeVirtualAuthenticator", { authenticatorId: primaryAuthId });
  await page.getByRole("button", { name: "Remove authenticator 1" }).click();
  await expect(page.getByRole("main").getByRole("status")).toContainText(
    "Authenticator removed and existing operator session assurance was cleared.",
  );
  await expect(page.getByText("1 of 5 active", { exact: true })).toBeVisible();
  await expect(page.getByText("Verification required", { exact: true })).toBeVisible();

  // Subsequent platform access is rejected until remaining backup authenticator verifies.
  await page.goto(`${app.baseURL}/operations/foundation`);
  await expect(page).toHaveURL(`${app.baseURL}/account/security?operator=1&next=%2Foperations%2Ffoundation`);
  await page.getByRole("button", { name: "Verify authenticator", exact: true }).click();
  await expect(page).toHaveURL(`${app.baseURL}/operations/foundation`);

  // 10. Server-side session revocation immediately invalidates assurance and denies subsequent access.
  await app.admin.query('DELETE FROM "session" WHERE "userId" = (SELECT id FROM "user" WHERE email = $1)', [
    operator.email,
  ]);
  const remainingAssurance = await app.admin.query(
    'SELECT COUNT(*)::int AS count FROM operator_assurance oa JOIN "user" u ON u.id = oa.user_id WHERE u.email = $1',
    [operator.email],
  );
  expect(remainingAssurance.rows[0]?.count).toBe(0);
  await page.goto(`${app.baseURL}/operations/foundation`);
  await expect(page).toHaveURL(`${app.baseURL}/login?next=%2Foperations%2Ffoundation`);

  await cdp.send("WebAuthn.removeVirtualAuthenticator", { authenticatorId: backupAuthId });
});

test("operator WebAuthn enrollment and verification work on phone touch layout without overflow", async ({
  browser,
}) => {
  test.setTimeout(60_000);
  const operator = await app.provision(fixtureAddress(), "Mobile Platform Operator");
  await grantPlatformAdmin(operator.email);

  const context = await browser.newContext({
    ...devices["iPhone 13"],
    reducedMotion: "reduce",
    extraHTTPHeaders: app.headersFor(app.newIp()),
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const authId = await addVirtualAuthenticator(cdp, "internal");

  try {
    await logIn(page, operator.email);
    await expect(page).toHaveURL(`${app.baseURL}/account`);
    await page.getByRole("link", { name: "Platform operations" }).tap();
    await expect(page).toHaveURL(`${app.baseURL}/account/security?operator=1&next=%2Foperations%2Ffoundation`);
    await check(page, "phone-operator-enrollment", operator.email);

    const bootstrapCode = issueBootstrapCode(operator.email, "enroll");
    await page.getByLabel("One-time enrollment code").fill(bootstrapCode);
    await page.getByRole("button", { name: "Register first authenticator" }).tap();
    await expect(page.getByText("1 of 5 active", { exact: true })).toBeVisible();
    await check(page, "phone-operator-verification-required", operator.email);

    await page.getByRole("button", { name: "Verify authenticator", exact: true }).tap();
    await expect(page).toHaveURL(`${app.baseURL}/operations/foundation`);
    await page.getByRole("link", { name: "Account security", exact: true }).tap();
    await expect(page).toHaveURL(`${app.baseURL}/account/security`);
    await expect(page.getByText("Verified for this session", { exact: true })).toBeVisible();
    await check(page, "phone-operator-verified", operator.email);

    await page.getByRole("button", { name: "Sign out", exact: true }).tap();
    await expect(page).toHaveURL(`${app.baseURL}/`);
    await page.goto(`${app.baseURL}/operations/foundation`);
    await expect(page).toHaveURL(`${app.baseURL}/login?next=%2Foperations%2Ffoundation`);
  } finally {
    await cdp.send("WebAuthn.removeVirtualAuthenticator", { authenticatorId: authId }).catch(() => {});
    await context.close();
  }
});

test("customer and supplier journeys remain compatible with zero operator security UI leakage", async ({
  context,
  page,
}) => {
  await page.setExtraHTTPHeaders(app.headersFor(app.newIp()));
  await page.setViewportSize({ width: 1440, height: 900 });

  const [customer, supplierOwner] = await Promise.all([
    app.provision(fixtureAddress(), "Compat Customer"),
    app.provision(fixtureAddress(), "Compat Supplier Owner"),
  ]);

  // Provision a supplier organization directly for the supplier owner.
  const orgName = `Pokhara Valley Lodge ${randomBytes(3).toString("hex")}`;
  const { rows: [ownerRow] } = await app.admin.query('SELECT id FROM "user" WHERE email = $1', [supplierOwner.email]);
  const { rows: [orgRow] } = await app.admin.query(
    `INSERT INTO organization (type, display_name)
     VALUES ('supplier', $1)
     RETURNING id`,
    [orgName],
  );
  await app.admin.query(
    `INSERT INTO supplier_profile (organization_id, business_name, verification_status, eligibility_status)
     VALUES ($1, $2, 'verified', 'eligible')`,
    [orgRow.id, `${orgName} Ltd`],
  );
  await app.admin.query(
    `INSERT INTO organization_membership (organization_id, user_id, role)
     VALUES ($1, $2, 'owner')`,
    [orgRow.id, ownerRow.id],
  );

  // Customer sees normal account security with no operator UI and receives 404 on /operations/foundation.
  await logIn(page, customer.email);
  await expect(page).toHaveURL(`${app.baseURL}/account`);
  await expect(page.getByRole("link", { name: "Platform operations" })).toHaveCount(0);
  await page.goto(`${app.baseURL}/account/security`);
  await expect(page.getByRole("heading", { name: "Account security", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Platform operator authentication" })).toHaveCount(0);
  await check(page);
  const customerOps = await page.goto(`${app.baseURL}/operations/foundation`);
  expect(customerOps?.status()).toBe(404);

  // Supplier owner accesses /supplier workspace, sees no operator UI on /account/security, and receives 404 on /operations/foundation.
  await context.clearCookies();
  await logIn(page, supplierOwner.email);
  await expect(page).toHaveURL(`${app.baseURL}/account`);
  await expect(page.getByRole("link", { name: "Platform operations" })).toHaveCount(0);
  await page.goto(`${app.baseURL}/supplier`);
  await expect(page.getByRole("link", { name: orgName })).toBeVisible();
  await page.goto(`${app.baseURL}/account/security`);
  await expect(page.getByRole("heading", { name: "Platform operator authentication" })).toHaveCount(0);
  await check(page);
  const supplierOps = await page.goto(`${app.baseURL}/operations/foundation`);
  expect(supplierOps?.status()).toBe(404);
});
