import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { serviceLocationLabels } from "../../src/features/geographic-matching/service-location";

const origin = process.env.GHUMIOO_TEST_DEMO_PREVIEW === "true" ? "http://127.0.0.1:3106" : "http://127.0.0.1:3105";
const stateFile = ".local-demo/browser-verification-5c1r.json";
type DemoAccount = { key: string; email: string; password: string; name: string };
let profiles: Record<string, DemoAccount>;
test.beforeAll(async () => {
  const accounts = JSON.parse(await readFile(".local-demo/accounts.json", "utf8")) as DemoAccount[];
  profiles = Object.fromEntries(accounts.map((account) => [account.key, account]));
});
const viewports = [[1440, 900], [1280, 800], [768, 1024], [390, 844], [320, 568]] as const;
const categoryNames = { hotel: "Hotels & Stays", transport: "Transport", bus: "Bus Rentals", tour: "Tours & Experiences" } as const;
const serviceIds = { hotel: "hotels-stays", transport: "transport", bus: "bus-rentals", tour: "tours-experiences" } as const;
type Service = keyof typeof categoryNames;

async function login(browser: Browser, key: string, touch = false) {
  const context = await browser.newContext({
    viewport: touch ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    hasTouch: touch, isMobile: touch, deviceScaleFactor: 1, reducedMotion: "reduce", timezoneId: "Asia/Kathmandu",
  });
  const page = await context.newPage();
  const account = profiles[key]!;
  await page.bringToFront();
  await page.goto(origin + "/login");
  await expect(page.getByRole("complementary", { name: "Local demo" })).toBeVisible();
  const signIn = page.getByRole("button", { name: "Sign in", exact: true });
  const profile = page.getByRole("heading", { name: "My profile", exact: true });
  await expect(async () => {
    if (await profile.isVisible()) return;
    await expect(signIn).toBeEnabled({timeout:5_000});
    await page.getByLabel("Email address").fill(account.email);
    await page.getByLabel("Password", { exact: true }).fill(account.password);
    await signIn.click();
    await expect(profile).toBeVisible({timeout:8_000});
  }).toPass({timeout:30_000});
  return page;
}

async function capture(page: Page, name: string, selector?: string) {
  const evidence = process.env.GHUMIOO_DEMO_EVIDENCE ?? (name.startsWith("acceptance-") ? "docs/recovery/phase-5c3r-evidence" : name.startsWith("consumer-") ? "docs/recovery/phase-5c2r4-evidence" : name.startsWith("hotel-") ? "docs/recovery/phase-5c2r3-evidence" : name.startsWith("automatic-") ? "docs/recovery/phase-5c2r2-evidence" : name.startsWith("geographic-")
    ? "docs/recovery/phase-5c2r1-evidence" : "docs/recovery/phase-5c1r-evidence");
  await mkdir(evidence, { recursive: true });
  const browser = page.context().browser()!;
  const storageState = await page.context().storageState();
  const target = page.url();
  const heading = await page.locator("h1").first().textContent();
  for (const [width, height] of viewports) {
    const touch = width <= 768;
    const context = await browser.newContext({
      storageState, viewport: { width, height }, hasTouch: touch, isMobile: touch,
      deviceScaleFactor: 1, timezoneId: "Asia/Kathmandu", reducedMotion: "reduce",
    });
    try {
      const snapshot = await context.newPage();
      await expect(async () => {
        const response = await snapshot.goto(target, { waitUntil: "load" });
        expect(response?.ok(), name).toBe(true);
        await expect(snapshot.locator("h1").first()).toHaveText(heading!);
        await snapshot.evaluate(() => document.fonts.ready);
        expect(await snapshot.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), name).toBe(true);
        const result = await new AxeBuilder({ page: snapshot }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
        expect(result.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) })), name).toEqual([]);
        const path = `${evidence}/${name}-${width}x${height}.png`;
        if (selector) await snapshot.locator(selector).screenshot({path,animations:"disabled"});
        else await snapshot.screenshot({path, fullPage:true, animations:"disabled"});
      }).toPass({ timeout: 25_000 });
    } finally {
      await context.close();
    }
  }
  await page.bringToFront();
}

async function choosePlace(page: Page, label: string, value: string) {
  const input = page.getByRole("combobox", { name: label, exact: true });
  if (await input.inputValue() === value) return;
  await input.fill(value);
  await input.press("ArrowDown");
  await input.press("Enter");
  await expect(input).toHaveValue(value);
}

async function openLink(page: Page, link: Locator, reveal?: () => Promise<void>) {
  await page.bringToFront();
  await reveal?.();
  await expect(link).toBeVisible();
  const href = await link.getAttribute("href");
  expect(href).toMatch(/^\/(?!\/)/);
  const target = new URL(href!, origin).href;
  const touch = await page.evaluate(() => navigator.maxTouchPoints > 0);
  await expect(async () => {
    if (page.url() === target) return;
    await reveal?.();
    if (touch) await link.tap({ timeout: 4000 });
    else await link.click({ timeout: 4000 });
    await expect(page).toHaveURL(target, { timeout: 4000 });
  }).toPass({ timeout: 30_000 });
}

async function createRequest(page: Page, exact: boolean, services: Service[], locations?: {
  origin: string | null;
  anchors: Partial<Record<Service, string>>;
  schedules?: Partial<Record<Service, { start?:string; end?:string; time?:string; adults:number; children:number; hours?:number }>>;
}, evidence = false, existing?: string) {
  await page.bringToFront();
  const replacement= Boolean(existing && !existing.endsWith("/edit"));
  if (existing && !replacement) await page.goto(existing);
  else if (existing) {
    await page.goto(existing);
    const continuation = page.getByRole("link",{name:"Continue replacement draft",exact:true});
    if (await continuation.isVisible()) await openLink(page,continuation);
    else {
      await page.getByRole("button",{name:"Edit travel request",exact:true}).click();
      await page.getByRole("button",{name:"Create replacement draft",exact:true}).click();
      await expect(page).toHaveURL(/\/revision$/);
    }
  } else {
    await page.goto(origin + "/account");
    await openLink(page, page.getByRole("link", { name: /start a new (travel )?request/i }));
    const create = page.getByRole("button", { name: "Create private draft" });
    await expect(async () => {
      if (page.url().endsWith("/edit")) return;
      await create.click({ timeout: 5_000 });
      await expect(page).toHaveURL(/\/edit$/, { timeout: 5_000 });
    }).toPass({ timeout: 30_000 });
  }
  const proceed = page.getByRole("button", { name: "Save and continue", exact: true });
  async function saveEvidence(name: string) {
    await page.getByRole("button",{name:"Save draft",exact:true}).click();
    await expect(page.locator("form").getByRole("status").filter({hasText:"Draft saved."})).toBeVisible();
    await capture(page,locations?.schedules ? name.replace("consumer-","acceptance-") : name);
  }
  if (await page.getByRole("heading",{name:"Services",exact:true}).isVisible()) {
    for (const service of services) {
      const card = page.getByRole("button",{name:categoryNames[service],exact:true});
      if (await card.getAttribute("aria-pressed") !== "true") await card.click();
    }
    if (evidence) await saveEvidence("consumer-wizard-services");
    await proceed.click();
    await expect(page.getByRole("heading",{name:"Requirements",exact:true})).toBeFocused();
  }
  if (await page.getByRole("heading",{name:"Requirements",exact:true}).isVisible()) {
    for (const service of services) {
      const panel = page.locator("details").filter({has:page.locator("summary").getByText(categoryNames[service],{exact:true})});
      if (await panel.getAttribute("open") === null) await panel.locator("summary").click();
      if (service === "hotel") await page.getByRole("spinbutton",{name:"Rooms",exact:true}).fill("2");
      if (locations) {
        const schedule=locations.schedules?.[service];
        if (schedule) {
          if (schedule.start) {
            await panel.getByRole("combobox",{name:"Service dates",exact:true}).selectOption("exact");
            await panel.getByLabel(service==="hotel" ? "Check-in date" : "Service start date",{exact:true}).fill(schedule.start);
            if (schedule.end) await panel.getByLabel(service==="hotel" ? "Check-out date" : "Service end date (optional)",{exact:true}).fill(schedule.end);
            if (schedule.time) await panel.getByLabel(service==="tour" ? "Meeting time (optional)" : "Pickup time (optional)",{exact:true}).fill(schedule.time);
          }
          await panel.getByRole("checkbox",{name:"Set a different party for this service",exact:true}).check();
          await panel.getByLabel("Service adults",{exact:true}).fill(String(schedule.adults));
          await panel.getByLabel("Service children",{exact:true}).fill(String(schedule.children));
          if (schedule.hours) await panel.getByLabel("Requested tour duration in hours (optional)",{exact:true}).fill(String(schedule.hours));
        }
        const anchor = locations.anchors[service];
        if (anchor) await choosePlace(page,serviceLocationLabels[serviceIds[service]],anchor);
        if ((service === "bus" || service === "transport") && anchor === "Kathmandu") {
          if (!await page.getByRole("combobox",{name:"Other service stop 1",exact:true}).isVisible()) {
            await page.getByRole("button",{name:"Add other service stop"}).click();
          }
          await choosePlace(page,"Other service stop 1","Pokhara");
        }
      } else {
        await page.getByRole("button",{name:"Add service location"}).click();
        await choosePlace(page,"Service location 1","Pokhara");
        if (service === "transport") {
          await page.getByRole("button",{name:"Add service location"}).click();
          await choosePlace(page,"Service location 2","Kathmandu");
        }
      }
    }
    if (evidence) await saveEvidence("consumer-wizard-requirements");
    await proceed.click();
    await expect(page.getByRole("heading",{name:"Trip details",exact:true})).toBeFocused();
  }
  await expect(page.getByRole("heading",{name:"Trip details",exact:true})).toBeVisible();
  const startingPlace = locations ? locations.origin : "Kathmandu";
  if (startingPlace) await choosePlace(page, locations ? "Starting location (optional)" : "Starting location", startingPlace);
  await choosePlace(page,"Primary destination","Pokhara");
  if (exact) {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kathmandu", dateStyle: "short" }).format(new Date());
    const day = new Date(`${today}T12:00Z`);
    const plannedMonth = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + 1, 12));
    const serviceDate = plannedMonth.toISOString().slice(0, 10);
    const returnDay = serviceDate.slice(0, 8) + "15";
    await page.getByText("Fixed dates", { exact: true }).click();
    const trigger = page.getByRole("button", { name: /Travel date range/ });
    await trigger.press("Enter");
    const calendar = page.getByRole("dialog", { name: "Travel date range" });
    await calendar.getByRole("button", { name: /next month/i }).click();
    await calendar.locator(`[data-day="${serviceDate}"] button`).click();
    await calendar.locator(`[data-day="${returnDay}"] button`).click();
    await calendar.getByRole("button", { name: "Apply dates" }).click();
    await expect(trigger).toBeFocused();
  } else {
    await page.getByLabel("Duration (days)", { exact: true }).fill("4");
  }
  await page.getByRole("spinbutton", { name: "Adults", exact: true }).fill("3");
  await page.getByLabel("Total trip budget (NPR)").fill("55000");
  if (evidence) await saveEvidence("consumer-wizard-trip");
  await proceed.click();
  await expect(page.getByRole("heading",{name:"Review and submit",exact:true})).toBeFocused();
  if (locations) for (const service of services) {
    const anchor = locations.anchors[service];
    if (anchor) await expect(page.getByText(`${serviceLocationLabels[serviceIds[service]]} · ${anchor}`,{exact:true})).toBeVisible();
  }
  if (evidence) await capture(page,locations?.schedules ? "acceptance-wizard-review" : "consumer-wizard-review");
  if (replacement) {
    await page.getByRole("button",{name:"Submit replacement",exact:true}).click();
    await page.getByRole("button",{name:"Replace submitted request",exact:true}).click();
  } else await page.getByRole("button", { name: "Submit quote request" }).click();
  await expect(page.getByRole("heading", { name: "Request submitted" })).toBeVisible();
  const request = page.url();
  const compare = page.getByRole("link", { name: "Compare offers", exact: true });
  await openLink(page,compare);
  await expect(page.getByText("Sharing consent required", { exact: true }).first()).toBeVisible();
  await openLink(page,page.getByRole("link", { name: "Back to travel request", exact:true }));
  await page.getByRole("checkbox", { name: /I agree to share/ }).check();
  await page.getByRole("button", { name: "Save sharing consent" }).click();
  await expect(page.getByText("Consent is recorded for this revision.", { exact: false })).toBeVisible();
  return request;
}

async function openMatching(admin: Page, request: string) {
  await admin.goto(origin + "/account");
  await openLink(admin, admin.getByRole("link", { name: "Platform operations", exact: true }));
  await expect(admin).toHaveURL(/\/operations\/foundation$/);
  const matching = admin.getByRole("link", { name: "Review matches", exact: true });
  await expect(matching).toHaveAttribute("href", "/operations/foundation/opportunities");
  await matching.click();
  await expect(admin.getByRole("heading", { name: "Opportunity matching" })).toBeVisible();
  const requestId = new URL(request).pathname.split("/").at(-1)!;
  await admin.getByRole("textbox", { name: "Request or destination" }).fill(requestId);
  await admin.getByRole("button", { name: "Search", exact: true }).click();
  await openLink(admin, admin.getByRole("link", { name: new RegExp(requestId) }));
  await expect(admin.getByRole("heading", { name: /Review opportunity matches/ })).toBeVisible();
}

async function issue(admin: Page, service: Service, key: string) {
  const services = admin.getByRole("navigation", { name: "Requested services" });
  await services.getByRole("link", { name: categoryNames[service], exact: true }).click();
  const supplier = admin.getByRole("region", { name: "Supplier candidates" }).getByRole("listitem").filter({
    has: admin.getByRole("heading", { name: profiles[key]!.name, exact: true }),
  });
  await supplier.getByRole("button", { name: /Create (test )?opportunity|Issue opportunity/i }).click();
  await expect(supplier.getByText(/grant exists|Opportunity active|Grant active/i).first()).toBeVisible();
}

async function openQuote(page: Page, key: string, service: Service) {
  await openLink(page, page.getByRole("link", { name: /Supplier workspaces/ }));
  await openLink(page, page.getByRole("link", { name: `Open workspace for ${profiles[key]!.name}` }));
  await expect(page).toHaveURL(/\/supplier\/[\da-f-]+$/);
  await page.waitForLoadState("load");
  const overview = page.url();
  await workspaceLink(page, "Opportunities");
  await expect(page).toHaveURL(/\/requests\/customer$/);
  const opportunity = page.getByRole("link", { name: new RegExp(`View opportunity for ${categoryNames[service]}`) }).first();
  await openLink(page, opportunity);
  await expect(page).toHaveURL(/\/requests\/customer\/[\da-f-]+$/);
  await openLink(page, page.getByRole("link", { name: "Open quotation", exact: true }));
  await expect(page).toHaveURL(/\/quotation$/);
  await expect(page.getByRole("heading", { name: "Quotation", exact: true })).toBeVisible();
  return overview;
}

const submit = (page: Page) => page.getByRole("button", { name: /Submit (test )?quotation/i });

async function quote(page: Page, service: Service, amount: string, captureDraft = false, version = 1, conditions = "Pickup time to be agreed.") {
  await page.bringToFront();
  const create = page.getByRole("button", { name: "Create quotation draft" });
  if (await create.isVisible()) await create.click();
  const review = page.getByRole("button", { name: "Review quotation", exact: true });
  await expect(review).toBeEnabled();
  if (service === "hotel") {
    await page.getByLabel("Room type").selectOption("Twin");
    await page.getByLabel("Guests per room").fill("2");
    await page.getByLabel("Nights", { exact: true }).fill("2");
    await page.getByLabel("Meal plan").selectOption("Breakfast");
    await page.getByLabel("Check-in and check-out conditions").fill("Check-in after 2 pm.");
    await page.getByLabel("Inclusions (optional)").fill("Breakfast included.");
  } else if (service === "tour") {
    await page.getByLabel("Experience type").selectOption("Guided sightseeing");
    await page.getByLabel("Duration (hours)").fill("4");
    await page.getByLabel("Group arrangement").selectOption("Private group");
    await page.getByRole("combobox", { name: /^Guide/ }).selectOption("Included");
    await page.getByLabel("Service conditions").fill("Meet in Pokhara. Confirm timing before travel.");
  } else {
    await page.getByLabel("Vehicle preference").selectOption(service === "bus" ? "Coach" : "Van");
    await page.getByLabel("Seats per vehicle").fill(service === "bus" ? "24" : "6");
    await page.getByLabel("Route scope").selectOption("One way");
    await page.getByRole("combobox", { name: /^Driver/ }).selectOption("Included");
    await page.getByRole("combobox", { name: /^Fuel/ }).selectOption("Included");
    await page.getByLabel("Pickup and drop-off conditions").fill(conditions);
    await page.getByLabel("Inclusions (optional)").fill("Driver and fuel included.");

  }
  const date = page.getByLabel("Service start date");
  if (await date.isVisible()) await date.fill((await date.getAttribute("min"))!);
  else await page.getByLabel("Flexible-date conditions").fill("Subject to reconfirmation when dates are selected.");
  await page.getByRole("checkbox", { name: /I confirm I can provide/ }).check();
  await page.getByLabel("Unit price (NPR)").fill(amount);
  await page.getByLabel("Exclusions (optional)").fill("Meals excluded.");
  if (version > 1) {
    await page.getByLabel("Additional charge (NPR)").fill("");
    const chargeDescription = page.getByLabel("Charge description");
    if (await chargeDescription.isVisible()) await chargeDescription.fill("");
  }
  if (captureDraft) {
    await page.getByLabel("Additional charge (NPR)").fill("250.25");
    await page.getByLabel("Charge description").fill("Parking fee");
    await page.getByRole("button", { name: "Save draft", exact: true }).click();
    await expect(page.getByText("Draft saved", { exact: false }).first()).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Unit price (NPR)")).toHaveValue(amount);
    await capture(page, "supplier-composer");
  }
  const reviewHeading=page.getByRole("heading",{name:"Review quotation",exact:true});
  await expect(async () => {
    if (await reviewHeading.isVisible()) return;
    const saved=page.getByRole("link",{name:"Open saved review",exact:true});
    if (await saved.isVisible()) await openLink(page,saved);
    else await review.click({timeout:5_000});
    await expect(reviewHeading).toBeVisible({timeout:6_000});
  }).toPass({timeout:35_000});
  await expect(page).toHaveURL(/\?view=review$/);
  if (captureDraft) await capture(page, "supplier-review");
  await submit(page).click();
  await expect(page.getByText(`Version ${version}`, { exact: true })).toBeVisible();
}


test("demo email verification creates an ordinary traveller and enforces the origin", async ({ page, request }) => {
  const email = `demo-mail-${randomBytes(8).toString("hex")}@example.test`;
  const password = randomBytes(24).toString("base64url");
  const denied = await request.post(`${origin}/api/auth/sign-in/email`, {
    headers: { Origin: "https://example.invalid" },
    data: { email, password },
  });
  expect(denied.status()).toBe(403);
  expect(denied.headers()["cache-control"]).toContain("no-store");

  await page.goto(origin + "/register");
  await page.getByLabel("Display name").fill("Demo Mail Traveller");
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Send verification link" }).click();
  await expect(page.getByRole("heading", { name: "Verify your email", exact: true })).toBeVisible();
  const inbox = await page.context().newPage();
  const message = inbox.getByRole("article").filter({ hasText: email });
  await expect.poll(async () => {
    await inbox.goto("http://127.0.0.1:8026/");
    return await message.count();
  }, { timeout: 15_000 }).toBe(1);
  await message.getByRole("link", { name: /verify-email\/confirm/ }).click();
  await inbox.getByLabel("New password").fill(password);
  await inbox.getByRole("button", { name: "Verify email and create account" }).click();
  await expect(inbox.getByRole("status")).toContainText("Email verified");
  await inbox.getByLabel("Email address").fill(email);
  await inbox.getByLabel("Password", { exact: true }).fill(password);
  await inbox.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(inbox.getByRole("heading", { name: "My profile", exact: true })).toBeVisible();
  await expect(inbox.getByRole("link", { name: "Platform operations", exact: true })).toHaveCount(0);
  expect((await inbox.goto(origin + "/operations/foundation"))?.status()).toBe(404);
});
const pilotReview = "/operations/foundation/quotations";
const sourcePath = (path: string) => path.split("/").at(-1)!;
const requestIdOf = (request: string) => sourcePath(new URL(request).pathname);
const offerRegion = (page: Page, service: Service) => page.getByRole("region", { name: categoryNames[service], exact: true });

function authorizeReviewer(request: string) {
  for (const category of ["transport", "bus-rentals"]) {
    execFileSync(process.execPath, ["--conditions=react-server", "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
      "scripts/local-demo.mjs", "reviewer", requestIdOf(request), category], { stdio: "pipe" });
  }
}

async function openReview(page: Page, request: string, service: Service) {
  await page.goto(origin + "/account");
  await openLink(page, page.getByRole("link", { name: "Platform operations", exact: true }));
  await openLink(page, page.getByRole("link", { name: "Fixture offer review", exact: true }));
  const row = page.getByRole("listitem").filter({ hasText: `Request ${requestIdOf(request).slice(0, 8)}` })
    .filter({ has: page.getByText(categoryNames[service], { exact: true }) });
  await openLink(page, row.getByRole("link", { name: /Open review for/ }));
  await expect(page.getByRole("heading", { name: "Review anonymous offer" })).toBeVisible();
}

async function expectPrivate(page: Page, url: string, forbidden: string[]) {
  for (const headers of [undefined, { RSC: "1" }]) {
    const response = await page.request.get(url, { headers });
    expect(response.ok()).toBe(true);
    expect(response.headers()["cache-control"]).toContain("no-store");
    const body = await response.text();
    for (const value of forbidden) expect(body.includes(value), "serialized fixture payload leaked a protected field").toBe(false);
  }
}

test("ordinary browsers complete the anonymous mobility review and preference journey", async ({ browser }) => {
  test.skip(process.env.GHUMIOO_DEMO_LEGACY !== "true", "Run with the historical manual-review demo.");
  test.setTimeout(480_000);
  const traveller = await login(browser, "traveller");
  const operator = await login(browser, "operator");
  const supplier = await login(browser, "transport", true);
  const outsider = await login(browser, "other-traveller");
  const request = await createRequest(traveller, true, ["transport", "bus", "hotel"]);
  const comparison = request + "/quotations";
  await traveller.goto(comparison);
  await expect(traveller.getByRole("heading", { name: "0 current offers" })).toBeVisible();
  await capture(traveller, "customer-empty");
  await openMatching(operator, request);
  await issue(operator, "transport", "transport");
  await issue(operator, "bus", "transport");
  await openQuote(supplier, "transport", "transport");
  const vanQuotation = supplier.url();
  await quote(supplier, "transport", "10000", true);
  await expect(supplier.getByText(/Awaiting Ghumioo review/)).toBeVisible();
  await supplier.goto(origin + "/account");
  await openQuote(supplier, "transport", "bus");
  const busQuotation = supplier.url();
  await quote(supplier, "bus", "16000");

  await traveller.goto(comparison);
  await expect(traveller.getByRole("heading", { name: "0 current offers" })).toBeVisible();
  await operator.goto(origin + pilotReview);
  await expect(operator.getByText(requestIdOf(request).slice(0, 8), { exact: false })).toHaveCount(0);
  authorizeReviewer(request);
  await openReview(operator, request, "transport");
  const internalVan = sourcePath(new URL(operator.url()).pathname);
  await expect(operator.getByRole("button", { name: "Publish anonymous offer" })).toBeEnabled();
  await capture(operator, "reviewer-preview");
  await operator.getByRole("button", { name: "Publish anonymous offer" }).click();
  await expect(operator.getByText("Published", { exact: true })).toBeVisible();
  await openReview(operator, request, "bus");
  const internalBus = sourcePath(new URL(operator.url()).pathname);
  await operator.getByRole("button", { name: "Publish anonymous offer" }).click();
  await expect(operator.getByText("Published", { exact: true })).toBeVisible();

  const supplierName = profiles.transport!.name;
  const blocked = [supplierName, profiles.transport!.email, internalVan, internalBus, sourcePath(new URL(vanQuotation).pathname.replace(/\/quotation$/, ""))];
  await traveller.goto(comparison);
  await expect(traveller.getByRole("heading", { name: "2 current offers" })).toBeVisible();
  await expect(offerRegion(traveller, "hotel").getByText("This service is outside the local anonymous offer pilot.")).toBeVisible();
  const vanLink = offerRegion(traveller, "transport").getByRole("link", { name: /View offer for Offer / });
  const oldOffer = new URL((await vanLink.getAttribute("href"))!, origin).href;
  expect(oldOffer).not.toContain(internalVan);
  await expectPrivate(traveller, comparison, blocked);
  await capture(traveller, "customer-comparison");
  await vanLink.focus();
  await expect(vanLink).toBeFocused();
  await vanLink.press("Enter");
  await expect(traveller).toHaveURL(oldOffer);
  await expectPrivate(traveller, oldOffer, blocked);
  await capture(traveller, "customer-offer");
  let finishAction!: () => void;
  const responseBarrier = new Promise<void>(resolve => { finishAction = resolve; });
  await traveller.route(oldOffer, async (route) => {
    if (route.request().headers()["next-action"]) await responseBarrier;
    await route.continue();
  });
  const action = traveller.waitForResponse(response => response.request().method() === "POST" && !!response.request().headers()["next-action"]);
  try {
    await traveller.getByRole("button", { name: /Shortlist offer/ }).click();
    await expect(traveller.getByRole("button", { name: "Please wait…" })).toBeDisabled();
  } finally {
    finishAction();
  }
  const actionResponse = await action;
  await traveller.unroute(oldOffer);
  for (const value of blocked) expect((await actionResponse.text()).includes(value)).toBe(false);
  await expect(traveller.getByText(/Shortlisted for your trip/)).toBeVisible();

  await supplier.goto(vanQuotation);
  await expect(supplier.getByText(/Published/)).toBeVisible();
  await expectPrivate(supplier, vanQuotation, [profiles.traveller!.name, profiles.traveller!.email, internalBus, "55,000", requestIdOf(request)]);
  await supplier.getByRole("button", { name: "Create revision draft" }).tap();
  await quote(supplier, "transport", "10800.25", false, 2);
  await traveller.goto(oldOffer);
  await expect(traveller.getByRole("heading", { name: "This offer is unavailable" })).toBeVisible();
  await capture(traveller, "customer-stale");
  const rawLegacy = await traveller.request.get(`${comparison}/${internalVan}/1`);
  expect(rawLegacy.status()).toBe(404);
  expect(await rawLegacy.text()).not.toContain(supplierName);

  await openReview(operator, request, "transport");
  await operator.getByRole("button", { name: "Publish anonymous offer" }).click();
  await expect(operator.getByText("Published", { exact: true })).toBeVisible();
  await traveller.getByRole("link", { name: "Review current offers" }).click();
  await expect(traveller.getByText(/A revised offer is available/)).toBeVisible();
  await capture(traveller, "customer-revised");
  await traveller.getByRole("link", { name: /Review updated offer/ }).click();
  const revised = traveller.url();
  expect(revised).toMatch(/\/2$/);
  await traveller.getByRole("button", { name: /Shortlist offer/ }).click();
  await expect(traveller.getByRole("button", { name: /Remove from shortlist/ })).toBeVisible();
  expect((await outsider.request.get(revised)).status()).toBe(404);
  const deniedFlight = await outsider.request.get(revised, { headers: { RSC: "1" } });
  const deniedBody = await deniedFlight.text();
  expect(deniedFlight.status() === 404 || deniedBody.includes("NEXT_HTTP_ERROR_FALLBACK;404")).toBe(true);
  expect(deniedBody).not.toContain("NPR 10,800.25");

  await openReview(operator, request, "bus");
  await operator.getByRole("button", { name: "Unpublish offer" }).click();
  await expect(operator.getByText("Unpublished", { exact: true })).toBeVisible();
  await traveller.goto(comparison);
  await expect(traveller.getByRole("heading", { name: "1 current offer" })).toBeVisible();
  await expect(offerRegion(traveller, "bus").getByText(/No current offers/)).toBeVisible();
  await expect(traveller.getByRole("region", { name: "Your shortlist" }).getByText("NPR 10,800.25", { exact: true }).first()).toBeVisible();
  await expectPrivate(supplier, busQuotation, [profiles.traveller!.email, internalVan, requestIdOf(request)]);
  await writeFile(stateFile, JSON.stringify({ comparison, revised, request }), { mode: 0o600 });
});

test("anonymous publication and the private preference persist after restarting the demo", async ({ browser }) => {
  test.skip(process.env.GHUMIOO_DEMO_CHECK_RESTART !== "true", "Run after the local app and PostgreSQL restart.");
  const { comparison, revised, request } = JSON.parse(await readFile(stateFile, "utf8")) as { comparison: string; revised: string; request: string };
  const traveller = await login(browser, "traveller", true);
  await traveller.goto(revised);
  await expect(traveller.getByRole("button", { name: /Remove from shortlist/ })).toBeVisible();
  await traveller.getByRole("link", { name: "Back to comparison" }).tap();
  await expect(traveller).toHaveURL(comparison);
  await expect(traveller.getByRole("heading", { name: "1 current offer" })).toBeVisible();
  await expect(offerRegion(traveller, "bus").getByText(/No current offers/)).toBeVisible();
  await expect(traveller.getByRole("region", { name: "Your shortlist" }).getByText("NPR 10,800.25", { exact: true }).first()).toBeVisible();
  await traveller.goto(request);
  await capture(traveller, "customer-request-summary");
  const operator = await login(browser, "operator");
  await operator.goto(origin + pilotReview);
  await expect(operator.getByText(requestIdOf(request).slice(0, 8), { exact: false }).first()).toBeVisible();
  await capture(operator, "reviewer-queue");
  const outsider = await login(browser, "other-traveller");
  const denied = await outsider.request.get(revised, { headers: { RSC: "1" } });
  expect(denied.headers()["cache-control"]).toContain("no-store");
  expect(await denied.text()).not.toMatch(/NPR 10,800|Private Fixture|Demo Valley Transfers/);
});

const geographicState = ".local-demo/browser-verification-5c2r1.json";

async function workspaceLink(page: Page, label: string) {
  const navigation = page.getByRole("navigation", { name: "Supplier workspace" });
  const link = navigation.getByRole("link", { name: label, exact: true });
  await openLink(page, link, async () => {
    if (!await link.isVisible()) await navigation.locator("summary").click();
  });
}

const matchingRegion = (page: Page) => page.getByRole("region", { name: "Matching by service" });

function expectMatching(page: Page, category: Service, status: string, place?: string) {
  return expect.poll(async () => {
    await page.reload();
    const line = matchingRegion(page).getByRole("listitem").filter({ hasText: categoryNames[category] });
    const text = await line.count() ? await line.innerText() : "";
    return text.includes(status) && (!place || text.includes(`Matched around ${place}`));
  }).toBe(true);
}

test("synthetic geographic demo matches, delivers and publishes through the normal product routes", async ({ browser }) => {
  test.skip(process.env.GHUMIOO_GEO_DEMO !== "true", "Run the historical geographic scenario with GHUMIOO_AUTO_QUOTATION_FIXTURES=false.");
  test.setTimeout(480_000);
  const traveller = await login(browser, "traveller");
  const operator = await login(browser, "operator");
  const supplier = await login(browser, "transport", true);
  const outside = await login(browser, "hotel-lakeside");
  const trip = await createRequest(traveller,false,["transport","hotel"],{
    origin:"Kathmandu", anchors:{transport:"Kathmandu",hotel:"Pokhara"},
  });
  await expectMatching(traveller,"hotel","Suppliers notified","Pokhara");
  await expectMatching(traveller,"transport","Suppliers notified","Kathmandu");
  await capture(traveller,"geographic-customer-progress");

  await openLink(supplier,supplier.getByRole("link",{name:/Supplier workspaces/}));
  await openLink(supplier,supplier.getByRole("link",{name:`Open workspace for ${profiles.transport!.name}`}));
  const supplierHome = supplier.url();
  const workspace = supplier.getByRole("navigation",{name:"Supplier workspace"});
  await workspace.locator("summary").tap();
  await openLink(supplier,workspace.getByRole("link",{name:"Operating locations",exact:true}));
  await expect(supplier.getByRole("heading",{name:"Kathmandu",exact:true})).toBeVisible();
  await expect(supplier.getByText(/Verified and approved/).first()).toBeVisible();
  await expect(supplier.getByText(/Kathmandu, Pokhara/).first()).toBeVisible();
  await expectPrivate(supplier,supplier.url(),["latitude","longitude",profiles.traveller!.email,"85.324"]);
  await capture(supplier,"geographic-supplier-locations");
  await supplier.goto(supplierHome);
  await workspace.locator("summary").tap();
  await openLink(supplier,workspace.getByRole("link",{name:"Notifications",exact:true}));
  const inbox = supplier.url();
  const newest = supplier.getByRole("listitem").filter({has:supplier.getByRole("link",{name:"Open opportunity",exact:true})}).first();
  await expect(newest.getByText("New travel opportunity",{exact:true})).toBeVisible();
  const opportunity = new URL((await newest.getByRole("link",{name:"Open opportunity",exact:true}).getAttribute("href"))!,origin).href;
  const sourceRef = new URL(trip).pathname.split("/").at(-1)!;
  await expectPrivate(supplier,inbox,[sourceRef,profiles.traveller!.name,profiles.traveller!.email,"55,000","distance_metres"]);
  await capture(supplier,"geographic-supplier-inbox");
  await newest.getByRole("button",{name:"Mark as read",exact:true}).tap();
  await expect(newest.getByText("Travel opportunity",{exact:true})).toBeVisible();
  await openLink(supplier,newest.getByRole("link",{name:"Open opportunity",exact:true}));
  await expect(supplier.getByRole("heading",{name:"Transport",exact:true})).toBeVisible();
  await expect(supplier.getByText("Service pickup location",{exact:true})).toBeVisible();
  await expectPrivate(supplier,opportunity,[sourceRef,profiles.traveller!.name,profiles.traveller!.email,"55,000","85.324"]);
  expect((await outside.request.get(opportunity)).status()).toBe(404);
  await capture(supplier,"geographic-opportunity");
  await openLink(supplier,supplier.getByRole("link",{name:"Open quotation",exact:true}));
  await quote(supplier,"transport","11200.25");
  await workspaceLink(supplier,"Quotations");
  await expect(supplier.getByRole("row").filter({hasText:"Transport"}).getByText("Submitted",{exact:true}).first()).toBeVisible();
  await capture(supplier,"geographic-submitted-quotations");
  await openLink(traveller,traveller.getByRole("link",{name:"Compare offers",exact:true}));
  const comparison = traveller.url();
  await expect(traveller.getByRole("heading",{name:"0 current offers"})).toBeVisible();

  execFileSync(process.execPath,["--conditions=react-server","--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
    "scripts/local-demo.mjs","reviewer",sourceRef,"transport"],{stdio:"pipe"});
  await openReview(operator,trip,"transport");
  const sourceQuote = new URL(operator.url()).pathname.split("/").at(-1)!;
  await operator.getByRole("button",{name:"Publish anonymous offer"}).click();
  await expect(operator.getByText("Published",{exact:true})).toBeVisible();
  await traveller.reload();
  await expect(traveller.getByRole("heading",{name:"1 current offer"})).toBeVisible();
  await expectPrivate(traveller,comparison,[sourceQuote,profiles.transport!.name,profiles.transport!.email,opportunity.split("/").at(-1)!]);
  await capture(traveller,"geographic-customer-offer");
  const view = traveller.getByRole("link",{name:/View offer for Offer /});
  await view.focus();
  await expect(view).toBeFocused();
  await view.press("Enter");
  await expect(traveller.getByRole("button",{name:/Shortlist offer/})).toBeVisible();
  const offer = traveller.url();
  const saving = traveller.waitForResponse(response => response.request().method() === "POST" && !!response.request().headers()["next-action"]);
  await traveller.getByRole("button",{name:/Shortlist offer/}).click();
  await expect(traveller.getByRole("button",{name:/Remove from shortlist/})).toBeVisible();
  const saved = await saving;
  expect(saved.headers()["cache-control"]).toContain("no-store");
  const preferencePayload = await saved.text();
  for (const privateValue of [sourceQuote, profiles.transport!.name, profiles.transport!.email, opportunity.split("/").at(-1)!]) {
    expect(preferencePayload).not.toContain(privateValue);
  }

  const mail = await operator.context().newPage();
  await expect.poll(async () => {
    await mail.goto("http://127.0.0.1:8026/");
    return mail.getByRole("article").filter({hasText:"New travel opportunity"}).count();
  }).toBeGreaterThan(0);
  const email = mail.getByRole("article").filter({hasText:"New travel opportunity"}).first();
  const emailBody = await email.innerText();
  expect(emailBody).toContain("/supplier");
  expect(emailBody).not.toMatch(/55,000|Pokhara|Demo Traveller|85\.324/);
  await operator.goto(origin + "/account");
  await openLink(operator,operator.getByRole("link",{name:"Platform operations",exact:true}));
  await openLink(operator,operator.getByRole("link",{name:"Geographic matching",exact:true}));
  await expect(operator.getByRole("heading",{name:"Geographic matching",exact:true})).toBeVisible();
  await openLink(operator,operator.getByRole("link",{name:/View match run details for Transport/}).first());
  await expect(operator.getByRole("heading",{name:"Match run details",exact:true})).toBeVisible();
  await expect(operator.getByText("Service pickup location · Kathmandu",{exact:true})).toBeVisible();
  await expect(operator.getByText(/1 eligible suppliers · 1 issued/)).toBeVisible();
  await expect.poll(async () => {
    await operator.reload();
    return operator.getByText(/sms · delivered/).count();
  }).toBe(1);
  await expect(operator.getByText(/email · accepted/)).toBeVisible();
  await capture(operator,"geographic-operations");

  const cancelledSharing = await createRequest(traveller,false,["transport"],{origin:"Kathmandu",anchors:{transport:"Kathmandu"}});
  await expect.poll(async () => {
    await traveller.reload();
    return traveller.getByRole("region",{name:"Matching by service"}).innerText();
  }).toContain("Suppliers notified");
  await supplier.goto(inbox);
  const staleNotice = supplier.getByRole("link",{name:"Open opportunity",exact:true}).first();
  const stale = new URL((await staleNotice.getAttribute("href"))!,origin).href;
  expect(stale).not.toBe(opportunity);
  await traveller.getByRole("button",{name:"Withdraw sharing consent",exact:true}).click();
  await expect(traveller.getByRole("region",{name:"Matching by service"})).toContainText("Sharing closed");
  const staleResponse = await supplier.request.get(stale);
  expect(staleResponse.status()).toBe(404);
  const stalePayload = await staleResponse.text();
  expect(stalePayload).not.toContain("Service destinations");
  await writeFile(geographicState,JSON.stringify({trip,offer,inbox,stale,cancelledSharing}),{mode:0o600});
});

test("service-specific hotel and bus requests use the live demo", async ({ browser }) => {
  test.skip(process.env.GHUMIOO_GEO_DEMO !== "true", "Run the historical geographic scenario with GHUMIOO_AUTO_QUOTATION_FIXTURES=false.");
  test.setTimeout(480_000);
  const traveller = await login(browser, "other-traveller");
  const hotel = await login(browser, "hotel-lakeside");
  const carrier = await login(browser, "transport");

  const hotelOnly = await createRequest(traveller, false, ["hotel"], { origin:null, anchors:{hotel:"Pokhara"} });
  await expectMatching(traveller, "hotel", "Suppliers notified", "Pokhara");
  await openQuote(hotel, "hotel-lakeside", "hotel");
  await quote(hotel,"hotel","2900");
  await workspaceLink(hotel,"Quotations");
  await expect(hotel.getByRole("row").filter({hasText:"Hotels & Stays"}).getByText("Submitted",{exact:true}).first()).toBeVisible();
  await expectMatching(traveller, "hotel", "Suppliers notified", "Pokhara");
  await openLink(traveller,traveller.getByRole("link",{name:"Compare offers",exact:true}));
  await expect(traveller.getByRole("heading",{name:"0 current offers"})).toBeVisible();
  expect(traveller.url()).toBe(hotelOnly + "/quotations");

  const busTrip = await createRequest(traveller,false,["bus"],{origin:"Kathmandu",anchors:{bus:"Kathmandu"}});
  await expectMatching(traveller,"bus","Suppliers notified","Kathmandu");
  await openQuote(carrier,"transport","bus");
  await quote(carrier,"bus","8600");
  const operator = await login(browser,"operator");
  execFileSync(process.execPath,["--conditions=react-server","--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
    "scripts/local-demo.mjs","reviewer",requestIdOf(busTrip),"bus-rentals"],{stdio:"pipe"});
  await openReview(operator,busTrip,"bus");
  await operator.getByRole("button",{name:"Publish anonymous offer"}).click();
  await expect(operator.getByText("Published",{exact:true})).toBeVisible();
  await openLink(traveller,traveller.getByRole("link",{name:"Compare offers",exact:true}));
  await expect(traveller.getByRole("heading",{name:"1 current offer"})).toBeVisible();
});

test("service-specific tour and unresolved requests use the live demo", async ({ browser }) => {
  test.skip(process.env.GHUMIOO_GEO_DEMO !== "true", "Run the historical geographic scenario with GHUMIOO_AUTO_QUOTATION_FIXTURES=false.");
  test.setTimeout(240_000);
  const traveller = await login(browser, "other-traveller");
  const guides = await login(browser, "experiences");

  await createRequest(traveller,false,["tour"],{origin:"Kathmandu",anchors:{tour:"Pokhara"}});
  await expectMatching(traveller,"tour","Suppliers notified","Pokhara");
  await openQuote(guides,"experiences","tour");
  await quote(guides,"tour","1600");
  await expectMatching(traveller,"tour","Suppliers notified","Pokhara");

  await createRequest(traveller,false,["hotel"],{origin:"Kathmandu",anchors:{hotel:"Unverified lakeside guesthouse"}});
  await expectMatching(traveller,"hotel","Location clarification required");
  await expect(matchingRegion(traveller).getByRole("link",{name:"Update service location"})).toBeVisible();
  await capture(traveller,"geographic-location-required");
});

test("service-specific outside-radius requests grant no carrier opportunity", async ({ browser }) => {
  test.skip(process.env.GHUMIOO_GEO_DEMO !== "true", "Run the historical geographic scenario with GHUMIOO_AUTO_QUOTATION_FIXTURES=false.");
  const firstTraveller = await login(browser,"traveller");
  const carrier = await login(browser,"transport");
  await openLink(carrier,carrier.getByRole("link",{name:/Supplier workspaces/}));
  await openLink(carrier,carrier.getByRole("link",{name:`Open workspace for ${profiles.transport!.name}`}));
  await workspaceLink(carrier,"Opportunities");
  const transportLinks = carrier.getByRole("link",{name:/View opportunity for Transport/});
  const before = await transportLinks.evaluateAll(links => links.map(link => link.getAttribute("href")));
  await createRequest(firstTraveller,false,["transport"],{origin:"Kathmandu",anchors:{transport:"Pokhara"}});
  await expectMatching(firstTraveller,"transport","No eligible providers found","Pokhara");
  await carrier.reload();
  expect(await transportLinks.evaluateAll(links => links.map(link => link.getAttribute("href")))).toEqual(before);
});

test("geographic demo records survive an application and PostgreSQL restart", async ({ browser }) => {
  test.skip(process.env.GHUMIOO_GEO_DEMO_RESTART !== "true","Run after restarting the geographic demo and PostgreSQL.");
  const saved = JSON.parse(await readFile(geographicState,"utf8")) as Record<"trip"|"offer"|"inbox"|"stale",string>;
  const traveller = await login(browser,"traveller",true);
  const account = traveller.getByRole("navigation",{name:"My account",exact:true});
  await account.locator("summary").tap();
  await openLink(traveller,account.getByRole("link",{name:"My travel requests",exact:true}));
  await openLink(traveller,traveller.getByRole("link",{name:"View request",exact:true})
    .and(traveller.locator(`[href="${new URL(saved.trip).pathname}"]`)));
  await expect(matchingRegion(traveller)).toContainText("Offers received");
  await openLink(traveller,traveller.getByRole("link",{name:"Compare offers",exact:true}));
  await openLink(traveller,traveller.getByRole("link",{name:/View offer for Offer /}));
  await expect(traveller).toHaveURL(saved.offer);
  await expect(traveller.getByRole("button",{name:/Remove from shortlist/})).toBeVisible();
  await traveller.setViewportSize({width:320,height:568});
  await expect(traveller.getByRole("link",{name:"Search Ghumioo",exact:true})).toBeVisible();
  await expect(traveller.getByRole("combobox",{name:"Search Ghumioo",exact:true})).toBeHidden();
  const supplier = await login(browser,"transport");
  await openLink(supplier,supplier.getByRole("link",{name:/Supplier workspaces/}));
  await openLink(supplier,supplier.getByRole("link",{name:`Open workspace for ${profiles.transport!.name}`}));
  await workspaceLink(supplier,"Notifications");
  await expect(supplier).toHaveURL(saved.inbox);
  await expect(supplier.getByText("Opportunity closed",{exact:true}).first()).toBeVisible();
  expect((await supplier.request.get(saved.stale)).status()).toBe(404);
  const operator = await login(browser,"operator");
  await openLink(operator,operator.getByRole("link",{name:"Platform operations",exact:true}));
  await openLink(operator,operator.getByRole("link",{name:"Geographic matching",exact:true}));
  await expect(operator.getByRole("link",{name:/View match run details for Transport/}).first()).toBeVisible();
  const repeat = await login(browser,"other-traveller");
  await createRequest(repeat,false,["hotel"],{origin:null,anchors:{hotel:"Pokhara"}});
  await expectMatching(repeat,"hotel","Suppliers notified","Pokhara");
});

const automaticState = ".local-demo/browser-verification-5c2r2";
const unsupportedCondition = "A scenic detour fee is payable separately.";

async function openAutomaticQuote(supplier: Page, service: "transport" | "bus", request: string) {
  await supplier.bringToFront();
  await openLink(supplier,supplier.getByRole("link",{name:/Supplier workspaces/}));
  await openLink(supplier,supplier.getByRole("link",{name:`Open workspace for ${profiles.transport!.name}`}));
  await workspaceLink(supplier,"Notifications");
  const notice = supplier.getByRole("listitem").filter({has:supplier.getByRole("link",{name:"Open opportunity",exact:true})}).first();
  await expect(notice.getByText("New travel opportunity",{exact:true})).toBeVisible();
  const hidden = [requestIdOf(request),profiles.traveller!.name,profiles.traveller!.email,"55,000","distance_metres"];
  await expectPrivate(supplier,supplier.url(),hidden);
  await openLink(supplier,notice.getByRole("link",{name:"Open opportunity",exact:true}));
  await expect(supplier.getByRole("heading",{name:categoryNames[service],exact:true})).toBeVisible();
  const opportunity = supplier.url();
  await expectPrivate(supplier,opportunity,hidden);
  await openLink(supplier,supplier.getByRole("link",{name:"Open quotation",exact:true}));
  await expect(supplier.getByRole("heading",{name:"Quotation",exact:true})).toBeVisible();
  return {opportunity,quoteUrl:supplier.url()};
}

async function openInternalQuote(operator: Page, request: string, service: "transport" | "bus" | "hotel" | "tour", version: number, publication: "published" | "held", evidence?: string, supplierKey = "transport") {
  await operator.bringToFront();
  await operator.goto(origin + "/account");
  await openLink(operator,operator.getByRole("link",{name:"Platform operations",exact:true}));
  await openLink(operator,operator.getByRole("link",{name:"Quotation management",exact:true}));
  await expect(operator.getByRole("heading",{name:"Quotation management"})).toBeVisible();
  await operator.getByLabel("Request reference").fill(requestIdOf(request).slice(0,8));
  await operator.getByLabel("Service category").selectOption(serviceIds[service]);
  await operator.getByLabel("Quotation status").selectOption("submitted");
  await operator.getByLabel("Publication status").selectOption(publication);
  await operator.getByRole("button",{name:"Apply filters"}).click();
  const link = operator.getByRole("link",{name:new RegExp(`Open quotation for ${categoryNames[service]} from ${profiles[supplierKey]!.name}, .* version ${version}$`)});
  await expect(link).toHaveCount(1);
  if (evidence) await capture(operator,evidence);
  await openLink(operator,link);
  await expect(operator.getByRole("heading",{name:"Internal quotation",exact:true})).toBeVisible();
  await expect(operator.getByText(profiles[supplierKey]!.name,{exact:true})).toBeVisible();
  return operator.url();
}

async function customerOfferFromProfile(traveller: Page, request: string, version: number) {
  await traveller.bringToFront();
  await traveller.goto(origin + "/account");
  const navigation = traveller.getByRole("navigation",{name:"My account"});
  const requests = navigation.getByRole("link",{name:"My travel requests",exact:true});
  if (!await requests.isVisible()) await navigation.locator("summary").click();
  await openLink(traveller,requests);
  const detail = traveller.locator(`a[href="${new URL(request).pathname}"]`).first();
  await openLink(traveller,detail);
  await openLink(traveller,traveller.getByRole("link",{name:"Compare offers",exact:true}));
  await expect(traveller.getByRole("heading",{name:"1 current offer",exact:true})).toBeVisible();
  const view = traveller.getByRole("link",{name:/(View offer|Review updated offer) for Offer /});
  const path = new RegExp(`/${version}$`);
  await expect(async () => {
    if (path.test(traveller.url())) return;
    await view.focus({timeout:5_000});
    await expect(view).toBeFocused({timeout:5_000});
    await view.press("Enter",{timeout:5_000});
    await expect(traveller).toHaveURL(path,{timeout:5_000});
  }).toPass({timeout:30_000});
  await expect(traveller.getByRole("button",{name:/Shortlist offer|Remove from shortlist/})).toBeVisible();
  return traveller.url();
}

async function withoutInternalAccess(page: Page, url: string, internal: string[]) {
  for (const headers of [undefined,{RSC:"1"}]) {
    const response = await page.request.get(url,{headers});
    const body = await response.text();
    expect(response.status() === 404 || body.includes("NEXT_HTTP_ERROR_FALLBACK;404")).toBe(true);
    for (const value of internal) expect(body).not.toContain(value);
  }
}

test("automatic Transport submission publishes anonymously and saves a private preference", async ({browser}) => {
  test.skip(process.env.GHUMIOO_AUTO_QUOTE_DEMO !== "true","Run against the default persistent demo.");
  test.setTimeout(480_000);
  const traveller = await login(browser,"traveller");
  const supplier = await login(browser,"transport",true);
  const operator = await login(browser,"operator");
  const request = await createRequest(traveller,false,["transport"],{origin:"Kathmandu",anchors:{transport:"Kathmandu"}});
  await expectMatching(traveller,"transport","Suppliers notified","Kathmandu");
  const {opportunity,quoteUrl} = await openAutomaticQuote(supplier,"transport",request);
  await quote(supplier,"transport","11200.25");
  await expect(supplier.getByText("Submitted and available to customer",{exact:true})).toBeVisible();
  const offer = await customerOfferFromProfile(traveller,request,1);
  const internal = await openInternalQuote(operator,request,"transport",1,"published","automatic-staff-queue");
  await expect(operator.getByText("Published · Automatic decision",{exact:true})).toBeVisible();
  const forbidden = [requestIdOf(internal),profiles.transport!.name,profiles.transport!.email,requestIdOf(opportunity),"source_quotation_id","submission_auth_generation"];
  await expectPrivate(traveller,request + "/quotations",forbidden);
  await expectPrivate(traveller,offer,forbidden);
  await withoutInternalAccess(traveller,internal,[profiles.transport!.name,"Internal submission"]);
  await withoutInternalAccess(supplier,internal,["Internal submission"]);
  await expectPrivate(supplier,quoteUrl,[profiles.traveller!.name,profiles.traveller!.email,"55,000",requestIdOf(request)]);
  await traveller.bringToFront();
  const action = Promise.withResolvers<{body:string; cacheControl:string | undefined}>();
  await traveller.route(offer,async route => {
    if (route.request().method() !== "POST" || !route.request().headers()["next-action"]) return route.continue();
    const response = await route.fetch();
    action.resolve({body:await response.text(),cacheControl:response.headers()["cache-control"]});
    await route.fulfill({response});
  });
  await traveller.getByRole("button",{name:/Shortlist offer/}).click();
  await expect(traveller.getByRole("button",{name:/Remove from shortlist/})).toBeVisible();
  const saved = await action.promise;
  await traveller.unroute(offer);
  expect(saved.cacheControl).toContain("no-store");
  for (const value of forbidden) expect(saved.body).not.toContain(value);
  await capture(traveller,"automatic-customer-offer");
  await writeFile(automaticState + "-transport.json",JSON.stringify({request,quoteUrl,offer}),{mode:0o600});
});

test("automatic Transport revision supersedes the earlier offer and routes unsafe terms to staff", async ({browser}) => {
  test.skip(process.env.GHUMIOO_AUTO_QUOTE_DEMO !== "true","Run after the automatic Transport submission.");
  test.setTimeout(480_000);
  const {request,quoteUrl,offer} = JSON.parse(await readFile(automaticState + "-transport.json","utf8"));
  const traveller = await login(browser,"traveller");
  const supplier = await login(browser,"transport",true);
  const operator = await login(browser,"operator");
  await supplier.bringToFront();
  await openLink(supplier,supplier.getByRole("link",{name:/Supplier workspaces/}));
  await openLink(supplier,supplier.getByRole("link",{name:`Open workspace for ${profiles.transport!.name}`}));
  await workspaceLink(supplier,"Quotations");
  await openLink(supplier,supplier.locator(`a[href="${new URL(quoteUrl).pathname}"]`));
  const revise = supplier.getByRole("button",{name:"Create revision draft"});
  if (!await supplier.getByText("Version 2",{exact:true}).isVisible()) {
    if (await revise.isVisible()) await revise.tap();
    await quote(supplier,"transport","12200.25",false,2);
  }
  const revised = await customerOfferFromProfile(traveller,request,2);
  expect(revised.replace(/\/2$/,"/1")).toBe(offer);
  await expect(traveller.getByText("NPR 12,200.25",{exact:true}).first()).toBeVisible();
  const stale = await traveller.request.get(offer);
  expect(await stale.text()).not.toContain("NPR 11,200.25");
  await supplier.bringToFront();
  await revise.tap();
  await quote(supplier,"transport","15200.25",false,3,unsupportedCondition);
  await expect(supplier.getByText("Submitted and under review",{exact:true})).toBeVisible();
  await traveller.bringToFront();
  await openLink(traveller,traveller.getByRole("link",{name:"Back to comparison",exact:true}));
  await expect(traveller.getByRole("heading",{name:"0 current offers",exact:true})).toBeVisible();
  const closed = await traveller.request.get(revised);
  expect(await closed.text()).not.toContain("NPR 12,200.25");
  const internal = await openInternalQuote(operator,request,"transport",3,"held");
  await expect(operator.getByText(unsupportedCondition,{exact:true})).toBeVisible();
  await expect(operator.getByText("Terms outside the approved disclosure policy",{exact:true})).toBeVisible();
  await expect(operator.getByRole("link",{name:/Version 2 · Superseded/})).toBeVisible();
  await expect(operator.getByRole("button",{name:"Release anonymous offer"})).toHaveCount(0);
  await capture(operator,"automatic-internal-held");
  await expectPrivate(traveller,request + "/quotations",[requestIdOf(internal),unsupportedCondition,profiles.transport!.name,profiles.transport!.email,"15,200.25"]);
  await withoutInternalAccess(traveller,internal,[unsupportedCondition,profiles.transport!.name]);
  await withoutInternalAccess(supplier,internal,[unsupportedCondition,"Internal submission"]);
  await writeFile(automaticState + "-held.json",JSON.stringify({request,internal,revised}),{mode:0o600});
});

test("automatic Bus Rentals notification and publication use the ordinary demo", async ({browser}) => {
  test.skip(process.env.GHUMIOO_AUTO_QUOTE_DEMO !== "true","Run against the default persistent demo.");
  const traveller = await login(browser,"traveller");
  const supplier = await login(browser,"transport",true);
  const request = await createRequest(traveller,false,["bus"],{origin:"Kathmandu",anchors:{bus:"Kathmandu"}});
  await expectMatching(traveller,"bus","Suppliers notified","Kathmandu");
  await openAutomaticQuote(supplier,"bus",request);
  await quote(supplier,"bus","8600");
  await expect(supplier.getByText("Submitted and available to customer",{exact:true})).toBeVisible();
  await capture(supplier,"automatic-supplier-history");
  const offer = await customerOfferFromProfile(traveller,request,1);
  await expect(traveller.getByText("NPR 8,600.00",{exact:true}).first()).toBeVisible();
  await traveller.getByRole("button",{name:/Shortlist offer/}).click();
  await expect(traveller.getByRole("button",{name:/Remove from shortlist/})).toBeVisible();
  await writeFile(automaticState + "-bus.json",JSON.stringify({request,offer}),{mode:0o600});
});

test("automatic offers, private preferences and held decisions survive an app and PostgreSQL restart", async ({browser}) => {
  test.skip(process.env.GHUMIOO_AUTO_QUOTE_DEMO_RESTART !== "true","Run after restarting the app and PostgreSQL.");
  const bus = JSON.parse(await readFile(automaticState + "-bus.json","utf8"));
  const held = JSON.parse(await readFile(automaticState + "-held.json","utf8"));
  const traveller = await login(browser,"traveller",true);
  const operator = await login(browser,"operator");
  expect(await customerOfferFromProfile(traveller,bus.request,1)).toBe(bus.offer);
  await expect(traveller.getByRole("button",{name:/Remove from shortlist/})).toBeVisible();
  await expectPrivate(traveller,bus.offer,[profiles.transport!.name,profiles.transport!.email]);
  await traveller.goto(held.request + "/quotations");
  await expect(traveller.getByRole("heading",{name:"0 current offers",exact:true})).toBeVisible();
  expect(await openInternalQuote(operator,held.request,"transport",3,"held")).toBe(held.internal);
  await expect(operator.getByText(unsupportedCondition,{exact:true})).toBeVisible();
});

const hotelState = ".local-demo/browser-verification-5c2r3";
const privateHotelTerm = "Confirm the reservation with Demo Lakeside Hotel before arrival.";
const hotelSuppliers = ["hotel-lakeside","hotel-foothills"] as const;

async function hotelOpportunity(supplier: Page, key: string, request: string) {
  await openLink(supplier,supplier.getByRole("link",{name:/Supplier workspaces/}));
  await openLink(supplier,supplier.getByRole("link",{name:`Open workspace for ${profiles[key]!.name}`}));
  await workspaceLink(supplier,"Notifications");
  const notice = supplier.getByRole("listitem").filter({has:supplier.getByRole("link",{name:"Open opportunity",exact:true})}).first();
  await expect(notice.getByText("New travel opportunity",{exact:true})).toBeVisible();
  await expectPrivate(supplier,supplier.url(),[requestIdOf(request),profiles.traveller!.email,"55,000"]);
  await openLink(supplier,notice.getByRole("link",{name:"Open opportunity",exact:true}));
  await expect(supplier.getByRole("heading",{name:"Hotels & Stays",exact:true})).toBeVisible();
  await expect(supplier.getByText("Overnight stay location",{exact:true})).toBeVisible();
  const opportunity = supplier.url();
  await openLink(supplier,supplier.getByRole("link",{name:"Open quotation",exact:true}));
  return {opportunity,quote:supplier.url()};
}

async function setHotelQuote(page: Page, rate: string, version: number, options: {fees?:boolean; term?:string; inspect?:boolean; children?:string} = {}) {
  const start = page.getByRole("button",{name:"Create quotation draft"});
  if (await start.isVisible()) await start.click();
  await expect(page.getByRole("button",{name:"Review quotation",exact:true})).toBeEnabled();
  await page.getByLabel("Room type").selectOption("Twin");
  await page.getByLabel("Guests per room").fill("2");
  await page.getByLabel("Maximum adults per room").fill("2");
  await page.getByLabel("Maximum children per room").fill(options.children ?? "0");
  await page.getByLabel("Nights",{exact:true}).fill("3");
  await page.getByLabel("Meal plan").selectOption("Breakfast");
  await page.getByRole("combobox",{name:/^Amenity/}).selectOption("Wi-Fi");
  const checkIn = page.getByLabel("Check-in date",{exact:true});
  if (await checkIn.isVisible()) await checkIn.fill((await checkIn.getAttribute("min"))!);
  await page.getByLabel("Room rate per night (NPR)").fill(rate);
  if (options.fees) {
    await page.getByLabel("Additional charge (NPR)").fill("100");
    await page.getByLabel("Additional charge type").selectOption("Service charge");
    await page.getByLabel("Additional charge unit").selectOption("Per room per night");
    await page.getByLabel("Mandatory tax treatment").selectOption("Charged separately");
    await page.getByLabel("Mandatory tax amount (NPR)").fill("50");
    await page.getByLabel("Mandatory tax unit").selectOption("Per night");
  }
  if (options.term) await page.getByLabel("Other material conditions").fill(options.term);
  await page.getByRole("checkbox",{name:/I confirm I can provide/}).check();
  if (options.inspect) {
    await page.getByRole("button",{name:"Save draft",exact:true}).click();
    await expect(page.getByText("Draft saved",{exact:false}).first()).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Room rate per night (NPR)")).toHaveValue(rate);
    await capture(page,"hotel-supplier-composer");
  }
  const heading = page.getByRole("heading",{name:"Review quotation",exact:true});
  await expect(async () => {
    if (await heading.isVisible()) return;
    const reopened = page.getByRole("link",{name:"Open saved review",exact:true});
    if (await reopened.isVisible()) await openLink(page,reopened);
    else await page.getByRole("button",{name:"Review quotation",exact:true}).click({timeout:5_000});
    await expect(heading).toBeVisible({timeout:7_000});
  }).toPass({timeout:35_000});
  if (options.inspect) {
    await expect(page.getByText("NPR 15,750.00",{exact:true}).first()).toBeVisible();
    await capture(page,"hotel-supplier-review");
  }
  await submit(page).click();
  await expect(page.getByText(`Version ${version}`,{exact:true})).toBeVisible();
  await expect(page.getByText(options.term ? "Submitted and under review" : "Submitted and available to customer",{exact:true})).toBeVisible();
}

async function compareHotel(page: Page, request: string, count: number) {
  await page.bringToFront();
  if (page.url() !== origin + "/account") await page.goto(origin + "/account");
  const navigation = page.getByRole("navigation",{name:"My account"});
  const requests = navigation.getByRole("link",{name:"My travel requests",exact:true});
  await openLink(page, requests, async () => {
    if (!await requests.isVisible()) await navigation.locator("summary").click();
  });
  await openLink(page,page.locator(`a[href="${new URL(request).pathname}"]`).first());
  await openLink(page,page.getByRole("link",{name:"Compare offers",exact:true}));
  await expect(page.getByRole("heading",{name:`${count} current ${count === 1 ? "offer" : "offers"}`,exact:true})).toBeVisible();
}

async function chooseHotelOffer(page: Page, total: string, version: number, save = false, forbidden: string[] = []) {
  const offer = offerRegion(page,"hotel").getByRole("listitem").filter({has:page.getByText(total,{exact:true})});
  const view = offer.getByRole("link",{name:/(View offer|Review updated offer) for Offer /});
  const offerPath = new RegExp(`/${version}$`);
  await expect(async () => {
    if (offerPath.test(page.url())) return;
    await view.focus({timeout:5_000});
    await expect(view).toBeFocused({timeout:5_000});
    await view.press("Enter",{timeout:5_000});
    await expect(page).toHaveURL(offerPath,{timeout:5_000});
  }).toPass({timeout:30_000});
  if (save) {
    const target = page.url();
    const responseBody = Promise.withResolvers<string>();
    if (forbidden.length) await page.route(target, async route => {
      if (route.request().method() !== "POST" || !route.request().headers()["next-action"]) return route.continue();
      const response = await route.fetch();
      expect(response.headers()["cache-control"]).toContain("no-store");
      responseBody.resolve(await response.text());
      await route.fulfill({response});
    });
    await page.getByRole("button",{name:/Shortlist offer/}).click();
    await expect(page.getByRole("button",{name:/Remove from shortlist/})).toBeVisible();
    if (forbidden.length) {
      const body = await responseBody.promise;
      await page.unroute(target);
      for (const value of forbidden) expect(body).not.toContain(value);
    }
  }
  return page.url();
}

test("hotel-only demo publishes two anonymous room-night offers and saves a preference", async ({browser}) => {
  test.skip(process.env.GHUMIOO_HOTEL_DEMO !== "true","Run with the default persistent hotel demo.");
  test.setTimeout(480_000);
  const traveller = await login(browser,"traveller");
  const lakeside = await login(browser,hotelSuppliers[0],true);
  const foothills = await login(browser,hotelSuppliers[1]);
  const operator = await login(browser,"operator");
  const file = hotelState+"-pending.json";
  const request: string = process.env.GHUMIOO_HOTEL_DEMO_RESUME === "true" ? JSON.parse(await readFile(file,"utf8")).request
    : await createRequest(traveller,true,["hotel"],{origin:null,anchors:{hotel:"Pokhara"}});
  await writeFile(file,JSON.stringify({request}),{mode:0o600});
  if (process.env.GHUMIOO_HOTEL_DEMO_RESUME === "true") {
    await traveller.bringToFront();
    await traveller.goto(request);
  }
  await expectMatching(traveller,"hotel",process.env.GHUMIOO_HOTEL_DEMO_RESUME === "true" ? "Offers received" : "Suppliers notified","Pokhara");
  const first = await hotelOpportunity(lakeside,hotelSuppliers[0],request);
  if (!await lakeside.getByText("Version 1",{exact:true}).isVisible()) await setHotelQuote(lakeside,"2500",1,{fees:true,inspect:true});
  const second = await hotelOpportunity(foothills,hotelSuppliers[1],request);
  expect((await foothills.request.get(first.opportunity)).status()).toBe(404);
  if (!await foothills.getByText("Version 1",{exact:true}).isVisible()) await setHotelQuote(foothills,"2600",1);
  await compareHotel(traveller,request,2);
  const hidden = [...hotelSuppliers.flatMap(key => [profiles[key]!.name,profiles[key]!.email]),requestIdOf(first.opportunity),requestIdOf(second.opportunity)];
  await expectPrivate(traveller,traveller.url(),hidden);
  await capture(traveller,"hotel-customer-comparison");
  const offer = await chooseHotelOffer(traveller,"NPR 15,750.00",1,true);
  await expect(traveller.getByText("NPR 15,000.00",{exact:true})).toBeVisible();
  await expect(traveller.getByText("NPR 600.00",{exact:true})).toBeVisible();
  await expect(traveller.getByText("NPR 150.00",{exact:true})).toBeVisible();
  await expect(traveller.getByText("Free cancellation until 48 hours before check-in",{exact:true})).toBeVisible();
  await capture(traveller,"hotel-customer-details");
  const internal = await openInternalQuote(operator,request,"hotel",1,"published",undefined,hotelSuppliers[0]);
  await expect(operator.getByRole("heading",{name:"Anonymous preview"})).toBeVisible();
  await expectPrivate(traveller,offer,[...hidden,requestIdOf(internal)]);
  await withoutInternalAccess(traveller,internal,[profiles[hotelSuppliers[0]]!.name,"Internal submission"]);
  await writeFile(hotelState+"-only.json",JSON.stringify({request,offer,quote:first.quote}),{mode:0o600});
});

test("combined demo publishes independent transport and hotel service lines", async ({browser}) => {
  test.skip(process.env.GHUMIOO_HOTEL_DEMO !== "true","Run with the default persistent hotel demo.");
  test.setTimeout(480_000);
  const traveller = await login(browser,"other-traveller");
  const carrier = await login(browser,"transport",true);
  const lodge = await login(browser,hotelSuppliers[0]);
  const request = await createRequest(traveller,false,["transport","hotel"],{origin:"Kathmandu",anchors:{transport:"Kathmandu",hotel:"Pokhara"}});
  await expectMatching(traveller,"transport","Suppliers notified","Kathmandu");
  await expectMatching(traveller,"hotel","Suppliers notified","Pokhara");
  const ride = await openAutomaticQuote(carrier,"transport",request);
  await quote(carrier,"transport","11000");
  const hotel = await hotelOpportunity(lodge,hotelSuppliers[0],request);
  expect((await carrier.request.get(hotel.opportunity)).status()).toBe(404);
  expect((await lodge.request.get(ride.opportunity)).status()).toBe(404);
  await setHotelQuote(lodge,"2700",1);
  await compareHotel(traveller,request,2);
  await offerRegion(traveller,"transport").getByRole("button",{name:/Shortlist offer/}).click();
  await expect(offerRegion(traveller,"transport").getByText("Shortlisted for your trip",{exact:true})).toBeVisible();
  await offerRegion(traveller,"hotel").getByRole("button",{name:/Shortlist offer/}).click();
  await expect(offerRegion(traveller,"hotel").getByText("Shortlisted for your trip",{exact:true})).toBeVisible();
  await expect(offerRegion(traveller,"transport").getByText("Shortlisted for your trip",{exact:true})).toBeVisible();
  await capture(traveller,"hotel-combined-preferences");
  await writeFile(hotelState+"-combined.json",JSON.stringify({request}),{mode:0o600});
});

test("hotel revision and unsafe version keep older offers unavailable", async ({browser}) => {
  test.skip(process.env.GHUMIOO_HOTEL_DEMO !== "true","Run after the hotel-only scenario.");
  test.setTimeout(480_000);
  const {request,offer,quote:quoteUrl} = JSON.parse(await readFile(hotelState+"-only.json","utf8"));
  const traveller = await login(browser,"traveller");
  const lodge = await login(browser,hotelSuppliers[0],true);
  const operator = await login(browser,"operator");
  await openLink(lodge,lodge.getByRole("link",{name:/Supplier workspaces/}));
  await openLink(lodge,lodge.getByRole("link",{name:`Open workspace for ${profiles[hotelSuppliers[0]]!.name}`}));
  await workspaceLink(lodge,"Quotations");
  await openLink(lodge,lodge.locator(`a[href="${new URL(quoteUrl).pathname}"]`));
  const revise = lodge.getByRole("button",{name:"Create revision draft"});
  if (!await lodge.getByText("Version 2",{exact:true}).isVisible()) {
    if (await revise.isVisible()) await revise.tap();
    await setHotelQuote(lodge,"2800",2,{fees:true});
  }
  await compareHotel(traveller,request,2);
  await expect(traveller.getByText(/A revised offer is available/)).toBeVisible();
  const revised = await chooseHotelOffer(traveller,"NPR 17,550.00",2,true,
    [...hotelSuppliers.flatMap(key => [profiles[key]!.name,profiles[key]!.email]),"source_quotation_id",privateHotelTerm]);
  expect(revised.replace(/\/2$/,"/1")).toBe(offer);
  expect(await (await traveller.request.get(offer)).text()).not.toContain("NPR 15,750.00");
  await lodge.bringToFront();
  await revise.tap();
  await setHotelQuote(lodge,"2900",3,{fees:true,term:privateHotelTerm});
  await compareHotel(traveller,request,1);
  expect(await (await traveller.request.get(revised)).text()).not.toContain("NPR 17,550.00");
  const internal = await openInternalQuote(operator,request,"hotel",3,"held",undefined,hotelSuppliers[0]);
  await expect(operator.getByText(privateHotelTerm,{exact:true})).toBeVisible();
  await expect(operator.getByRole("link",{name:/Version 2 · Superseded/})).toBeVisible();
  await expect(operator.getByRole("button",{name:"Release anonymous offer"})).toHaveCount(0);
  await capture(operator,"hotel-staff-held");
  await expectPrivate(traveller,request+"/quotations",[privateHotelTerm,profiles[hotelSuppliers[0]]!.name,requestIdOf(internal),"NPR 18,150.00"]);
  await withoutInternalAccess(traveller,internal,[privateHotelTerm]);
  await openInternalQuote(operator,request,"hotel",1,"published",undefined,hotelSuppliers[1]);
  await expect(operator.getByRole("heading",{name:"Anonymous preview"})).toBeVisible();
  await writeFile(hotelState+"-held.json",JSON.stringify({request,internal,revised}),{mode:0o600});
});

test("hotel matching, offers and decisions survive an app and PostgreSQL restart", async ({browser}) => {
  test.skip(process.env.GHUMIOO_HOTEL_DEMO_RESTART !== "true","Run after restarting the demo and PostgreSQL.");
  const combined = JSON.parse(await readFile(hotelState+"-combined.json","utf8"));
  const held = JSON.parse(await readFile(hotelState+"-held.json","utf8"));
  const traveller = await login(browser,"other-traveller",true);
  const owner = await login(browser,"traveller");
  const operator = await login(browser,"operator");
  await compareHotel(traveller,combined.request,2);
  for (const category of ["hotel","transport"] as const) {
    await expect(offerRegion(traveller,category).getByText("Shortlisted for your trip",{exact:true})).toBeVisible();
  }
  await openLink(traveller,traveller.getByRole("link",{name:"Back to travel request",exact:true}));
  await expectMatching(traveller,"hotel","Offers received","Pokhara");
  await expectMatching(traveller,"transport","Offers received","Kathmandu");
  await compareHotel(owner,held.request,1);
  expect(await openInternalQuote(operator,held.request,"hotel",3,"held",undefined,hotelSuppliers[0])).toBe(held.internal);
  await expect(operator.getByText(privateHotelTerm,{exact:true})).toBeVisible();
});

const consumerState = process.env.GHUMIOO_CONSUMER_STATE ?? ".local-demo/browser-verification-5c2r4";
const unsafeTour = "Meet inside the office of Demo Pokhara Experiences.";
const closedConsumerCategories = [
  "self-drive-cars", "bike-scooter-rentals", "adventure", "wildlife", "attraction-tickets", "club-tickets",
  "mela-tickets", "event-tickets", "swimming-pools", "spa-wellness",
];

async function inspectShortlistAction(page: Page, remove: boolean, forbidden: string[]) {
  const target = page.url();
  const response = page.waitForResponse(result => result.url() === target && result.request().method() === "POST" &&
    Boolean(result.request().headers()["next-action"]), {timeout:45_000});
  const actionButton = page.getByRole("button",{name:remove ? /^Remove from shortlist/ : /^Shortlist offer/});
  if (await page.evaluate(() => navigator.maxTouchPoints > 0)) await actionButton.tap();
  else await actionButton.click();
  const action = await response;
  expect(action.headers()["cache-control"]).toContain("no-store");
  const body = await action.text();
  for (const value of forbidden) expect(body).not.toContain(value);
  await expect(page.getByRole("button",{name:remove ? /^Shortlist offer/ : /^Remove from shortlist/})).toBeVisible();
  return body;
}

async function openTourFromNotice(guide: Page, request: string) {
  const key = "experiences";
  await openLink(guide,guide.getByRole("link",{name:/Supplier workspaces/}));
  await openLink(guide,guide.getByRole("link",{name:`Open workspace for ${profiles[key]!.name}`}));
  await workspaceLink(guide,"Notifications");
  const hidden = [requestIdOf(request),profiles.traveller!.name,profiles.traveller!.email,"55,000"];
  await expectPrivate(guide,guide.url(),hidden);
  const notice = guide.getByRole("link",{name:"Open opportunity",exact:true}).first();
  await openLink(guide,notice);
  await expect(guide.getByRole("heading",{name:"Tours & Experiences",exact:true})).toBeVisible();
  await expect(guide.getByText("Tour meeting location",{exact:true})).toBeVisible();
  const opportunity = guide.url();
  await expectPrivate(guide,opportunity,hidden);
  await openLink(guide,guide.getByRole("link",{name:"Open quotation",exact:true}));
  return {opportunity,quote:guide.url()};
}

async function submitTour(guide: Page, rate: string, version: number, basis: "Per group" | "Per person", unsafe = false, evidence = false) {
  const draft = guide.getByRole("button",{name:"Create quotation draft"});
  if (await draft.isVisible()) await draft.click();
  const review = guide.getByRole("button",{name:"Review quotation",exact:true});
  await expect(review).toBeEnabled();
  await guide.getByLabel("Experience type").selectOption("Guided sightseeing");
  await guide.getByLabel("Duration (hours)").fill("4");
  await guide.getByLabel("Group arrangement").selectOption("Private group");
  await guide.getByRole("combobox",{name:"Guide",exact:true}).selectOption("Included");
  await guide.getByLabel("Maximum participants").fill("6");
  await guide.getByLabel("Unit price (NPR)").fill(rate);
  await guide.getByLabel("Tour price basis").selectOption(basis);
  await guide.getByLabel("Entry ticket").selectOption("Excluded");
  await guide.getByLabel("Mandatory fee type").selectOption("Entry fee");
  await guide.getByLabel("Mandatory fee unit").selectOption("Per person");
  await guide.getByLabel("Additional charge (NPR)").fill("100");
  await guide.getByRole("checkbox",{name:/I confirm I can provide/}).check();
  if (unsafe) await guide.getByLabel("Other material conditions").fill(unsafeTour);
  if (evidence) {
    await guide.getByRole("button",{name:"Save draft",exact:true}).click();
    await expect(guide.getByText("All changes saved",{exact:true})).toBeVisible();
    await capture(guide,"consumer-tour-composer");
  }
  const heading = guide.getByRole("heading",{name:"Review quotation",exact:true});
  await expect(async () => {
    if (await heading.isVisible()) return;
    const saved = guide.getByRole("link",{name:"Open saved review",exact:true});
    if (await saved.isVisible()) await openLink(guide,saved);
    else await review.click({timeout:5_000});
    await expect(heading).toBeVisible({timeout:6_000});
  }).toPass({timeout:34_000});
  await submit(guide).click();
  await expect(guide.getByText(`Version ${version}`,{exact:true})).toBeVisible();
  await expect(guide.getByText(unsafe ? "Submitted and under review" : "Submitted and available to customer",{exact:true})).toBeVisible();
}

test("consumer quote discovery links only four categories and preselects each service", async ({browser}) => {
  test.skip(process.env.GHUMIOO_CONSUMER_DEMO !== "true","Run against the persistent default demo.");
  test.setTimeout(540_000);
  const traveller = await login(browser,"other-traveller");
  await traveller.goto(origin);
  await expect(traveller.getByRole("region",{name:"Get custom travel quotes",exact:true})).toBeVisible();
  await capture(traveller,"consumer-home", "section[aria-labelledby=quotation-title]");
  const banners = [["hotel","Request hotel quotes"],["transport","Request transport quotes"],["bus","Get bus rental quotes"],["tour","Request custom tour quotes"]] as const;
  for (const [service,label] of banners) {
    await traveller.goto(origin+"/categories/"+serviceIds[service]);
    const link = traveller.getByRole("link",{name:label,exact:true}).last();
    await expect(link).toBeVisible();
    await capture(traveller,`consumer-banner-${service}`,"section[aria-labelledby=category-quote-title]");
    await openLink(traveller,link);
    await expect(traveller).toHaveURL(new RegExp(`service=${serviceIds[service]}`));
    await expect(traveller.getByRole("heading",{name:"Start a private trip plan",exact:true})).toBeVisible();
    await traveller.getByRole("button",{name:"Create private draft",exact:true}).click();
    await expect(traveller.getByRole("button",{name:categoryNames[service],exact:true})).toHaveAttribute("aria-pressed","true");
    for (const excluded of ["Self-drive Cars","Wildlife","Adventure","Attraction Tickets"]) {
      await expect(traveller.getByRole("button",{name:excluded,exact:true})).toHaveCount(0);
    }
  }
  await traveller.goto(origin+"/categories/self-drive-cars");
  await expect(traveller.getByRole("link",{name:/Request.*quotes/})).toHaveCount(0);
});

test("consumer deep links and browser saves enforce the same quotation boundary", async ({browser}) => {
  test.skip(process.env.GHUMIOO_CONSUMER_DEMO !== "true","Run against the persistent default demo.");
  const traveller = await login(browser,"other-traveller",true);
  await traveller.goto(origin+"/account/travel-requests/new?plan=1&service=self-drive-cars");
  await traveller.getByRole("button",{name:"Create private draft",exact:true}).tap();
  await expect(traveller).toHaveURL(/\/edit$/);
  await expect(traveller.getByRole("button",{pressed:true})).toHaveCount(0);
  const editor = traveller.url();
  await traveller.getByRole("button",{name:"Hotels & Stays",exact:true}).tap();
  for (const excluded of closedConsumerCategories) {
    let inspected = false;
    await traveller.route(editor, async route => {
      const request = route.request();
      if (request.method() !== "POST" || !request.headers()["next-action"]) return route.continue();
      const data = request.postData();
      expect(data).toContain('"category":"hotels-stays"');
      const response = await route.fetch({postData:data!.replace('"category":"hotels-stays"',`"category":"${excluded}"`)});
      expect(response.headers()["cache-control"]).toContain("no-store");
      inspected = true;
      await route.fulfill({response});
    });
    await traveller.getByRole("button",{name:"Save and continue",exact:true}).tap();
    const scopeError = traveller.getByRole("alert").filter({hasText:"for a custom quote."});
    await expect(scopeError).toBeFocused();
    expect(inspected).toBe(true);
    await traveller.unroute(editor);
  }
  await traveller.getByRole("button",{name:"Save and continue",exact:true}).tap();
  await expect(traveller.getByRole("heading",{name:"Requirements",exact:true})).toBeFocused();
  await traveller.reload();
  await expect(traveller.locator("summary").getByText("Hotels & Stays",{exact:true})).toBeVisible();
});

test("consumer local tour publishes, revises and holds an identifying version", async ({browser}) => {
  test.skip(process.env.GHUMIOO_CONSUMER_DEMO !== "true","Run against the persistent default demo.");
  test.setTimeout(480_000);
  const traveller = await login(browser,"traveller");
  const guide = await login(browser,"experiences",true);
  const operator = await login(browser,"operator");
  const pending = consumerState+"-tour-pending.json";
  const existing = process.env.GHUMIOO_CONSUMER_TOUR_RESUME === "true"
    ? JSON.parse(await readFile(pending,"utf8")) as { request: string; opportunity: string; quote: string }
    : undefined;
  const request = existing?.request ?? await createRequest(traveller,false,["tour"],{origin:null,anchors:{tour:"Pokhara"}});
  if (existing) await traveller.goto(request);
  await expectMatching(traveller,"tour",existing ? "Offers received" : "Suppliers notified","Pokhara");
  const {opportunity,quote:quoteUrl} = existing ?? await openTourFromNotice(guide,request);
  if (!existing) {
    await writeFile(pending,JSON.stringify({request,opportunity,quote:quoteUrl}),{mode:0o600});
    await submitTour(guide,"4000",1,"Per group",false,true);
  }
  await compareHotel(traveller,request,1);
  await expect(offerRegion(traveller,"tour").getByText("NPR 4,300.00",{exact:true})).toBeVisible();
  const offer = await customerOfferFromProfile(traveller,request,1);
  await expect(traveller.getByText("NPR 300.00",{exact:true})).toBeVisible();
  await expect(traveller.getByText("Guided sightseeing with local stops",{exact:true})).toBeVisible();
  const forbidden = [profiles.experiences!.name,profiles.experiences!.email,requestIdOf(opportunity)];
  if (await traveller.getByRole("button",{name:/^Remove from shortlist/}).isVisible()) await inspectShortlistAction(traveller,true,forbidden);
  const body = await inspectShortlistAction(traveller,false,forbidden);
  await capture(traveller,"consumer-tour-offer");
  await expectPrivate(traveller,offer,forbidden);
  await guide.bringToFront();
  await guide.goto(quoteUrl);
  await guide.getByRole("button",{name:"Create revision draft"}).tap();
  await submitTour(guide,"4300",2,"Per group");
  await compareHotel(traveller,request,1);
  await expect(traveller.getByText(/revised offer is available/i)).toBeVisible();
  const revised = await customerOfferFromProfile(traveller,request,2);
  await expect(traveller.getByText("NPR 4,600.00",{exact:true}).first()).toBeVisible();
  expect(await (await traveller.request.get(offer)).text()).not.toContain("NPR 4,300.00");
  await guide.bringToFront();
  await guide.getByRole("button",{name:"Create revision draft"}).tap();
  await submitTour(guide,"4600",3,"Per group",true);
  await compareHotel(traveller,request,0);
  const internal = await openInternalQuote(operator,request,"tour",3,"held", "consumer-tour-staff","experiences");
  expect(body).not.toContain(requestIdOf(internal));
  await expect(operator.getByText(unsafeTour,{exact:true})).toBeVisible();
  await expectPrivate(traveller,request+"/quotations",[unsafeTour,profiles.experiences!.name,requestIdOf(internal)]);
  await withoutInternalAccess(traveller,internal,[unsafeTour]);
  await withoutInternalAccess(guide,internal,[unsafeTour]);
  expect(await (await traveller.request.get(revised)).text()).not.toContain("NPR 4,600.00");
  await traveller.goto(request);
  await expectMatching(traveller,"tour","Offers expired or unavailable","Pokhara");
  await writeFile(consumerState+"-held.json",JSON.stringify({request,internal}),{mode:0o600});
});

test("consumer combined journey publishes and shortlists each of the four services", async ({browser}) => {
  test.skip(process.env.GHUMIOO_CONSUMER_DEMO !== "true","Run against the persistent default demo.");
  test.setTimeout(540_000);
  const traveller = await login(browser,"traveller");
  const hotel = await login(browser,"hotel-foothills");
  const carrier = await login(browser,"transport",true);
  const guide = await login(browser,"experiences");
  const services = ["hotel","transport","bus","tour"] as const;
  const anchors = {hotel:"Pokhara",transport:"Kathmandu",bus:"Kathmandu",tour:"Pokhara"};
  const existing = process.env.GHUMIOO_CONSUMER_COMBINED_RESUME === "true"
    ? JSON.parse(await readFile(consumerState+"-combined-pending.json","utf8")).request as string
    : undefined;
  const request = await createRequest(traveller,false,[...services],{origin:"Kathmandu",anchors},true,existing);
  await writeFile(consumerState+"-combined-pending.json",JSON.stringify({request}),{mode:0o600});
  for (const service of services) await expectMatching(traveller,service,"Suppliers notified",anchors[service]);
  await capture(traveller,"consumer-progress");
  const stay = await hotelOpportunity(hotel,"hotel-foothills",request);
  await setHotelQuote(hotel,"2500",1);
  const tour = await openTourFromNotice(guide,request);
  expect((await hotel.request.get(tour.opportunity)).status()).toBe(404);
  expect((await guide.request.get(stay.opportunity)).status()).toBe(404);
  await submitTour(guide,"1600",1,"Per person");

  await openQuote(carrier,"transport","transport");
  await quote(carrier,"transport","11000");
  await carrier.bringToFront();
  await carrier.goto(origin + "/account");
  await openQuote(carrier,"transport","bus");
  await quote(carrier,"bus","8600");
  await compareHotel(traveller,request,4);
  for (const service of services) {
    const region = offerRegion(traveller,service);
    await region.getByRole("button",{name:/^Shortlist offer/}).click();
    await expect(region.getByRole("button",{name:/^Remove from shortlist/})).toBeVisible();
  }
  await expect(traveller.getByRole("button",{name:/^Remove from shortlist/})).toHaveCount(4);
  await capture(traveller,"consumer-four-service-comparison");
  await writeFile(consumerState+"-combined.json",JSON.stringify({request}),{mode:0o600});
});

test("consumer four-service preferences and tour decisions survive the app and PostgreSQL restart", async ({browser}) => {
  test.skip(process.env.GHUMIOO_CONSUMER_DEMO_RESTART !== "true","Run after restarting the demo and PostgreSQL.");
  const {request} = JSON.parse(await readFile(consumerState+"-combined.json","utf8"));
  const held = JSON.parse(await readFile(consumerState+"-held.json","utf8"));
  const traveller = await login(browser,"traveller",true);
  const operator = await login(browser,"operator");
  await traveller.goto(request);
  await expect(traveller.getByRole("heading",{name:"4 current offers",exact:true})).toBeVisible();
  await capture(traveller,"consumer-progress");
  await compareHotel(traveller,request,4);
  await expect(traveller.getByRole("button",{name:/^Remove from shortlist/})).toHaveCount(4);
  const tour = offerRegion(traveller,"tour");
  await expect(tour.getByText("NPR 5,100.00",{exact:true})).toBeVisible();
  await openLink(traveller,tour.getByRole("link",{name:/View offer for Offer /}));
  const offer = traveller.url();
  const forbidden = [profiles.experiences!.name,profiles.experiences!.email,unsafeTour,requestIdOf(held.internal)];
  await expectPrivate(traveller,offer,forbidden);
  await inspectShortlistAction(traveller,true,forbidden);
  await inspectShortlistAction(traveller,false,forbidden);
  await compareHotel(traveller,held.request,0);
  expect(await openInternalQuote(operator,held.request,"tour",3,"held",undefined,"experiences")).toBe(held.internal);
  await expect(operator.getByText(unsafeTour,{exact:true})).toBeVisible();
});

const acceptanceState = process.env.GHUMIOO_ACCEPTANCE_STATE ?? ".local-demo/browser-verification-5c3r";
const acceptanceOn = process.env.GHUMIOO_ACCEPTANCE_DEMO === "true";

function choiceCard(page: Page, service: Service) {
  return page.getByRole("article").filter({has:page.getByRole("heading",{name:categoryNames[service],exact:true})}).first();
}

async function reviewChoice(page: Page, request: string, service: Service, total?: string) {
  const link = offerRegion(page,service).getByRole("link",{name:/^(View offer|Review updated offer) for Offer /});
  const selected=total ? offerRegion(page,service).getByRole("listitem").filter({hasText:total})
    .getByRole("link",{name:/^(View offer|Review updated offer) for Offer /}) : link.first();
  await openLink(page,selected);
  const url = page.url();
  await page.getByRole("button",{name:"Choose this offer",exact:true}).click();
  await expect(page).toHaveURL(request+"/review");
  return url;
}

async function acceptTerms(page: Page, service: Service) {
  const card=choiceCard(page,service);
  await expect(card.getByText("Ready for acceptance",{exact:true})).toBeVisible();
  await card.getByRole("button",{name:"Accept these terms",exact:true}).click();
  const dialog=page.getByRole("dialog",{name:"Accept these terms",exact:true});
  await expect(dialog.getByText(/creates no payment obligation/)).toBeVisible();
  await dialog.getByRole("button",{name:"Accept exact terms",exact:true}).click();
  await expect(card.getByText("Accepted · payment not available",{exact:true})).toBeVisible();
}

function futureDay(day: number) {
  const now=new Date();
  return new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()+1,day)).toISOString().slice(0,10);
}

async function requestReconfirmation(page: Page, service: Service, start=futureDay(16), end?:string) {
  const card=choiceCard(page,service);
  await card.getByLabel("Proposed start date",{exact:true}).fill(start);
  if (end) await card.getByLabel("Proposed end date",{exact:true}).fill(end);
  await card.getByRole("button",{name:"Request availability confirmation",exact:true}).click();
  await expect(card.getByText("Awaiting availability confirmation",{exact:true})).toBeVisible();
}

async function supplierAvailability(page: Page, key: string, service: Service, dashboardEvidence = false) {
  await page.goto(origin+"/account");
  await openLink(page,page.getByRole("link",{name:/Supplier workspaces/}));
  await openLink(page,page.getByRole("link",{name:`Open workspace for ${profiles[key]!.name}`}));
  if (dashboardEvidence) {
    const pending = page.getByRole("region", { name: "Availability requests" });
    await expect(pending).toBeVisible();
    await capture(page, "acceptance-supplier-pending");
    await openLink(page, pending.getByRole("link", { name: "Review availability requests" }));
  } else {
    await workspaceLink(page,"Notifications");
  }
  const group=page.getByRole("region",{name:"Availability requests",exact:true}).getByRole("listitem").filter({hasText:categoryNames[service]}).first();
  await openLink(page,group.getByRole("link",{name:"Review availability request",exact:true}));
  await expect(page.getByRole("heading",{name:"Availability and selections",exact:true})).toBeVisible();
  return page.url();
}

for (const [service,state,count,total] of [
  ["hotel", hotelState+"-only.json", 2, "NPR 15,750.00"],
  ["transport", automaticState+"-transport.json", 1, "NPR 11,200.25"],
  ["bus", automaticState+"-bus.json", 1, "NPR 8,600.00"],
] as const) {
  test(`acceptance ${categoryNames[service]} saves exact terms from an existing offer`,async ({browser}) => {
    test.skip(!acceptanceOn,"Run against the persistent acceptance demo.");
    test.setTimeout(360_000);
    const {request}=JSON.parse(await readFile(state,"utf8")) as {request:string};
    const traveller=await login(browser,"traveller",service==="bus");
    const supplier=service==="hotel" ? null : await login(browser,"transport");
    await compareHotel(traveller,request,count);
    const selected=await reviewChoice(traveller,request,service,total);
    if (supplier && await choiceCard(traveller,service).getByRole("button",{name:"Request availability confirmation",exact:true}).isVisible()) {
      await requestReconfirmation(traveller,service);
      const supplierPage=await supplierAvailability(supplier,"transport",service);
      await expectPrivate(supplier,supplierPage,[profiles.traveller!.name,profiles.traveller!.email,"55,000",requestIdOf(request)]);
      await supplier.getByRole("button",{name:"Confirm dates and terms",exact:true}).click();
      await expect(supplier.getByText("Ready for acceptance",{exact:true})).toBeVisible();
      await traveller.reload();
    }
    await acceptTerms(traveller,service);
    await expectPrivate(traveller,request+"/review",[profiles.transport!.name,profiles.transport!.email,profiles["hotel-lakeside"]!.name]);
    if (service==="hotel") await capture(traveller,"acceptance-dated");
    await writeFile(acceptanceState+`-${service}.json`,JSON.stringify({request,selected}),{mode:0o600});
  });
}

test("acceptance tour confirms anonymous dates through the supplier inbox",async ({browser}) => {
  test.skip(!acceptanceOn,"Run against the persistent acceptance demo.");
  test.setTimeout(420_000);
  const fresh = process.env.GHUMIOO_ACCEPTANCE_FRESH_TOUR === "true";
  const traveller=await login(browser,"traveller");
  const guide=await login(browser,"experiences",true);
  const outsider=await login(browser,"other-traveller");
  const operator=await login(browser,"operator");
  const request: string = fresh
    ? await createRequest(traveller, false, ["tour"], { origin: "Kathmandu", anchors: { tour: "Pokhara" } })
    : JSON.parse(await readFile(consumerState + "-combined.json", "utf8")).request;
  if (fresh) {
    await expectMatching(traveller, "tour", "Suppliers notified", "Pokhara");
    await openTourFromNotice(guide, request);
    await submitTour(guide, "1600", 1, "Per person");
  }
  const offers = fresh ? 1 : 4;
  await compareHotel(traveller, request, offers);
  if (fresh) {
    const tourOffer = offerRegion(traveller, "tour");
    await tourOffer.getByRole("button", { name: /^Shortlist offer/ }).click();
    await expect(tourOffer.getByRole("button", { name: /^Remove from shortlist/ })).toBeVisible();
    await expect(traveller.getByRole("region", { name: "Your shortlist" }).getByText("NPR 5,100.00").first()).toBeVisible();
  }
  const selected=await reviewChoice(traveller,request,"tour","NPR 5,100.00");
  await requestReconfirmation(traveller,"tour");
  await capture(traveller,"acceptance-awaiting");
  const quoteUrl=await supplierAvailability(guide,"experiences","tour",fresh);
  await capture(guide,"acceptance-supplier");
  await expectPrivate(guide,quoteUrl,[profiles.traveller!.name,profiles.traveller!.email,"55,000",requestIdOf(request)]);
  await guide.getByRole("button",{name:"Confirm dates and terms",exact:true}).tap();
  await expect(guide.getByText("Ready for acceptance",{exact:true})).toBeVisible();
  await traveller.reload();
  await acceptTerms(traveller,"tour");
  const hidden=[profiles.experiences!.name,profiles.experiences!.email];
  await expectPrivate(traveller,request+"/review",hidden);
  await withoutInternalAccess(outsider,request+"/review",[...hidden,"NPR 5,100"]);
  await withoutInternalAccess(outsider,origin+"/operations/foundation/acceptance",[...hidden,"NPR 5,100"]);
  await withoutInternalAccess(outsider,quoteUrl,[...hidden,"Confirm dates and terms"]);
  await openLink(operator,operator.getByRole("link",{name:"Platform operations",exact:true}));
  await openLink(operator,operator.getByRole("link",{name:"Quotation management",exact:true}));
  await openLink(operator,operator.getByRole("link",{name:"Offer selection oversight",exact:true}));
  await operator.getByRole("textbox",{name:"Request reference"}).fill(requestIdOf(request).slice(0,8));
  await operator.getByRole("button",{name:"Apply filters",exact:true}).click();
  await expect(operator.getByText("Accepted · payment not available · NPR 5,100.00",{exact:true})).toBeVisible();
  await capture(operator,"acceptance-staff");
  await writeFile(acceptanceState+"-tour.json",JSON.stringify({request,selected,quoteUrl,offers}),{mode:0o600});
});

test("acceptance combines independently scheduled services and permits a partial selection",async ({browser}) => {
  test.skip(!acceptanceOn,"Run against the persistent acceptance demo.");
  test.setTimeout(540_000);
  const traveller=await login(browser,"traveller");
  const second=await login(browser,"traveller",true);
  const lodge=await login(browser,"hotel-foothills");
  const competitor=await login(browser,"hotel-lakeside");
  const carrier=await login(browser,"transport",true);
  const existing=process.env.GHUMIOO_ACCEPTANCE_RESUME === "true" ?
    (JSON.parse(await readFile(acceptanceState+"-draft.json","utf8")) as {draft:string}).draft : undefined;
  const submitted=process.env.GHUMIOO_ACCEPTANCE_SUBMITTED === "true";
  const request=submitted ? (JSON.parse(await readFile(acceptanceState+"-combined-pending.json","utf8")) as {request:string}).request
    : await createRequest(traveller,false,["hotel","transport","bus","tour"],{
    origin:"Kathmandu",anchors:{hotel:"Pokhara",transport:"Kathmandu",bus:"Kathmandu",tour:"Pokhara"},
    schedules:{
      hotel:{start:futureDay(12),end:futureDay(15),adults:2,children:1},
      transport:{start:futureDay(11),time:"09:15",adults:5,children:1},
      bus:{start:futureDay(14),time:"08:00",adults:8,children:0},
      tour:{adults:3,children:1,hours:4},
    },
  },true,existing);
  await writeFile(acceptanceState+"-combined-pending.json",JSON.stringify({request}),{mode:0o600});
  if (submitted) await traveller.goto(request);
  await expectMatching(traveller,"hotel",submitted ? "Offers received" : "Suppliers notified","Pokhara");
  await expectMatching(traveller,"tour","Suppliers notified","Pokhara");
  await expectMatching(traveller,"transport",submitted ? "Offers received" : "Suppliers notified","Kathmandu");
  await expectMatching(traveller,"bus","Suppliers notified","Kathmandu");
  const hotel=await hotelOpportunity(lodge,"hotel-foothills",request);
  await expect(lodge.getByText("2 adults · 1 child",{exact:true})).toBeVisible();
  if (!await lodge.getByText("Version 1",{exact:true}).isVisible()) await setHotelQuote(lodge,"2600",1,{children:"1"});
  await hotelOpportunity(competitor,"hotel-lakeside",request);
  if (!await competitor.getByText("Version 1",{exact:true}).isVisible()) await setHotelQuote(competitor,"2500",1,{children:"1"});
  await openQuote(carrier,"transport","transport");
  const transport=carrier.url();
  await expect(carrier.getByText("09:15 Nepal time",{exact:true})).toBeVisible();
  await expect(carrier.getByText("6 travellers",{exact:true})).toBeVisible();
  await expect(carrier.getByText("2 adults · 1 child",{exact:true})).toHaveCount(0);
  if (!await carrier.getByText("Version 1",{exact:true}).isVisible()) await quote(carrier,"transport","9000",false,1,"Advance scheduling required.");
  if (process.env.GHUMIOO_ACCEPTANCE_RACE_DONE !== "true") {
    if (submitted) {
      await traveller.goto(request+"/review");
      if (await choiceCard(traveller,"hotel").getByRole("button",{name:"Remove chosen offer",exact:true}).isVisible()) {
        await removeChoice(traveller,"hotel");
      }
    }
    await compareHotel(traveller,request,3);
    await compareHotel(second,request,3);
    const findHotel=(page:Page,total:string)=>offerRegion(page,"hotel").getByRole("listitem").filter({hasText:total})
      .getByRole("link",{name:/^View offer for Offer /});
    await openLink(traveller,findHotel(traveller,"NPR 15,600.00"));
    await openLink(second,findHotel(second,"NPR 15,000.00"));
    const actions = await Promise.all([traveller, second].map(async page => {
      const target=page.url();
      const reply = Promise.withResolvers<{ cacheControl: string | undefined; body: string }>();
      await page.route(target, async route => {
        if (route.request().method() !== "POST" || !route.request().headers()["next-action"]) return route.continue();
        const response = await route.fetch({ maxRedirects: 0 });
        reply.resolve({ cacheControl: response.headers()["cache-control"], body: await response.text() });
        await route.fulfill({ response });
      });
      return { page, target, reply: reply.promise };
    }));
    await Promise.all([
      traveller.getByRole("button",{name:"Choose this offer",exact:true}).click(),
      second.getByRole("button",{name:"Choose this offer",exact:true}).tap(),
    ]);
    const replies = await Promise.all(actions.map(({ reply }) => reply));
    for (const { cacheControl } of replies) expect(cacheControl).toContain("no-store");
    await expect.poll(() => [traveller,second].filter(page => page.url() === request+"/review").length).toBe(1);
    const loser = traveller.url().endsWith("/review") ? second : traveller;
    const conflict = replies[loser === traveller ? 0 : 1]!.body;
    expect(conflict).toContain("Remove the previous choice");
    expect(conflict).not.toContain(profiles["hotel-lakeside"]!.email);
    expect(conflict).not.toContain(profiles["hotel-foothills"]!.name);
    await expect(loser.getByRole("alert").filter({hasText:"Remove the previous choice"})).toBeVisible();
    await Promise.all(actions.map(({ page, target }) => page.unroute(target)));
  }
  await traveller.goto(request+"/review");
  await second.goto(request+"/review");
  const hotelTotal=await choiceCard(traveller,"hotel").getByRole("paragraph").filter({hasText:/^NPR 15,(600|000)\.00$/}).textContent();
  await Promise.all([acceptTerms(traveller,"hotel"),acceptTerms(second,"hotel")]);
  await expect(traveller.getByRole("article").filter({hasText:"Accepted · payment not available"})).toHaveCount(1);
  await compareHotel(traveller,request,3);
  const transportOffer=await reviewChoice(traveller,request,"transport","NPR 9,000.00");
  await acceptTerms(traveller,"transport");
  await expect(traveller.getByText("2 of 4 requested services have a current choice.",{exact:true})).toBeVisible();
  await expect(traveller.getByText(hotelTotal?.includes("600") ? "Partial trip total · NPR 24,600.00" : "Partial trip total · NPR 24,000.00",{exact:true})).toBeVisible();
  await capture(traveller,"acceptance-partial");
  await expectPrivate(traveller,request+"/review",[profiles["hotel-foothills"]!.name,profiles["hotel-lakeside"]!.name,
    profiles.transport!.name,requestIdOf(hotel.opportunity)]);
  await writeFile(acceptanceState+"-combined.json",JSON.stringify({request,transport,transportOffer}),{mode:0o600});
});

async function removeChoice(page: Page, service: Service, accepted = false) {
  const label=accepted ? "Cancel accepted selection" : "Remove chosen offer";
  await choiceCard(page,service).getByRole("button",{name:label,exact:true}).click();
  const dialog=page.getByRole("dialog",{name:label,exact:true});
  await dialog.getByRole("button",{name:"Confirm removal",exact:true}).click();
  await expect(dialog).toBeHidden();
}

async function reopenSupplierOffer(page: Page, key: string, url: string) {
  await page.goto(origin+"/account");
  await openLink(page,page.getByRole("link",{name:/Supplier workspaces/}));
  await openLink(page,page.getByRole("link",{name:`Open workspace for ${profiles[key]!.name}`}));
  await workspaceLink(page,"Quotations");
  await openLink(page,page.locator(`a[href="${new URL(url).pathname}"]`).first());
}

test("acceptance rejects stale revisions and displays supplier declines, changed terms and withdrawal",async ({browser}) => {
  test.skip(!acceptanceOn,"Run after the persistent tour acceptance scenario.");
  test.setTimeout(540_000);
  const {request,quoteUrl,offers = 4} = JSON.parse(await readFile(acceptanceState+"-tour.json","utf8")) as {request:string;quoteUrl:string;offers?:number};
  const traveller=await login(browser,"traveller");
  const guide=await login(browser,"experiences",true);
  await compareHotel(traveller,request,offers);
  await openLink(traveller,traveller.getByRole("link",{name:"Review your trip",exact:true}));
  await removeChoice(traveller,"tour",true);
  await expect(traveller.getByRole("region",{name:"Accepted selections",exact:true}).getByText("Selection cancelled",{exact:true})).toBeVisible();

  await reopenSupplierOffer(guide,"experiences",quoteUrl);
  await guide.getByRole("button",{name:"Create revision draft",exact:true}).tap();
  await submitTour(guide,"1800",2,"Per person");
  await compareHotel(traveller,request,offers);
  const readyOffer=await reviewChoice(traveller,request,"tour","NPR 5,700.00");
  await requestReconfirmation(traveller,"tour",futureDay(16));
  await supplierAvailability(guide,"experiences","tour");
  await guide.getByRole("button",{name:"Confirm dates and terms",exact:true}).tap();
  await expect(guide.getByText("Ready for acceptance",{exact:true})).toBeVisible();
  await traveller.reload();
  const ready=choiceCard(traveller,"tour");
  await ready.getByRole("button",{name:"Accept these terms",exact:true}).click();
  const staleDialog=traveller.getByRole("dialog",{name:"Accept these terms",exact:true});
  await expect(staleDialog).toBeVisible();
  await guide.getByRole("button",{name:"Create revision draft",exact:true}).tap();
  await submitTour(guide,"1900",3,"Per person");
  await staleDialog.getByRole("button",{name:"Accept exact terms",exact:true}).click();
  await expect(staleDialog.getByRole("alert")).toContainText("Review current offers");
  await traveller.reload();
  await expect(choiceCard(traveller,"tour").getByText("Offer superseded",{exact:true})).toBeVisible();
  await removeChoice(traveller,"tour");
  await traveller.goto(readyOffer);
  await expect(traveller.getByRole("heading",{name:"This offer is unavailable",exact:true})).toBeVisible();

  await compareHotel(traveller,request,offers);
  await reviewChoice(traveller,request,"tour","NPR 6,000.00");
  await requestReconfirmation(traveller,"tour",futureDay(17));
  await supplierAvailability(guide,"experiences","tour");
  await guide.getByRole("button",{name:"Decline availability",exact:true}).tap();
  await expect(guide.getByText("Provider declined availability",{exact:true})).toBeVisible();
  await traveller.reload();
  await expect(choiceCard(traveller,"tour").getByText("Provider declined availability",{exact:true})).toBeVisible();
  await removeChoice(traveller,"tour");

  await guide.getByRole("button",{name:"Create revision draft",exact:true}).tap();
  await submitTour(guide,"2000",4,"Per person");
  await compareHotel(traveller,request,offers);
  const withdrawnOffer=await reviewChoice(traveller,request,"tour","NPR 6,300.00");
  await requestReconfirmation(traveller,"tour",futureDay(19));
  await supplierAvailability(guide,"experiences","tour");
  await guide.getByRole("button",{name:"Revised terms required",exact:true}).tap();
  await expect(guide.getByText("Provider needs to revise the offer",{exact:true})).toBeVisible();
  await traveller.reload();
  await expect(choiceCard(traveller,"tour").getByText("Provider needs to revise the offer",{exact:true})).toBeVisible();
  await guide.getByText("Withdraw quotation",{exact:true}).tap();
  await guide.getByRole("button",{name:"Withdraw version",exact:true}).tap();
  await expect(guide.getByText("Withdrawn",{exact:true}).first()).toBeVisible();
  await traveller.reload();
  await expect(choiceCard(traveller,"tour").getByText("Offer unavailable",{exact:true})).toBeVisible();
  await capture(traveller,"acceptance-unavailable");
  await traveller.goto(withdrawnOffer);
  await expect(traveller.getByRole("heading",{name:"This offer is unavailable",exact:true})).toBeVisible();
});

test("acceptance survives app and PostgreSQL restart with exact accepted values",async ({browser}) => {
  test.skip(process.env.GHUMIOO_ACCEPTANCE_RESTART !== "true","Run after restarting the app and database.");
  test.setTimeout(360_000);
  const traveller=await login(browser,"traveller",true);
  const {request,transportOffer}=JSON.parse(await readFile(acceptanceState+"-combined.json","utf8")) as {request:string;transportOffer:string};
  await traveller.goto(request);
  await expect(traveller.getByText("Accepted · payment not available",{exact:true})).toHaveCount(2);
  await capture(traveller,"acceptance-dashboard");
  await compareHotel(traveller,request,3);
  await openLink(traveller,offerRegion(traveller,"transport").getByRole("link",{name:/^View offer for Offer /}));
  await expect(traveller).toHaveURL(transportOffer);
  await expect(traveller.getByText("09:15 Nepal time",{exact:true})).toBeVisible();
  await capture(traveller,"acceptance-offer");
  await traveller.goto(request+"/review");
  await expect(traveller.getByRole("article").filter({hasText:"Accepted · payment not available"})).toHaveCount(2);
  await expect(traveller.getByText("2 of 4 requested services have a current choice.",{exact:true})).toBeVisible();
  await expect(traveller.getByText(/Partial trip total · NPR 24,(000|600)\.00/)).toBeVisible();
  await expectPrivate(traveller,request+"/review",[profiles.transport!.name,profiles.transport!.email,profiles["hotel-lakeside"]!.name,profiles["hotel-foothills"]!.name]);
  await expect(traveller.getByRole("button",{name:/Pay now|Contact provider|Confirm booking/i})).toHaveCount(0);
  const tour=JSON.parse(await readFile(acceptanceState+"-tour.json","utf8")) as {request:string};
  await traveller.goto(tour.request+"/review");
  await expect(traveller.getByRole("region",{name:"Accepted selections",exact:true})).toBeVisible();
  await expect(traveller.getByRole("region",{name:"Accepted selections",exact:true}).getByRole("paragraph")
    .filter({hasText:/^NPR 5,100\.00$/})).toBeVisible();
  const operator=await login(browser,"operator");
  await openLink(operator,operator.getByRole("link",{name:"Platform operations",exact:true}));
  await openLink(operator,operator.getByRole("link",{name:"Quotation management",exact:true}));
  await openLink(operator,operator.getByRole("link",{name:"Offer selection oversight",exact:true}));
  await operator.getByRole("textbox",{name:"Request reference"}).fill(requestIdOf(tour.request).slice(0,8));
  await operator.getByRole("button",{name:"Apply filters",exact:true}).click();
  const old=operator.getByRole("listitem").filter({hasText:"Selection cancelled · NPR 5,100.00"});
  await old.locator("summary").getByText("Selection history",{exact:true}).click();
  await expect(old.getByText(/Exact terms accepted/)).toBeVisible();
  await expect(old.getByText(/Supplier confirmed dates and terms/)).toBeVisible();
  await expect(old.getByText(/Selection closed/)).toBeVisible();
  await capture(operator,"acceptance-staff");
});

const checkoutState = ".local-demo/browser-verification-5c4-1.json";

test("checkout saves individual and combined orders with exact independent allocations", async ({browser}) => {
  test.skip(process.env.GHUMIOO_CHECKOUT_DEMO !== "true","Run against the persistent synthetic checkout demo.");
  test.setTimeout(540_000);
  const traveller = await login(browser,"traveller");
  const lodge = await login(browser,"hotel-foothills");
  const carrier = await login(browser,"transport",true);
  const guide = await login(browser,"experiences");
  const services = ["hotel","transport","bus","tour"] as const;
  const anchors = {hotel:"Pokhara",transport:"Kathmandu",bus:"Kathmandu",tour:"Pokhara"};
  const request = await createRequest(traveller,false,[...services],{
    origin:"Kathmandu",anchors,schedules:{
      hotel:{start:futureDay(12),end:futureDay(15),adults:2,children:1},
      transport:{start:futureDay(11),time:"09:15",adults:5,children:1},
      bus:{start:futureDay(14),time:"08:00",adults:8,children:0},
      tour:{adults:3,children:1,hours:4},
    },
  });
  for (const service of services) await expectMatching(traveller,service,"Suppliers notified",anchors[service]);
  await hotelOpportunity(lodge,"hotel-foothills",request);
  await setHotelQuote(lodge,"2600",1,{children:"1"});
  await openTourFromNotice(guide,request);
  await submitTour(guide,"4700",1,"Per group");
  await openQuote(carrier,"transport","transport");
  await quote(carrier,"transport","9000",false,1,"Advance scheduling required.");
  await carrier.goto(origin+"/account");
  await openQuote(carrier,"transport","bus");
  await quote(carrier,"bus","8600",false,1,"Advance scheduling required.");
  for (const service of services) {
    await compareHotel(traveller,request,4);
    await reviewChoice(traveller,request,service);
    if (service === "tour") {
      await requestReconfirmation(traveller,service);
      await supplierAvailability(guide,"experiences",service);
      await guide.getByRole("button",{name:"Confirm dates and terms",exact:true}).first().click();
      await expect(guide.getByText("Ready for acceptance",{exact:true}).first()).toBeVisible();
      await traveller.reload();
    }
    await acceptTerms(traveller,service);
  }

  const checkout = request+"/checkout";
  await openLink(traveller,traveller.getByRole("link",{name:"Proceed to checkout",exact:true}));
  await expect(traveller).toHaveURL(checkout);
  await expect(traveller.getByRole("checkbox")).toHaveCount(4);
  if (process.env.GHUMIOO_DEMO_EVIDENCE) await capture(traveller,"four-service-checkout");
  if (process.env.GHUMIOO_TEST_DEMO_PREVIEW === "true") {
    const session = await traveller.context().storageState();
    const samples = [];
    for (let sample=0; sample<3; sample++) {
      const context = await browser.newContext({storageState:session,viewport:{width:1440,height:900}});
      const preview = await context.newPage();
      try {
        for (const condition of ["cold","warm"]) {
          const response = await preview.goto(checkout);
          expect(response?.headers()["cache-control"]).toContain("no-store");
          await expect(preview.getByRole("button",{name:"Save payment order"})).toBeEnabled();
          samples.push({condition,...await preview.evaluate(() => {
            const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
            return {ttfbMs:Math.round(navigation.responseStart),domContentLoadedMs:Math.round(navigation.domContentLoadedEventEnd)};
          })});
        }
      } finally {
        await context.close();
      }
    }
    console.log("Four-service checkout preview timings",JSON.stringify(samples));
  }
  const singleOrders:Record<string,string> = {};
  for (const service of services) {
    for (const other of services.filter(other => other!==service)) {
      await traveller.getByRole("checkbox",{name:categoryNames[other],exact:true}).uncheck();
    }
    if (service==="bus") await traveller.getByRole("radio",{name:/Fixed advance/}).check();
    await traveller.getByRole("button",{name:"Save payment order",exact:true}).click();
    await expect(traveller.getByRole("heading",{name:"Payment order saved",exact:true})).toBeVisible();
    const lines = traveller.getByRole("region",{name:"Included services"});
    await expect(lines.getByRole("article")).toHaveCount(1);
    await expect(lines.getByRole("heading",{name:categoryNames[service]})).toBeVisible();
    singleOrders[service]=traveller.url();
    await traveller.getByRole("button",{name:"Close payment order",exact:true}).click();
    const dialog = traveller.getByRole("dialog",{name:"Close payment order"});
    await dialog.getByRole("button",{name:"Close order",exact:true}).click();
    await expect(traveller.getByRole("heading",{name:"Payment order closed",exact:true})).toBeVisible();
    await openLink(traveller,traveller.getByRole("link",{name:"Back to checkout",exact:true}));
  }

  const operator = await login(browser,"operator");
  await openInternalQuote(operator,request,"bus",1,"published");
  const hold = operator.getByRole("button",{name:"Hold for review",exact:true});
  await operator.locator("#reason-hold").selectOption("policy_concern");
  await hold.click();
  const release = operator.getByRole("button",{name:"Release anonymous offer",exact:true});
  await expect(release).toBeVisible();
  await traveller.getByRole("button",{name:"Save payment order",exact:true}).click();
  const changed = traveller.getByRole("alert").filter({hasText:"Bus Rentals changed or became unavailable"});
  await expect(changed).toBeFocused();
  await expect(traveller).toHaveURL(checkout);
  await release.click();
  await expect(hold).toBeVisible();
  await traveller.reload();

  const nextTab = await login(browser,"traveller",true);
  await nextTab.goto(checkout);
  const payable = (page:Page) => page.getByRole("region",{name:"Order summary"});
  for (const page of [traveller,nextTab]) {
    for (const option of [/25% advance/,/30% advance/,/Fixed advance/]) await page.getByRole("radio",{name:option}).check();
    await expect(payable(page).getByText("NPR 12,700.00",{exact:true})).toBeVisible();
    await expect(payable(page).getByText("NPR 25,600.00",{exact:true})).toBeVisible();
  }
  const saveStarted = performance.now();
  await Promise.all([traveller,nextTab].map(page => page.getByRole("button",{name:"Save payment order",exact:true}).click()));
  for (const page of [traveller,nextTab]) await expect(page.getByRole("heading",{name:"Payment order saved",exact:true})).toBeVisible();
  console.log("Two-tab checkout save to visible order",Math.round(performance.now()-saveStarted),"ms");
  expect(traveller.url()).toBe(nextTab.url());
  const order = traveller.url();
  await expect(traveller.getByRole("region",{name:"Included services"}).getByRole("article")).toHaveCount(4);
  await expect(payable(traveller).getByText("NPR 38,300.00",{exact:true})).toBeVisible();
  await expect(payable(traveller).getByText("NPR 12,700.00",{exact:true})).toBeVisible();
  await expect(payable(traveller).getByText("NPR 25,600.00",{exact:true})).toBeVisible();
  await expectPrivate(traveller,order,[profiles.transport!.name,profiles.transport!.email,profiles.experiences!.email,profiles["hotel-foothills"]!.name]);
  if (process.env.GHUMIOO_DEMO_EVIDENCE) await capture(traveller,"four-service-order");
  const outsider = await login(browser,"other-traveller");
  expect((await outsider.goto(order))?.status()).toBe(404);
  expect((await carrier.goto(order))?.status()).toBe(404);
  expect((await outsider.goto(origin+"/operations/foundation/payment-orders"))?.status()).toBe(404);
  expect((await carrier.goto(origin+"/operations/foundation/payment-orders"))?.status()).toBe(404);
  await operator.goto(origin+"/operations/foundation");
  await openLink(operator,operator.getByRole("navigation",{name:"Operations navigation"}).getByRole("link",{name:"Payment orders",exact:true}));
  await expect(operator.getByRole("heading",{name:"Payment order oversight",exact:true})).toBeVisible();
  await expect(operator.getByRole("heading",{name:`Order ${new URL(order).pathname.split("/").at(-1)}`,exact:true})).toBeVisible();
  if (process.env.GHUMIOO_DEMO_EVIDENCE) await capture(operator,"operations-orders");
  await writeFile(checkoutState,JSON.stringify({request,order,singleOrders}),{mode:0o600});
});

test("checkout order and allocation history survives the demo application and database restart", async ({browser}) => {
  test.skip(process.env.GHUMIOO_CHECKOUT_DEMO_RESTART !== "true","Run after restarting the persistent demo and PostgreSQL.");
  const saved = JSON.parse(await readFile(checkoutState,"utf8")) as {request:string;order:string;singleOrders:Record<string,string>};
  const traveller = await login(browser,"traveller",true);
  const onCurrentOrigin = (url:string) => origin+new URL(url).pathname;
  await traveller.goto(onCurrentOrigin(saved.order));
  await expect(traveller.getByRole("heading",{name:/Payment order (saved|expired)/})).toBeVisible();
  await expect(traveller.getByRole("region",{name:"Included services"}).getByRole("article")).toHaveCount(4);
  await expect(traveller.getByRole("region",{name:"Order summary"}).getByText("NPR 12,700.00",{exact:true})).toBeVisible();
  for (const order of Object.values(saved.singleOrders)) {
    await traveller.goto(onCurrentOrigin(order));
    await expect(traveller.getByRole("heading",{name:"Payment order closed",exact:true})).toBeVisible();
  }
});
