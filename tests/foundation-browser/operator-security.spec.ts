import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { fixtureAddress, fixturePassword, startFoundation } from "../support/foundation";

let app: Awaited<ReturnType<typeof startFoundation>>;
test.beforeAll(async () => {
  app = await startFoundation(3128, true, false, false, false, false, {
    hostname: "localhost", platformFixtures: false, operatorTotp: true,
  });
});
test.afterAll(async () => app?.close());

async function signIn(page: Page, email: string) {
  await page.setExtraHTTPHeaders(app.headersFor(app.newIp()));
  await page.goto(app.baseURL + "/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(fixturePassword);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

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
  await signIn(page, customer.email);
  await expect(page).toHaveURL(`${app.baseURL}/account`);
  await expect(page.getByRole("link", { name: "Platform operations" })).toHaveCount(0);
  await page.goto(`${app.baseURL}/account/security`);
  await expect(page.getByRole("heading", { name: "Account security", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Administrator authenticator app" })).toHaveCount(0);
  const customerOps = await page.goto(`${app.baseURL}/operations/foundation`);
  expect(customerOps?.status()).toBe(404);

  // Supplier owner accesses /supplier workspace, sees no operator UI on /account/security, and receives 404 on /operations/foundation.
  await context.clearCookies();
  await signIn(page, supplierOwner.email);
  await expect(page).toHaveURL(`${app.baseURL}/account`);
  await expect(page.getByRole("link", { name: "Platform operations" })).toHaveCount(0);
  await page.goto(`${app.baseURL}/supplier`);
  await expect(page.getByRole("link", { name: orgName })).toBeVisible();
  await page.goto(`${app.baseURL}/account/security`);
  await expect(page.getByRole("heading", { name: "Administrator authenticator app" })).toHaveCount(0);
  const supplierOps = await page.goto(`${app.baseURL}/operations/foundation`);
  expect(supplierOps?.status()).toBe(404);
});
