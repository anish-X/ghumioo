import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test } from "@playwright/test";
import { startFoundation } from "../support/foundation";
import { fixtureUserId } from "../support/opportunities";
import { packageConsentNotice, packageOpportunityPolicy } from "@/features/opportunities/contract";

test("a Tours traveller sees sharing consent before submitting a saved itinerary", async ({ browser }, testInfo) => {
  test.setTimeout(90_000);
  const previous = process.env.GHUMIOO_REAL_WORLD_MATCHING_TEST;
  process.env.GHUMIOO_REAL_WORLD_MATCHING_TEST = "automatic";
  const app = await startFoundation(3292, true, true, false, true, true, {
    hostname: "localhost", platformFixtures: false, operatorTotp: true,
  }).finally(() => {
    if (previous === undefined) delete process.env.GHUMIOO_REAL_WORLD_MATCHING_TEST;
    else process.env.GHUMIOO_REAL_WORLD_MATCHING_TEST = previous;
  });
  try {
    const traveller = await app.provision();
    const user = await fixtureUserId(app.admin, traveller.email);
    const request = randomUUID();
    const date = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    const fixture = await app.admin.connect();
    try {
      await fixture.query("BEGIN");
      await fixture.query(`INSERT INTO geographic_place
        (place_key,revision,locality,district,province,latitude,longitude,precision_metres,provenance,verification_status,is_broad_centroid,accuracy_basis,verified_at)
        VALUES ('pokhara',1,'Pokhara','Kaski','Gandaki',28.26689,83.96851,100,'geonames-cc-by-4','verified',false,'operator_field_verification',clock_timestamp())`);
      await fixture.query(`INSERT INTO travel_request(id,customer_id,creation_key,source) VALUES ($1,$2,$1,'planner')`, [request, user]);
      await fixture.query(`INSERT INTO travel_request_revision
        (request_id,revision,destination,destination_id,starting_location,starting_location_id,date_mode,departure_date,departure_time,return_date,adults,children,budget_minor,budget_mode,preferences,editor_step)
        VALUES ($1,1,'','pokhara','','pokhara','exact',$2,'08:00',$2,2,0,300000,'estimate',$3,3)`, [request, date, {
        notes: "Synthetic private itinerary notes", pickup: "", dropoff: "", transport: "", accommodation: "", requirements: "", luggage: null, vehicle: "", routeType: "",
      }]);
      await fixture.query(`INSERT INTO travel_request_service
        (request_id,revision,position,category_id,quantity,required,preference,details,matching_location,service_schedule)
        VALUES ($1,1,1,'tours-experiences',2,true,'','',$2,$3)`, [request, { known: "pokhara", custom: "" }, {
        dates: { mode: "exact", start: date, end: "", time: "09:00" }, party: { adults: 2, children: 0 },
      }]);
      await fixture.query("COMMIT");
    } finally { fixture.release(); }

    const context = await browser.newContext({ ...devices["iPhone 13"], deviceScaleFactor: 1, reducedMotion: "reduce" });
    try {
      const cookie = traveller.session.get("cookie")!;
      const separator = cookie.indexOf("=");
      await context.addCookies([{ url: app.baseURL, name: cookie.slice(0, separator), value: cookie.slice(separator + 1) }]);
      const page = await context.newPage();
      await page.goto(`${app.baseURL}/account/travel-requests/${request}/edit`);
      const submit = page.getByRole("button", { name: "Submit and share quote request" });
      await expect(submit).toBeEnabled();
      await expect(page.getByText(/By submitting and sharing this request, you agree to the following/)).toBeVisible();
      await expect(page.getByText(packageConsentNotice, { exact: false })).toBeVisible();
      await expect(page.getByText(/Contacts, exact addresses, private notes and budgets stay private/)).toBeVisible();
      for (const viewport of [{ width: 1440, height: 900 }, { width: 768, height: 1024 }, { width: 390, height: 844 }]) {
        await page.setViewportSize(viewport);
        await page.evaluate(() => document.fonts.ready);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        const audit = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
        expect(audit.violations.map(({ id }) => id)).toEqual([]);
        await page.screenshot({ path: `${process.env.GHUMIOO_QA_EVIDENCE ?? testInfo.outputPath("tours-consent")}/tours-consent-${viewport.width}.png`, fullPage: true, animations: "disabled" });
      }
      await submit.focus();
      await expect(submit).toBeFocused();
      await submit.tap();
      await expect(page.getByRole("heading", { name: "Request submitted" })).toBeVisible();
      const consent = await app.admin.query("SELECT policy_version FROM travel_opportunity_consent WHERE request_id=$1 AND revision=1", [request]);
      expect(consent.rows).toEqual([{ policy_version: packageOpportunityPolicy }]);
    } finally { await context.close(); }
  } finally { await app.close(); }
});
