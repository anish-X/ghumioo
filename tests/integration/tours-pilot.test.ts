import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { copyFile, mkdir, rm } from "node:fs/promises";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { blankApplication } from "@/features/supplier-onboarding/application";
import { supplierCatalogueIdentity } from "@/features/listings/supplier-listing";
import { blankDraft, blankService } from "@/features/travel-requests/draft";
import { newRequestPath, publicPlanHref } from "@/features/travel-requests/planning";
import { packageConsentNotice, packageOpportunityPolicy } from "@/features/opportunities/contract";
import { changeApplicantApplication, createApplication, readApplicantApplication, reviewApplication, saveApplication } from "@/server/supplier-onboarding/applications";
import { reviewSupplier } from "@/server/organizations/administration";
import { saveSupplierListingDraft } from "@/server/listings/supplier-drafts";
import { reviewSupplierListing, submitSupplierListing } from "@/server/listings/supplier-listing-review";
import { reviewReferencePlace, reviewSupplierBranch, saveSupplierBranchDraft, submitSupplierBranch } from "@/server/geographic-matching/locations";
import { runGeographicMatch } from "@/server/geographic-matching/matcher";
import { readPackageOpportunity } from "@/server/opportunities/packages";
import { readPackageComparison, readPackageQuotation, writePackageQuotation } from "@/server/quotations/package-quotations";
import { writeCustomerPackageDecision } from "@/server/quotations/package-acceptance";
import { changeReplacementDraft, createTravelRequest, readReplacementDraft, readTravelRequest, saveTravelRequest, transitionTravelRequest } from "@/server/travel-requests/requests";
import { replacementEnabled } from "@/server/travel-requests/submission";
import { localDemo } from "@/server/database/environment-config";
import { startFoundation } from "../support/foundation";
import { seedOperatorTotpAssurance } from "../support/operator-totp-fixture";
import { fixtureUserId } from "../support/opportunities";

let app: Awaited<ReturnType<typeof startFoundation>>;
const photo = `/images/supplier-tours/pilot-${randomUUID()}.webp`;

beforeAll(async () => {
  vi.stubEnv("GHUMIOO_REAL_WORLD_MATCHING_TEST", "automatic");
  vi.stubEnv("GHUMIOO_SUPPLIER_LISTINGS_ENABLED", "true");
  await mkdir("public/images/supplier-tours", { recursive: true });
  await copyFile("src/data/fixtures/listings/bhaktapur-pottery.webp", `public${photo}`);
  app = await startFoundation(3291, true, true, true, true, true, {
    hostname: "localhost", platformFixtures: false, operatorTotp: true,
  });
  for (const [key, value] of Object.entries(app.env)) if (value) vi.stubEnv(key, value);
});

afterAll(async () => {
  await app?.close();
  await rm(`public${photo}`, { force: true });
  vi.unstubAllEnvs();
});

async function identity(name: string) {
  const actor = await app.provision(undefined, name);
  return { ...actor, id: await fixtureUserId(app.admin, actor.email) };
}

type Actor = Awaited<ReturnType<typeof identity>>;

function headersFor(actor: Actor) {
  const headers = new Headers(actor.session);
  headers.set("Origin", app.baseURL);
  headers.set("Host", new URL(app.baseURL).host);
  return headers;
}

function qualify(action: "approve" | "revoke", reviewer: Actor, organization: string, application: string,
  revision: number, categories = "tours-experiences", session = reviewer.session) {
  return execFileSync(process.execPath, ["--import", "./scripts/register-ts-alias.mjs", "scripts/package-provider-review.mjs",
    "--test", action, reviewer.email, organization, application, String(revision), categories, `--confirm-${action}=${application}:${revision}`], {
    env: { ...process.env, ...app.env, MIGRATION_DATABASE_URL: process.env.TEST_MIGRATION_DATABASE_URL },
    encoding: "utf8", input: session.get("cookie")!, stdio: ["pipe", "pipe", "pipe"],
  });
}

async function drain(requestId: string) {
  for (let attempt = 0; attempt < 30; attempt++) {
    await runGeographicMatch();
    const { rows: [state] } = await app.admin.query<{ pending: number; total: number }>(
      `SELECT count(*) FILTER (WHERE status IN ('queued','matching'))::int AS pending, count(*)::int AS total
       FROM geographic_match_job WHERE request_id=$1`, [requestId]);
    if (state?.total && state.pending === 0) return;
  }
  throw new Error("The package match did not finish.");
}

test("a reviewed Tours supplier publishes a listing and a catalogue handoff receives an anonymous complete-itinerary quotation", async () => {
  const [supplier, operator, traveller, outsider] = await Promise.all([
    identity("Synthetic Tours Supplier"), identity("Synthetic Independent Reviewer"),
    identity("Synthetic Private Traveller"), identity("Synthetic Unrelated Traveller"),
  ]);
  await app.admin.query("INSERT INTO platform_administrator (user_id) VALUES ($1)", [operator.id]);
  await app.admin.query(`INSERT INTO geographic_location_operator (user_id,auth_generation)
    SELECT id,decision_auth_generation FROM "user" WHERE id=$1`, [operator.id]);
  await seedOperatorTotpAssurance(app, operator.id);

  const owner = headersFor(supplier), reviewer = headersFor(operator), customer = headersFor(traveller);
  const other = headersFor(outsider);
  const businessName = `Synthetic package provider ${randomUUID()}`;
  const application = await createApplication(owner);
  await saveApplication(owner, application, 1, {
    ...blankApplication(), legalName: businessName, businessType: "Company", relationship: "Owner",
    description: "Local synthetic guided itinerary service", contactName: "Fixture business owner",
    contactEmail: supplier.email, phone: "+977 9801234567", address: "Synthetic office in Pokhara",
    capability: "Guided small group cultural itineraries", categories: ["tours-experiences"],
    destinations: ["pokhara"], capacity: 8, evidenceAcknowledged: true, step: 4,
    profiles: [{ category: "tours-experiences", destinations: ["pokhara"], coverage: "Synthetic Pokhara itineraries", attributes: {} }],
  });
  await changeApplicantApplication(owner, application, "submit", 2);
  await expect(reviewApplication(owner, application, { action: "begin_review", version: 3, feedback: "" }))
    .rejects.toMatchObject({ code: "forbidden" });
  await reviewApplication(reviewer, application, { action: "begin_review", version: 3, feedback: "" });
  await reviewApplication(reviewer, application, { action: "approve", version: 4, feedback: "Synthetic business review" });
  const approved = await readApplicantApplication(owner, application);
  expect(approved.status).toBe("approved");
  const organization = approved.organizationId!;
  await reviewSupplier(reviewer, organization, { verification: "verified", eligibility: "eligible" });

  const date = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
  const listing = randomUUID();
  const title = `Synthetic cultural tour ${listing.slice(0, 8)}`;
  const details = { title, destination: "pokhara", description: "Local synthetic complete tour itinerary", priceNpr: "1500",
    dates: [date], photos: [{ src: photo, alt: "Synthetic tour fixture" }], durationMinutes: "120", maxGuests: "8", activity: "scenic",
    meetingPoint: "Public visitor desk", itinerary: "Guided local walk", inclusions: "Local guide", exclusions: "Meals" };
  const canonical = supplierCatalogueIdentity("tours-experiences", listing, title);
  const listingPath = `/listings/${canonical.id}/${canonical.slug}`;
  await saveSupplierListingDraft(owner, organization, listing, 0, "tours-experiences", details);
  expect((await fetch(app.baseURL + listingPath)).status).toBe(404);
  await submitSupplierListing(owner, organization, listing, 1);
  await expect(reviewSupplierListing(owner, listing, 1, "published", "")).rejects.toMatchObject({ code: "forbidden" });
  await reviewSupplierListing(reviewer, listing, 1, "published", "");
  const published = await fetch(app.baseURL + listingPath);
  expect(published.status).toBe(200);
  const publishedHtml = await published.text();
  expect(publishedHtml).toContain(title);
  const inquiry = publicPlanHref(newRequestPath, { destination: "pokhara", service: "tours-experiences" });
  expect(publishedHtml).toContain(`href="${inquiry.replaceAll("&", "&amp;")}"`);
  const handoff = Object.fromEntries(new URL(inquiry, app.baseURL).searchParams);
  expect(await (await fetch(app.baseURL + "/categories/tours-experiences")).text()).toContain(title);

  // Import a synthetic reference record into the isolated real-world review path.
  const { rows: [next] } = await app.admin.query<{ revision: number }>(
    "SELECT COALESCE(max(revision),0)+1 AS revision FROM geographic_place WHERE place_key='pokhara'");
  await app.admin.query(`UPDATE geographic_place SET retired_at=clock_timestamp()
    WHERE place_key='pokhara' AND verified_at IS NOT NULL AND retired_at IS NULL`);
  await app.admin.query(`INSERT INTO geographic_place
    (place_key,revision,locality,district,province,latitude,longitude,provenance,verification_status,is_broad_centroid,accuracy_basis)
    VALUES ('pokhara',$1,'Pokhara','Kaski','Gandaki',28.26689,83.96851,'geonames-cc-by-4','imported',false,'unknown')`, [next!.revision]);
  await reviewReferencePlace(reviewer, { placeKey: "pokhara", revision: next!.revision, decision: "verify",
    precisionMetres: 100, accuracyBasis: "operator_field_verification", notes: "Synthetic reference review" });
  const branch = await saveSupplierBranchDraft(owner, organization, { branchName: "Synthetic Tours office",
    businessAddress: "Synthetic Pokhara office", placeKey: "pokhara", latitude: 28.26689, longitude: 83.96851,
    coordinatePrecisionMetres: 15, coordinateSource: "manual_entry", supportingEvidence: "Synthetic branch coordinates",
    coverage: [{ category: "tours-experiences", localityKeys: ["pokhara"], unitCapacity: 4, partyCapacity: 8, capabilities: [] }] });
  await submitSupplierBranch(owner, organization, branch.locationId);
  await reviewSupplierBranch(reviewer, { locationId: branch.locationId, decision: "approve", notes: "Synthetic operating scope review" });

  const draft = { ...blankDraft(), destination: { known: "pokhara", custom: "" }, startingLocation: { known: "pokhara", custom: "" },
    dateMode: "exact" as const, departure: date, departureTime: "08:00", returnDate: date, adults: 2, children: 0,
    notes: "Synthetic private itinerary notes", budgetMinor: 300_000, services: [{ ...blankService("tours-experiences"), quantity: 2,
      matchingLocation: { known: "pokhara", custom: "" }, schedule: { dates: { mode: "exact" as const, start: date, end: "", time: "09:00" }, party: { adults: 2, children: 0 } } }], step: 4 };
  const unverified = await app.provision(undefined, "Synthetic traveller without verified mobile", {}, { verifyPhone: false });
  const noMobile = headersFor({ ...unverified, id: await fixtureUserId(app.admin, unverified.email) });
  const privateDraft = await createTravelRequest(noMobile, randomUUID(), handoff);
  const savedPrivateDraft = await saveTravelRequest(noMobile, privateDraft, draft, 1);
  await expect(transitionTravelRequest(noMobile, privateDraft, "submit", savedPrivateDraft.revision))
    .rejects.toMatchObject({ code: "contact_verification_required" });
  expect((await readTravelRequest(noMobile, privateDraft)).status).toBe("draft");
  expect((await app.admin.query("SELECT 1 FROM travel_opportunity_consent WHERE request_id=$1", [privateDraft])).rowCount).toBe(0);
  async function submitRequest() {
    const id = await createTravelRequest(customer, randomUUID(), handoff);
    const seeded = await readTravelRequest(customer, id);
    expect(seeded).toMatchObject({ source: "planner", sourceListingId: null, status: "draft", draft: {
      destination: { known: "pokhara", custom: "" }, startingLocation: { known: "", custom: "" },
      budgetMinor: null, departure: "", services: [{ category: "tours-experiences", quantity: 1 }],
    } });
    expect((await app.admin.query("SELECT 1 FROM travel_opportunity_consent WHERE request_id=$1", [id])).rowCount).toBe(0);
    const saved = await saveTravelRequest(customer, id, draft, 1);
    const editor = await fetch(`${app.baseURL}/account/travel-requests/${id}/edit`, { headers: customer });
    expect(editor.status).toBe(200);
    const body = await editor.text();
    expect(body).toContain("By submitting and sharing this request, you agree to the following.");
    expect(body).toContain(packageConsentNotice);
    await transitionTravelRequest(customer, id, "submit", saved.revision);
    await drain(id);
    const consent = await app.admin.query("SELECT policy_version FROM travel_opportunity_consent WHERE request_id=$1 AND revision=$2", [id, saved.revision]);
    expect(consent.rows).toEqual([{ policy_version: packageOpportunityPolicy }]);
    return id;
  }
  // A moderated public listing and a verified branch do not alone grant package authority.
  const unqualified = await submitRequest();
  expect((await app.admin.query("SELECT id FROM supplier_opportunity WHERE request_id=$1 AND organization_id=$2", [unqualified, organization])).rowCount).toBe(0);
  await seedOperatorTotpAssurance(app, operator.id, 360);
  expect(() => qualify("approve", operator, organization, application, approved.revision)).toThrow(/recently TOTP-verified/);
  await seedOperatorTotpAssurance(app, operator.id);
  expect(() => qualify("approve", operator, organization, application, approved.revision, "tours-experiences", outsider.session)).toThrow(/must match the named reviewer/);
  expect(() => qualify("approve", operator, organization, application, approved.revision + 1)).toThrow(/exact independently approved/);
  expect(() => qualify("approve", operator, organization, application, approved.revision, "tours-experiences,transport")).toThrow(/exact independently approved/);
  expect(qualify("approve", operator, organization, application, approved.revision)).toContain("qualification approved");
  expect(qualify("approve", operator, organization, application, approved.revision)).toContain("already recorded");
  await expect(app.app.query("UPDATE consumer_package_provider SET revoked_at=clock_timestamp() WHERE false")).rejects.toMatchObject({ code: "42501" });

  const request = await submitRequest();
  const { rows: grants } = await app.admin.query<{ id: string; organization_id: string; category_id: string }>(
    "SELECT id, organization_id, category_id FROM supplier_opportunity WHERE request_id=$1", [request]);
  expect(grants).toHaveLength(1);
  expect(grants[0]).toMatchObject({ organization_id: organization, category_id: "tours-experiences" });
  const opportunity = grants[0]!.id;
  const projection = await readPackageOpportunity(owner, organization, opportunity);
  expect(projection.start).toBe("pokhara");
  expect(projection.services).toHaveLength(1);
  expect(JSON.stringify(projection)).not.toContain(traveller.email);
  expect(JSON.stringify(projection)).not.toContain(draft.notes);
  await expect(readPackageOpportunity(other, organization, opportunity)).rejects.toMatchObject({ code: "missing" });
  async function publishQuotation(opportunityId: string) {
    const target = { organizationId: organization, opportunityId };
    await writePackageQuotation(owner, { ...target, intent: "start" });
    const started = await readPackageQuotation(owner, organization, opportunityId);
    const quote = { ...started!.draft!, total: "3000", services: started!.draft!.services.map(line => ({ ...line, availability: "confirmed" as const })) };
    await writePackageQuotation(owner, { ...target, intent: "review", editVersion: started!.editVersion!, draft: quote });
    const reviewed = await readPackageQuotation(owner, organization, opportunityId);
    await writePackageQuotation(owner, { ...target, intent: "submit", editVersion: reviewed!.editVersion!, complete: true });
  }
  await publishQuotation(opportunity);
  const comparison = await readPackageComparison(customer, request);
  expect(comparison.current).toHaveLength(1);
  expect(comparison.current[0]).toMatchObject({ totalMinor: 300000, version: 1 });
  expect(JSON.stringify(comparison)).not.toContain(businessName);
  expect(JSON.stringify(comparison)).not.toContain(supplier.email);
  await expect(readPackageComparison(other, request)).rejects.toMatchObject({ code: "missing" });
  const response = await fetch(`${app.baseURL}/account/travel-requests/${request}/package-quotations`, { headers: customer });
  expect(response.status).toBe(200);
  const html = await response.text();
  expect(html).toContain("Compare package quotations");
  expect(html).not.toContain(businessName);
  expect(html).not.toContain(supplier.email);

  const base = comparison.revision;
  await expect(changeReplacementDraft(other, request, { intent: "start", base })).rejects.toMatchObject({ code: "missing" });
  for (const mode of [undefined, "shadow", "unsupported"]) {
    vi.stubEnv("GHUMIOO_REAL_WORLD_MATCHING_TEST", mode);
    try {
      await expect(changeReplacementDraft(customer, request, { intent: "start", base })).rejects.toMatchObject({ code: "missing" });
      await expect(readReplacementDraft(customer, request)).rejects.toMatchObject({ code: "missing" });
    } finally {
      vi.stubEnv("GHUMIOO_REAL_WORLD_MATCHING_TEST", "automatic");
    }
  }
  await changeReplacementDraft(customer, request, { intent: "start", base });
  await expect(readReplacementDraft(other, request)).rejects.toMatchObject({ code: "missing" });
  const replacement = await readReplacementDraft(customer, request);
  const updated = await saveTravelRequest(customer, request, { ...draft, notes: "Revised private itinerary notes" }, replacement.revision, base);
  expect((await readPackageComparison(customer, request)).current).toEqual(comparison.current);
  await changeReplacementDraft(customer, request, { intent: "submit", base, draft: updated.revision });
  const replaced = await readPackageComparison(customer, request);
  expect(replaced.revision).toBe(updated.revision);
  expect(replaced.current).toEqual([]);
  await expect(readPackageOpportunity(owner, organization, opportunity)).rejects.toMatchObject({ code: "missing" });
  await expect(readPackageQuotation(owner, organization, opportunity)).rejects.toMatchObject({ code: "missing" });
  await expect(writeCustomerPackageDecision(customer, {
    intent: "select", requestId: request, revision: base, version: 1, reference: comparison.current[0]!.reference,
  })).rejects.toMatchObject({ code: "conflict" });
  expect((await app.admin.query("SELECT version FROM consumer_package_quotation_version WHERE opportunity_id=$1", [opportunity])).rows)
    .toEqual([{ version: 1 }]);
  await drain(request);
  const { rows: replacementGrants } = await app.admin.query<{ id: string }>(
    "SELECT id FROM supplier_opportunity WHERE request_id=$1 AND revision=$2 AND organization_id=$3", [request, updated.revision, organization]);
  expect(replacementGrants).toHaveLength(1);
  await publishQuotation(replacementGrants[0]!.id);
  expect((await readPackageComparison(customer, request)).current).toHaveLength(1);

  await seedOperatorTotpAssurance(app, operator.id);
  expect(qualify("revoke", operator, organization, application, approved.revision)).toContain("qualification revoked");
  expect((await readPackageComparison(customer, request)).current).toHaveLength(0);
  expect(() => qualify("approve", operator, organization, application, approved.revision)).toThrow(/revoked qualification/);
  const { rows: audits } = await app.admin.query("SELECT action FROM audit_event WHERE resource_type='consumer_package_provider' AND resource_id=$1 ORDER BY id", [application]);
  expect(audits.map(row => row.action)).toEqual(["consumer_package_provider.approved", "consumer_package_provider.revoked"]);
}, 120_000);

test("replacement access preserves the persistent demo gate without opening hosted profiles", () => {
  const original = process.env;
  const credentials = { BETTER_AUTH_SECRET: "a".repeat(40), AUTH_MAIL_KEY: "b".repeat(64) };
  try {
    // Evaluate configuration only. These synthetic URLs are never used for connections.
    process.env = { ...credentials, NODE_ENV: "development", GHUMIOO_LOCAL_DEMO: "true",
      DATABASE_URL: `postgresql://${localDemo.runtimeRole}:fixture@${localDemo.databaseHost}${localDemo.databasePath}`,
      BETTER_AUTH_URL: localDemo.origin, SMTP_URL: localDemo.smtp, AUTH_FROM_EMAIL: "accounts@example.test" };
    expect(replacementEnabled()).toBe(true);
    process.env = { ...credentials, NODE_ENV: "production", VERCEL: "1", VERCEL_TARGET_ENV: "preview",
      DATABASE_URL: "postgresql://fixture@database.example.invalid/fixture_test?sslmode=verify-full",
      BETTER_AUTH_URL: "https://app.example.invalid", SMTP_URL: "smtps://fixture:fixture@mail.example.invalid",
      AUTH_FROM_EMAIL: "accounts@example.com", CRON_SECRET: "c".repeat(40),
      AUTH_LOCAL_TEST_MODE: "true", OPPORTUNITY_ISOLATED_TEST_ENABLED: "true", GHUMIOO_REAL_WORLD_MATCHING_TEST: "automatic" };
    expect(replacementEnabled()).toBe(false);
  } finally {
    process.env = original;
  }
});
