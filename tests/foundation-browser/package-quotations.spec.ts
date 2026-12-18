import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test, type Browser, type Locator, type Page, type TestInfo } from "@playwright/test";
import { opportunitiesPath } from "@/features/opportunities/contract";
import { quotationPath } from "@/features/quotations/contract";
import { packageComparisonPath } from "@/features/quotations/package";
import { fixturePassword, startFoundation } from "../support/foundation";
import { fixtureUserId } from "../support/opportunities";
import { packageAgency, packageFixtureFlags, packageGrants, packageRequest, preparePackageReviewer, retirePackageFixtureBranches } from "../support/package-quotations";

async function signedIn(browser: Browser, baseURL: string, session: Headers, width = 1440, height = 900) {
  const touch = width === 390 ? { ...devices["iPhone 13"],deviceScaleFactor:1 } : {};
  const context = await browser.newContext({ ...touch,viewport:{ width,height },reducedMotion:"reduce" });
  const cookie = session.get("cookie")!;
  const separator = cookie.indexOf("=");
  await context.addCookies([{ url:baseURL,name:cookie.slice(0,separator),value:cookie.slice(separator+1) }]);
  return context;
}

async function capture(page: Page, name: string, testInfo: TestInfo) {
  if (name === "supplier-review") {
    await expect(page).toHaveURL(/\?view=review$/);
    await expect(page.getByRole("heading", { name: "Review package quotation" })).toBeFocused();
    await expect(page).toHaveTitle("Supplier quotation · Ghumioo");
  }
  await expect(page).toHaveTitle(/\S/);
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const audit = await new AxeBuilder({ page }).withTags(["wcag2a","wcag2aa","wcag21a","wcag21aa"]).analyze();
  expect(audit.violations.map(({ id,nodes }) => ({ id,targets:nodes.map(node => node.target) }))).toEqual([]);
  const directory = process.env.GHUMIOO_QA_EVIDENCE ?? testInfo.outputPath("package-quotations");
  await page.screenshot({ path:`${directory}/${name}-${page.viewportSize()?.width}.png`,fullPage:true,animations:"disabled" });
}

async function assertPrivatePayload(url: string, session: Headers, blocked: string[]) {
  for (const rsc of [false,true]) {
    const headers = new Headers(session);
    if (rsc) headers.set("RSC","1");
    const response = await fetch(url,{ headers });
    expect(new URL(response.url).pathname).toBe(new URL(url).pathname);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("content-type")).toContain(rsc ? "text/x-component" : "text/html");
    const payload = await response.text();
    for (const secret of blocked) expect(payload).not.toContain(secret);
  }
}

async function fillQuote(page: Page, total: string, itemized = false) {
  await page.getByLabel("Complete package total (NPR)").fill(total);
  const availability = page.getByRole("combobox",{ name:/Availability for/ });
  await availability.nth(0).selectOption("conditional");
  await availability.nth(1).selectOption("confirmed");
  await availability.nth(2).selectOption("confirmed");
  if (itemized) {
    await page.getByLabel("Add a price breakdown for every service").check();
    const allocations = page.getByRole("textbox",{ name:/Allocated amount \(NPR\) for/ });
    await allocations.nth(0).fill("15000.01");
    await allocations.nth(1).fill("20000");
    await allocations.nth(2).fill("30000");
  }
}

async function submit(page: Page, privateValues: string[]) {
  await page.getByRole("checkbox",{ name:/covers every service/ }).check();
  const response = page.waitForResponse(candidate => candidate.request().method() === "POST" &&
    candidate.request().headers()["next-action"] !== undefined);
  await page.getByRole("button",{ name:"Submit package quotation" }).click();
  await expect(page.getByText("Published anonymously")).toBeVisible();
  const payload = await (await response).text();
  for (const secret of privateValues) expect(payload).not.toContain(secret);
}

test("qualified agencies prepare and revise complete anonymous offers through their existing workspaces", async ({ browser },testInfo) => {
  test.setTimeout(180_000);
  const saved = Object.fromEntries(Object.keys(packageFixtureFlags).map(key => [key,process.env[key]]));
  Object.assign(process.env,packageFixtureFlags);
  const app = await startFoundation(3213,true,true,false,true,true).finally(() => {
    for (const [key,value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const organizations: string[] = [];
  try {
    async function identity(name: string) {
      const user = await app.provision(undefined,name);
      return { ...user,id:await fixtureUserId(app.admin,user.email),name };
    }
    const [customer,staff,agency,rival,ordinary] = await Promise.all([
      identity("Browser Hidden Traveller"),identity("Browser Package Oversight"),identity("Browser Hidden Agent A"),
      identity("Browser Hidden Agent B"),identity("Browser Ordinary Supplier"),
    ]);
    await preparePackageReviewer(app.admin,staff.id);
    const categories = ["tours-experiences","hotels-stays","bus-rentals"] as const;
    const [firstOrg,secondOrg,ordinaryOrg] = await Promise.all([
      packageAgency(app.admin,agency.id,staff.id,"Browser Hidden Agency Blue",[...categories]),
      packageAgency(app.admin,rival.id,staff.id,"Browser Hidden Agency Green",[...categories]),
      packageAgency(app.admin,ordinary.id,staff.id,"Browser Ordinary Business",[...categories],false),
    ]);
    organizations.push(firstOrg,secondOrg,ordinaryOrg);
    const id = await packageRequest(app.admin,customer.id,[...categories]);
    const requestURL = `${app.baseURL}/account/travel-requests/${id}`;
    const comparisonURL = app.baseURL + packageComparisonPath(id);
    const customerPrivate = [customer.id,customer.email,customer.name,id,"Private service note 123456","Private customer note 123456"];
    const agencyPrivate = [firstOrg,secondOrg,agency.id,rival.id,agency.email,rival.email,agency.name,rival.name,"Browser Hidden Agency Blue","Browser Hidden Agency Green"];
    const customerContext = await signedIn(browser,app.baseURL,customer.session);
    const supplierContext = await signedIn(browser,app.baseURL,agency.session);
    const otherContext = await signedIn(browser,app.baseURL,rival.session,390,844);
    try {
      const traveller = await customerContext.newPage();
      await traveller.goto(requestURL);
      await traveller.getByRole("checkbox",{ name:/I agree/ }).check();
      await traveller.getByRole("button",{ name:"Save sharing consent" }).click();
      await expect(traveller.getByText(/Consent is recorded/)).toBeVisible();
      await traveller.getByRole("link",{ name:"Compare package quotations" }).click();
      const signedOut = await browser.newContext({ hasTouch: true, extraHTTPHeaders: app.headersFor(app.newIp()) });
      try {
        const returning = await signedOut.newPage();
        const next = packageComparisonPath(id) + "?view=review";
        await returning.goto(app.baseURL + next);
        const login = new URL(returning.url());
        expect(login.pathname).toBe("/login");
        expect(login.searchParams.get("next")).toBe(next);
        for (const viewport of [{ width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1440, height: 900 }]) {
          await returning.setViewportSize(viewport);
          await capture(returning, "package-sign-in", testInfo);
        }
        await returning.setViewportSize({ width: 390, height: 844 });
        const email = returning.getByLabel("Email address");
        await email.focus();
        await expect(email).toBeFocused();
        await email.fill(customer.email);
        await returning.getByLabel("Password", { exact: true }).fill(fixturePassword);
        await returning.getByRole("button", { name: "Sign in", exact: true }).tap();
        await expect(returning).toHaveURL(app.baseURL + next);
        await expect(returning.getByRole("heading", { name: "Compare package quotations" })).toBeVisible();
      } finally {
        await signedOut.close();
      }
      await expect(async () => {
        expect(await packageGrants(app.admin,id)).toHaveLength(2);
      }).toPass({ timeout:20_000 });
      const grants = await packageGrants(app.admin,id);
      expect(grants.map(grant => grant.organization)).not.toContain(ordinaryOrg);
      const first = grants.find(grant => grant.organization === firstOrg)!;
      const other = grants.find(grant => grant.organization === secondOrg)!;
      agencyPrivate.push(first.id,other.id);
      const supplierURL = app.baseURL + quotationPath(firstOrg,first.id);
      const otherURL = app.baseURL + quotationPath(secondOrg,other.id);
      expect((await fetch(supplierURL,{ headers:ordinary.session,redirect:"manual" })).status).toBe(404);
      expect((await fetch(comparisonURL,{ headers:ordinary.session,redirect:"manual" })).status).toBe(404);

      const supplier = await supplierContext.newPage();
      await supplier.goto(`${app.baseURL}/supplier/${firstOrg}`);
      const nav = supplier.getByRole("navigation",{ name:"Supplier workspace" }).getByRole("link",{ name:"Opportunities",exact:true });
      await nav.focus();
      await expect(nav).toBeFocused();
      await nav.press("Enter");
      await expect(supplier).toHaveURL(app.baseURL+opportunitiesPath(firstOrg));
      await supplier.getByRole("link",{ name:/View opportunity for Complete trip package/ }).press("Enter");
      await expect(supplier.getByRole("heading",{ name:"Requested itinerary" })).toBeVisible();
      await expect(supplier.getByText("Breakfast",{ exact:true })).toBeVisible();
      await expect(supplier.getByText("08:30 Nepal time").first()).toBeVisible();
      await supplier.getByRole("link",{ name:"Open package quotation" }).press("Enter");
      await expect(supplier).toHaveURL(supplierURL);
      await supplier.getByRole("button",{ name:"Create package draft" }).click();
      await supplier.getByRole("button",{ name:"Review quotation" }).click();
      await expect(supplier.getByRole("region",{ name:"Private draft" }).getByRole("alert")).toContainText("positive NPR package total");
      await expect(supplier.getByRole("region",{ name:"Private draft" }).getByRole("alert")).toBeFocused();
      await fillQuote(supplier,"65000.00",true);
      await supplier.getByRole("button",{ name:"Review quotation" }).click();
      await expect(supplier.getByRole("region",{ name:"Private draft" }).getByRole("alert")).toContainText("add up exactly");
      await supplier.getByLabel("Complete package total (NPR)").fill("65000.01");
      await supplier.getByRole("button",{ name:"Save draft" }).click();
      await expect(supplier.getByLabel("Complete package total (NPR)")).toHaveValue("65000.01");
      await capture(supplier,"supplier-draft",testInfo);
      await assertPrivatePayload(supplierURL,agency.session,customerPrivate);
      await traveller.reload();
      await expect(traveller.getByRole("heading",{ name:"0 current package offers" })).toBeVisible();
      await supplier.getByRole("button",{ name:"Review quotation" }).press("Enter");
      await expect(supplier.getByRole("heading",{ name:"Review package quotation" })).toBeVisible();
      await capture(supplier,"supplier-review",testInfo);
      await submit(supplier,customerPrivate);

      const merchant = await otherContext.newPage();
      await merchant.goto(`${app.baseURL}/supplier/${secondOrg}`);
      const mobile = merchant.getByRole("navigation",{ name:"Supplier workspace" });
      await mobile.locator("summary").tap();
      await mobile.getByRole("link",{ name:"Opportunities",exact:true }).tap();
      await merchant.getByRole("link",{ name:"Open package quotation" }).tap();
      await expect(merchant).toHaveURL(otherURL);
      await merchant.getByRole("button",{ name:"Create package draft" }).tap();
      await fillQuote(merchant,"58999.90");
      await capture(merchant,"supplier-draft",testInfo);
      await merchant.getByRole("button",{ name:"Review quotation" }).tap();
      await expect(merchant).toHaveURL(otherURL + "?view=review");
      await expect(merchant.getByRole("heading", { name: "Review package quotation" })).toBeVisible();
      await expect(merchant).toHaveTitle("Supplier quotation · Ghumioo");
      await capture(merchant,"supplier-review",testInfo);
      await submit(merchant,customerPrivate);

      for (const [width,height] of [[1440,900],[820,1180],[390,844]] as const) {
        const context = await signedIn(browser,app.baseURL,customer.session,width,height);
        try {
          const page = await context.newPage();
          await page.goto(comparisonURL);
          await expect(page.getByRole("heading",{ name:"2 current package offers" })).toBeVisible();
          const current = page.getByRole("region",{ name:"2 current package offers" }).getByRole("heading",{ level:3 });
          await expect(current).toHaveCount(2);
          await expect(current.first().locator("..")).toContainText("NPR 58,999.90");
          await expect(page.getByRole("button",{ name:/Select package/ })).toHaveCount(2);
          await expect(page.getByRole("button",{ name:/Accept|Pay|Book/ })).toHaveCount(0);
          const itinerary = page.getByRole("region",{ name:"Requested itinerary" });
          if (width === 390) await itinerary.getByText("Hotels & Stays",{ exact:false }).tap();
          else await itinerary.getByText("Hotels & Stays",{ exact:false }).press("Enter");
          await expect(itinerary.getByText("Breakfast",{ exact:true })).toBeVisible();
          await capture(page,"customer-comparison",testInfo);
        } finally { await context.close(); }
      }
      await assertPrivatePayload(comparisonURL,customer.session,agencyPrivate);
      const tablet = await signedIn(browser,app.baseURL,agency.session,820,1180);
      try {
        const page = await tablet.newPage();
        await page.goto(supplierURL);
        await capture(page,"supplier-submitted",testInfo);
      } finally { await tablet.close(); }

      await supplier.getByRole("button",{ name:"Create revision draft" }).click();
      await supplier.getByLabel("Complete package total (NPR)").fill("55000.01");
      await supplier.getByRole("textbox",{ name:/Allocated amount \(NPR\) for Tours/ }).fill("5000.01");
      await supplier.getByRole("button",{ name:"Review quotation" }).click();
      await submit(supplier,customerPrivate);
      await traveller.reload();
      await expect(traveller.getByText("Superseded",{ exact:true })).toBeVisible();
      await expect(traveller.getByRole("heading",{ level:3 }).first().locator("..")).toContainText("NPR 55,000.01");
      await merchant.getByRole("button",{ name:"Withdraw quotation" }).tap();
      await expect(merchant.getByRole("dialog")).toBeVisible();
      await merchant.keyboard.press("Escape");
      await expect(merchant.getByRole("button",{ name:"Withdraw quotation" })).toBeFocused();
      await merchant.getByRole("button",{ name:"Withdraw quotation" }).tap();
      await merchant.getByRole("button",{ name:"Confirm withdrawal" }).tap();
      await expect(merchant.getByText(/Version 1 · Withdrawn/)).toBeVisible();
      await traveller.reload();
      await expect(traveller.getByText("Withdrawn",{ exact:true })).toBeVisible();

      await supplier.getByRole("button",{ name:"Create revision draft" }).click();
      await app.admin.query("UPDATE supplier_opportunity SET expires_at=clock_timestamp()+interval '8 seconds' WHERE id=$1",[first.id]);
      await supplier.getByRole("button",{ name:"Review quotation" }).click();
      await submit(supplier,customerPrivate);
      await expect(async () => {
        await traveller.reload();
        await expect(traveller.getByText("Expired",{ exact:true })).toBeVisible({ timeout:700 });
      }).toPass({ timeout:15_000 });
      await expect(traveller.getByRole("heading",{ name:"0 current package offers" })).toBeVisible();
      await capture(traveller,"customer-history",testInfo);

      const operations = await signedIn(browser,app.baseURL,staff.session);
      try {
        const page = await operations.newPage();
        await page.goto(`${app.baseURL}/operations/foundation/quotations/packages`);
        await expect(page.getByRole("heading",{ name:"Submitted package quotations" })).toBeVisible();
        await expect(page.getByText("Browser Hidden Agency Blue").first()).toBeVisible();
        await page.getByText("Inspect submitted terms").first().click();
        await expect(page.getByText("Reconfirmation required").first()).toBeVisible();
      } finally { await operations.close(); }
      expect((await fetch(`${app.baseURL}/operations/foundation/quotations/packages`,{ headers:ordinary.session,redirect:"manual" })).status).toBe(404);
    } finally {
      await Promise.all([customerContext.close(),supplierContext.close(),otherContext.close()]);
    }
  } finally {
    try { await retirePackageFixtureBranches(app.admin,organizations); }
    finally { await app.close(); }
  }
});

async function pressPackageButton(button: Locator) {
  await expect(button).toBeEnabled();
  await button.focus();
  await expect(button).toBeFocused();
  await button.press("Enter");
}

async function choosePackagePlace(page: Page, label: RegExp, name: string) {
  const field = page.getByRole("combobox",{ name:label });
  await field.fill(name);
  await field.press("ArrowDown");
  await field.press("Enter");
  await expect(field).toHaveValue(name);
}

async function createPackageRequest(page: Page, baseURL: string) {
  await page.goto(baseURL + "/account/travel-requests/new");
  await page.getByRole("button",{ name:"Create private draft" }).click();
  const save = page.getByRole("button",{ name:"Save and continue" });
  for (const service of ["Tours & Experiences","Hotels & Stays","Bus Rentals"]) {
    await page.getByRole("button",{ name:service,exact:true }).click();
  }
  await save.press("Enter");
  await expect(page.getByRole("heading",{ name:"Requirements",exact:true })).toBeFocused();
  await choosePackagePlace(page,/Tour meeting location/,"Pokhara");
  await page.getByLabel("Service dates").selectOption("flexible");
  await page.locator("summary").getByText("Hotels & Stays",{ exact:true }).click();
  await choosePackagePlace(page,/Overnight stay location/,"Pokhara");
  await page.getByLabel("Service dates").selectOption("exact");
  await page.getByLabel("Check-in date").fill("2099-08-11");
  await page.getByLabel("Check-out date").fill("2099-08-13");
  await page.locator("summary").getByText("Bus Rentals",{ exact:true }).click();
  await choosePackagePlace(page,/First boarding location/,"Kathmandu");
  await page.getByLabel("Service dates").selectOption("exact");
  await page.getByLabel("Service start date").fill("2099-08-10");
  await save.click();
  await choosePackagePlace(page,/^Starting location/,"Kathmandu");
  await choosePackagePlace(page,/^Primary destination$/,"Pokhara");
  await page.getByLabel("Duration (days)",{ exact:true }).fill("4");
  await save.click();
  await page.getByRole("button",{ name:"Submit quote request" }).click();
  await expect(page.getByRole("heading",{ name:"Request submitted",exact:true })).toBeVisible();
  return new URL(page.url()).pathname.split("/").at(-1)!;
}

async function grantPackageSharing(page: Page) {
  await page.getByRole("checkbox",{ name:/I agree/ }).check();
  await page.getByRole("button",{ name:"Save sharing consent" }).click();
  await expect(page.getByText(/Consent is recorded/)).toBeVisible();
  await page.getByRole("link",{ name:"Compare package quotations" }).click();
}

async function publishPackageInBrowser(page: Page, total: string, conditional: boolean, hidden: string[]) {
  await page.getByRole("button",{ name:"Create package draft" }).click();
  await page.getByLabel("Complete package total (NPR)").fill(total);
  const availability = page.getByRole("combobox",{ name:/Availability for/ });
  for (const [index,field] of (await availability.all()).entries()) {
    await field.selectOption(conditional && index === 0 ? "conditional" : "confirmed");
  }
  await page.getByRole("button",{ name:"Review quotation" }).click();
  await submit(page,hidden);
}

test("traveller and agencies confirm and accept one exact whole package through their existing workspaces", async ({ browser },testInfo) => {
  test.setTimeout(180_000);
  const saved = Object.fromEntries(Object.keys(packageFixtureFlags).map(key => [key,process.env[key]]));
  Object.assign(process.env,packageFixtureFlags);
  const app = await startFoundation(3215,true,true,false,true,true).finally(() => {
    for (const [key,value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const organizations: string[] = [];
  try {
    async function identity(name: string) {
      const user = await app.provision(undefined,name);
      return { ...user,name,id:await fixtureUserId(app.admin,user.email) };
    }
    const [traveller,ops,agency,rival,ineligible] = await Promise.all([
      identity("Package Test Traveller"),identity("Package Test Operations"),identity("Package Test Agency A"),
      identity("Package Test Agency B"),identity("Package Test Ineligible"),
    ]);
    await preparePackageReviewer(app.admin,ops.id);
    const categories = ["tours-experiences","hotels-stays","bus-rentals"] as const;
    const [orgA,orgB,orgC] = await Promise.all([
      packageAgency(app.admin,agency.id,ops.id,"Acceptance Agency Blue",[...categories]),
      packageAgency(app.admin,rival.id,ops.id,"Acceptance Agency Green",[...categories]),
      packageAgency(app.admin,ineligible.id,ops.id,"Acceptance Agency Ineligible",[...categories],false),
    ]);
    organizations.push(orgA,orgB,orgC);
    const [desktop,tablet,phone,staffContext] = await Promise.all([
      signedIn(browser,app.baseURL,traveller.session),
      signedIn(browser,app.baseURL,agency.session,820,1180),
      signedIn(browser,app.baseURL,rival.session,390,844),
      signedIn(browser,app.baseURL,ops.session),
    ]);
    try {
      const [customer,supplier,other,staff] = await Promise.all([desktop.newPage(),tablet.newPage(),phone.newPage(),staffContext.newPage()]);
      const id = await createPackageRequest(customer,app.baseURL);
      const requestURL = `${app.baseURL}/account/travel-requests/${id}`;
      const comparisonURL = app.baseURL + packageComparisonPath(id);
      await grantPackageSharing(customer);
      await expect.poll(async () => (await packageGrants(app.admin,id)).length,{ timeout:20_000 }).toBe(2);
      const grants = await packageGrants(app.admin,id);
      expect(grants.map(grant => grant.organization)).not.toContain(orgC);
      const grantA = grants.find(g => g.organization === orgA)!;
      const grantB = grants.find(g => g.organization === orgB)!;
      const supplierURL = app.baseURL + quotationPath(orgA,grantA.id);
      const otherURL = app.baseURL + quotationPath(orgB,grantB.id);
      expect((await fetch(supplierURL,{ headers:ineligible.session,redirect:"manual" })).status).toBe(404);
      await supplier.goto(app.baseURL + opportunitiesPath(orgA));
      await supplier.getByRole("link",{ name:/View opportunity for Complete trip package/ }).press("Enter");
      await supplier.getByRole("link",{ name:"Open package quotation" }).press("Enter");
      await expect(supplier).toHaveURL(supplierURL);
      await other.goto(otherURL);
      const customerPrivate = [id,traveller.id,traveller.email,traveller.name];
      await publishPackageInBrowser(supplier,"65000.01",true,customerPrivate);
      await publishPackageInBrowser(other,"70000.00",true,customerPrivate);
      await customer.reload();
      await expect(customer.getByRole("heading",{ name:"2 current package offers" })).toBeVisible();
      const privateAgency = [orgA,orgB,grantA.id,grantB.id,agency.id,rival.id,agency.name,rival.name,agency.email,rival.email,
        "Acceptance Agency Blue","Acceptance Agency Green"];
      await assertPrivatePayload(comparisonURL,traveller.session,privateAgency);
      expect((await fetch(comparisonURL,{ headers:ineligible.session,redirect:"manual" })).status).toBe(404);
      const selectCard = (total: string) => customer.getByRole("listitem").filter({ has:customer.getByText(total,{ exact:true }) })
        .getByRole("button",{ name:/Select package/ });

      await pressPackageButton(selectCard("NPR 70,000.00"));
      await pressPackageButton(customer.getByRole("button",{ name:"Request availability confirmation" }));
      await expect(customer.getByText(/agency is checking availability/)).toBeVisible();
      await other.reload();
      await other.getByLabel("Tours & Experiences start date").fill("2099-08-10");
      await other.getByLabel("Tours & Experiences end date").fill("2099-08-10");
      await other.getByRole("button",{ name:"Confirm complete availability" }).tap();
      await expect(other.getByText(/Complete availability confirmed/)).toBeVisible();
      await customer.reload();
      await customer.getByRole("link",{ name:"Review final package" }).press("Enter");
      const staleTab = await desktop.newPage();
      await staleTab.goto(customer.url());
      await expect(staleTab.getByRole("heading",{ name:"Review complete package",exact:true })).toBeVisible();

      await customer.getByRole("link",{ name:"Back to package comparison" }).press("Enter");
      await pressPackageButton(selectCard("NPR 65,000.01"));
      await capture(customer,"award-selected",testInfo);
      await pressPackageButton(customer.getByRole("button",{ name:"Request availability confirmation" }));
      await expect(customer.getByText(/agency is checking availability/)).toBeVisible();
      await capture(customer,"award-pending",testInfo);
      await supplier.reload();
      await expect(supplier.getByRole("heading",{ name:"Complete package availability" })).toBeVisible();
      await capture(supplier,"award-supplier-reconfirm",testInfo);
      await supplier.getByLabel("Tours & Experiences start date").fill("2099-08-10");
      await supplier.getByLabel("Tours & Experiences end date").fill("2099-08-11");
      await pressPackageButton(supplier.getByRole("button",{ name:"Confirm complete availability" }));
      await expect(supplier.getByRole("region",{ name:"Complete package availability" }).getByRole("alert")).toContainText("matching the requested duration");
      await supplier.getByLabel("Tours & Experiences start date").fill("2099-08-10");
      await supplier.getByLabel("Tours & Experiences end date").fill("2099-08-10");
      await pressPackageButton(supplier.getByRole("button",{ name:"Confirm complete availability" }));
      await expect(supplier.getByText(/Complete availability confirmed/)).toBeVisible();
      await pressPackageButton(customer.getByRole("button",{ name:"Refresh availability" }));
      const reviewLink = customer.getByRole("link",{ name:"Review final package" });
      await reviewLink.focus();
      await expect(reviewLink).toBeFocused();
      await reviewLink.press("Enter");
      await expect(customer.getByText("Confirmed dates 2099-08-10 to 2099-08-10")).toBeVisible();
      await capture(customer,"award-final-review",testInfo);
      const touch = await signedIn(browser,app.baseURL,traveller.session,390,844);
      try {
        const mobile = await touch.newPage();
        await mobile.goto(customer.url());
        await capture(mobile,"award-final-review",testInfo);
        await mobile.getByRole("checkbox",{ name:/I accept the complete package/ }).tap();
        await mobile.getByRole("button",{ name:"Accept complete package" }).tap();
        await expect(mobile.getByRole("heading",{ name:/Package accepted\. Payment/ })).toBeVisible();
        await capture(mobile,"award-accepted",testInfo);
        await assertPrivatePayload(comparisonURL,traveller.session,privateAgency);
        await expect(mobile.getByRole("button",{ name:/pay now/i })).toHaveCount(0);
        await mobile.getByRole("link",{ name:"Back to travel request" }).tap();
        await expect(mobile.getByRole("heading",{ name:"Package accepted",exact:true })).toBeVisible();
        await expect(mobile.getByRole("link",{ name:"View accepted terms" })).toBeVisible();
        await expect(mobile).toHaveURL(requestURL);
      } finally { await touch.close(); }

      await staleTab.getByRole("checkbox",{ name:/I accept the complete package/ }).check();
      await pressPackageButton(staleTab.getByRole("button",{ name:"Accept complete package" }));
      await expect(staleTab.getByRole("region",{ name:"Accept these terms" }).getByRole("alert")).toContainText("already been accepted");
      await supplier.reload();
      await expect(supplier.getByRole("heading",{ name:"Your package was accepted" })).toBeVisible();
      await capture(supplier,"award-supplier-accepted",testInfo);
      await assertPrivatePayload(supplierURL,agency.session,customerPrivate);
      await other.reload();
      await expect(other.getByRole("heading",{ name:"Package request closed" })).toBeVisible();
      await assertPrivatePayload(otherURL,rival.session,[...customerPrivate,orgA,grantA.id,agency.email,"Acceptance Agency Blue"]);
      await staff.goto(app.baseURL + "/operations/foundation/quotations/packages");
      const award = staff.getByRole("listitem").filter({ has:staff.getByText("Acceptance Agency Blue",{ exact:true }) }).first();
      await expect(award.getByText("Accepted package",{ exact:true })).toBeVisible();
      await award.getByText("Inspect submitted terms",{ exact:true }).press("Enter");
      await expect(award.getByRole("list",{ name:"Package decision audit" })).toBeVisible();
      await capture(staff,"award-operations",testInfo);

      const exact = await packageRequest(app.admin,traveller.id,[...categories]);
      await customer.goto(`${app.baseURL}/account/travel-requests/${exact}`);
      await grantPackageSharing(customer);
      await expect.poll(async () => (await packageGrants(app.admin,exact)).length,{ timeout:20_000 }).toBe(2);
      const exactGrant = (await packageGrants(app.admin,exact)).find(g => g.organization === orgA)!;
      await supplier.goto(app.baseURL + quotationPath(orgA,exactGrant.id));
      await publishPackageInBrowser(supplier,"61000.00",false,customerPrivate);
      await customer.reload();
      await pressPackageButton(customer.getByRole("button",{ name:/Select package/ }));
      await expect(customer.getByRole("button",{ name:"Request availability confirmation" })).toHaveCount(0);
      await customer.getByRole("link",{ name:"Review final package" }).press("Enter");
      await customer.getByRole("checkbox",{ name:/I accept the complete package/ }).check();
      await pressPackageButton(customer.getByRole("button",{ name:"Accept complete package" }));
      await expect(customer.getByRole("heading",{ name:/Package accepted\. Payment/ })).toBeVisible();
      await capture(customer,"award-confirmed-direct",testInfo);
    } finally { await Promise.all([desktop.close(),tablet.close(),phone.close(),staffContext.close()]); }
  } finally {
    try { await retirePackageFixtureBranches(app.admin,organizations); }
    finally { await app.close(); }
  }
});
