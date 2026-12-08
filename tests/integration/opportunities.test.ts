import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { matchingPath, opportunitiesPath, testOpportunityPolicy } from "@/features/opportunities/contract";
import { createTravelRequest, transitionTravelRequest } from "@/server/travel-requests/requests";
import { safeReturnPath } from "@/server/auth/return-path";
import { setOrganizationStatus, reviewSupplier } from "@/server/organizations/administration";
import { updateMembership } from "@/server/organizations/memberships";
import { changeOpportunityConsent } from "@/server/opportunities/consent";
import { createOpportunityGrant, reviewMatchingRequest, revokeOpportunityGrant } from "@/server/opportunities/operations";
import { testOpportunityAccessEnabled } from "@/server/opportunities/policy";
import { listSupplierOpportunities, readSupplierOpportunity } from "@/server/opportunities/supplier";
import { startFoundation } from "../support/foundation";
import { approveFixtureSupplier, fixtureUserId, submittedFixture } from "../support/opportunities";

let app: Awaited<ReturnType<typeof startFoundation>>;
type Identity = { id: string; session: Headers };
let operator: Identity;
let customer: Identity;
let hotel: Identity;
let transport: Identity;
let staff: Identity;
let hotelOrg: string;
let transportOrg: string;
let legacyOrg: string;
let pendingOrg: string;

beforeAll(async () => {
  app = await startFoundation(3191, true, true, true, true);
  for (const [key, value] of Object.entries(app.env)) if (value) vi.stubEnv(key, value);
  async function actor(name: string) {
    const { email, session } = await app.provision(undefined, name);
    return { id: await fixtureUserId(app.admin, email), session };
  }
  [operator, customer, hotel, transport, staff] = await Promise.all([
    actor("Fixture operator"), actor("Private traveller 123456"), actor("Fixture hotel owner"), actor("Fixture transport owner"), actor("Fixture staff"),
  ]);
  await app.admin.query("INSERT INTO platform_administrator (user_id) VALUES ($1)", [operator.id]);
  const suffix = randomUUID().slice(0, 8);
  [hotelOrg, transportOrg, legacyOrg, pendingOrg] = await Promise.all([
    approveFixtureSupplier(app.admin, hotel.id, `Hotel ${suffix}`, [
      { category: "hotels-stays", destinations: ["pokhara"] }, { category: "bus-rentals", destinations: ["pokhara"] },
    ]),
    approveFixtureSupplier(app.admin, transport.id, `Transport ${suffix}`, [{ category: "bus-rentals", destinations: ["kathmandu"] }]),
    approveFixtureSupplier(app.admin, hotel.id, `Legacy ${suffix}`, [{ category: "hotels-stays", destinations: ["pokhara"] }], { legacy: true }),
    approveFixtureSupplier(app.admin, hotel.id, `Pending ${suffix}`, [{ category: "hotels-stays", destinations: ["pokhara"] }], { eligible: false }),
  ]);
});

afterAll(async () => {
  await app?.close();
  vi.unstubAllEnvs();
});

const room = { category: "hotels-stays", quantity: 2 } as const;
const bus = { category: "bus-rentals", destination: "kathmandu", quantity: 1 } as const;
const selection = { offset: 0, historyOffset: 0 };
function mutation(identity: Identity, origin = app.baseURL) {
  const headers = new Headers(identity.session);
  headers.set("Origin", origin);
  return headers;
}
function consent(requestId: string, decision: "agree" | "withdraw" = "agree", owner = customer) {
  return changeOpportunityConsent(mutation(owner), { id: requestId, revision: 1, policy: testOpportunityPolicy, decision });
}
function grant(requestId: string, organizationId = hotelOrg, category: "hotels-stays" | "bus-rentals" = "hotels-stays") {
  return createOpportunityGrant(mutation(operator), { requestId, organizationId, revision: 1, category });
}

async function candidatesFor(requestId: string, ids: string[], category?: "bus-rentals") {
  let offset = 0;
  const candidates = [];
  for (;;) {
    const page = await reviewMatchingRequest(operator.session, requestId, { ...selection, category, offset });
    candidates.push(...page.candidates.filter(({ id }) => ids.includes(id)));
    if (!page.hasNext || candidates.length === ids.length || offset >= 10_000) return candidates;
    offset += 20;
  }
}

test("single-category matching explains verification, eligibility and legacy exclusions", async () => {
  const id = await submittedFixture(app.admin, customer.id, [room]);
  const review = await reviewMatchingRequest(operator.session, id, selection);
  expect(review.categories).toEqual(["hotels-stays"]);
  expect(await candidatesFor(id, [hotelOrg, legacyOrg, pendingOrg])).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: hotelOrg, eligible: true, reasons: [] }),
    expect.objectContaining({ id: legacyOrg, eligible: false, reasons: ["structured_coverage_required"] }),
    expect.objectContaining({ id: pendingOrg, eligible: false, reasons: ["verification_required", "commercial_eligibility_required"] }),
  ]));
  expect(review.projection).toBeUndefined();
  await expect(grant(id)).rejects.toMatchObject({ code: "forbidden" });
  await expect(changeOpportunityConsent(mutation(customer), { id, revision: 1, policy: "unapproved", decision: "agree" }))
    .rejects.toMatchObject({ code: "invalid" });
  await expect(changeOpportunityConsent(mutation(transport), { id, revision: 1, policy: testOpportunityPolicy, decision: "agree" }))
    .rejects.toMatchObject({ code: "missing" });
  await consent(id);
  await expect(grant(id, legacyOrg)).rejects.toMatchObject({ code: "forbidden" });
  await expect(grant(id, pendingOrg)).rejects.toMatchObject({ code: "forbidden" });
  await expect(grant(id, transportOrg)).rejects.toMatchObject({ code: "forbidden" });
});

test("filtered matching and grant issuance apply room limits and recipient eligibility", async () => {
  const name = `Small lodge ${randomUUID()}`;
  const [owner, traveller] = await Promise.all([app.provision(), app.provision()]);
  const ownerId = await fixtureUserId(app.admin, owner.email);
  const tripOwner = { id: await fixtureUserId(app.admin, traveller.email), session: traveller.session };
  const organization = await approveFixtureSupplier(app.admin, ownerId, name, [
    { category: "hotels-stays", destinations: ["pokhara"], attributes: { rooms: 1 } },
  ]);
  const request = await submittedFixture(app.admin, tripOwner.id, [room]);
  await consent(request, "agree", tripOwner);
  const filtered = await reviewMatchingRequest(operator.session, request, { ...selection, search: name, eligibility: "ineligible" });
  expect(filtered.candidates).toMatchObject([{ id: organization, reasons: ["quantity_exceeds_declared_capacity"] }]);
  const available = await reviewMatchingRequest(operator.session, request, { ...selection, search: name, eligibility: "eligible" });
  expect(available.candidates).toEqual([]);
  await expect(grant(request, organization)).rejects.toMatchObject({ code: "forbidden" });

  const withinCapacity = await submittedFixture(app.admin, tripOwner.id, [{ ...room, quantity: 1 }]);
  await consent(withinCapacity, "agree", tripOwner);
  await app.admin.query('UPDATE "user" SET "emailVerified" = false WHERE id = $1', [ownerId]);
  const noRecipient = await reviewMatchingRequest(operator.session, withinCapacity, { ...selection, search: name, eligibility: "ineligible" });
  expect(noRecipient.candidates).toMatchObject([{ id: organization, reasons: ["authorized_member_required"] }]);
  await expect(grant(withinCapacity, organization)).rejects.toMatchObject({ code: "forbidden" });
  await app.admin.query('UPDATE "user" SET "emailVerified" = true WHERE id = $1', [ownerId]);
  await expect(grant(withinCapacity, organization)).resolves.toEqual(expect.any(String));
});

test("concurrent grants are idempotent, scoped per tenant and line, and safe in HTML and audit records", async () => {
  const id = await submittedFixture(app.admin, customer.id, [room, bus], { exact: true });
  await Promise.all([consent(id), consent(id)]);
  const review = await reviewMatchingRequest(operator.session, id, { ...selection, category: "bus-rentals" });
  expect(review.categories).toEqual(["hotels-stays", "bus-rentals"]);
  expect(await candidatesFor(id, [hotelOrg, transportOrg], "bus-rentals")).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: hotelOrg, eligible: false, reasons: ["destination_outside_coverage"] }),
    expect.objectContaining({ id: transportOrg, eligible: true }),
  ]));
  const [hotelGrant, duplicate, busGrant] = await Promise.all([grant(id), grant(id), grant(id, transportOrg, "bus-rentals")]);
  expect(duplicate).toBe(hotelGrant);
  expect(await grant(id)).toBe(hotelGrant);
  expect(busGrant).not.toBe(hotelGrant);
  const found = await readSupplierOpportunity(hotel.session, hotelOrg, hotelGrant);
  expect(found.projection).toEqual({
    category: room.category, quantity: room.quantity, destinations: ["pokhara"], travellers: 6,
    dates: { mode: "exact", start: "2099-08-10", end: "2099-08-12" },
  });
  expect((await readSupplierOpportunity(transport.session, transportOrg, busGrant)).projection).toMatchObject({
    category: bus.category, destinations: ["kathmandu"],
  });
  await expect(readSupplierOpportunity(transport.session, transportOrg, hotelGrant)).rejects.toMatchObject({ code: "missing" });
  await expect(readSupplierOpportunity(transport.session, hotelOrg, hotelGrant)).rejects.toMatchObject({ code: "missing" });
  await expect(readSupplierOpportunity(hotel.session, hotelOrg, randomUUID())).rejects.toMatchObject({ code: "missing" });
  await expect(readSupplierOpportunity(new Headers(), hotelOrg, hotelGrant)).rejects.toMatchObject({ code: "unauthenticated" });

  const path = `${opportunitiesPath(hotelOrg)}/${hotelGrant}`;
  expect(safeReturnPath(path)).toBe(path);
  const response = await fetch(app.baseURL + path, { headers: hotel.session });
  const body = await response.text();
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(response.headers.get("referrer-policy")).toBe("no-referrer");
  expect(body).toContain("Pokhara");
  for (const privateValue of ["123456", id, busGrant, "450000", "150000", "09:25", "Bus Rentals", customer.id]) {
    expect(body).not.toContain(privateValue);
  }
  expect((await fetch(app.baseURL + path, { headers: transport.session })).status).toBe(404);
  const events = await app.admin.query(
    "SELECT action, metadata FROM audit_event WHERE resource_id IN ($1, $2) AND resource_type IN ('supplier_opportunity', 'opportunity_consent') ORDER BY id",
    [id, hotelGrant],
  );
  expect(events.rows).toEqual([
    { action: "opportunity_consent.granted", metadata: { revision: 1, policy: testOpportunityPolicy } },
    { action: "supplier_opportunity.created", metadata: { revision: 1, policy: testOpportunityPolicy, category: "hotels-stays" } },
  ]);
  await expect(app.app.query("SELECT * FROM audit_event LIMIT 1")).rejects.toMatchObject({ code: "42501" });
  await expect(app.app.query("UPDATE supplier_opportunity SET projection = '{}' WHERE id = $1", [hotelGrant])).rejects.toMatchObject({ code: "42501" });
});

test("closed gates, Origin checks and operator authorization fail closed", async () => {
  const id = await submittedFixture(app.admin, customer.id, [room]);
  const input = { requestId: id, revision: 1, organizationId: hotelOrg, category: room.category };
  await expect(async () => createOpportunityGrant(operator.session, input)).rejects.toMatchObject({ code: "forbidden" });
  await expect(async () => createOpportunityGrant(mutation(operator, "http://localhost:1111"), input)).rejects.toMatchObject({ code: "forbidden" });
  await expect(createOpportunityGrant(mutation(customer), input)).rejects.toMatchObject({ code: "forbidden" });
  await expect(reviewMatchingRequest(customer.session, id, selection)).rejects.toMatchObject({ code: "forbidden" });
  expect((await fetch(`${app.baseURL}${matchingPath}/${id}`, { headers: customer.session })).status).toBe(404);
  for (const segment of ["travel-requests", "grants", "supplier-organizations", "quotations", "users", "activity"]) {
    const denied = await fetch(`${app.baseURL}/operations/foundation/${segment}`, { headers: customer.session });
    expect(denied.status).toBe(404);
    expect(denied.headers.get("cache-control")).toContain("no-store");
  }
  const draft = await createTravelRequest(customer.session, randomUUID(), {});
  await expect(reviewMatchingRequest(operator.session, draft, { ...selection, historyOffset: 20 })).rejects.toMatchObject({ code: "missing" });
  await consent(id);
  const authorized = await grant(id);
  try {
    vi.stubEnv("OPPORTUNITY_ISOLATED_TEST_ENABLED", "false");
    expect(testOpportunityAccessEnabled()).toBe(false);
    await expect(readSupplierOpportunity(hotel.session, hotelOrg, authorized)).rejects.toMatchObject({ code: "missing" });
    await expect(listSupplierOpportunities(hotel.session, hotelOrg)).resolves.toMatchObject({ rows: [] });
    await expect(grant(id)).rejects.toMatchObject({ code: "forbidden" });
    vi.stubEnv("OPPORTUNITY_ISOLATED_TEST_ENABLED", "true");
    vi.stubEnv("DATABASE_URL", "postgres://127.0.0.1:55432/ghumioo_dev");
    expect(testOpportunityAccessEnabled()).toBe(false);
  } finally {
    vi.stubEnv("DATABASE_URL", app.env.DATABASE_URL);
    vi.stubEnv("OPPORTUNITY_ISOLATED_TEST_ENABLED", "true");
  }
});

test("staff role, membership revocation and organization suspension are checked on each read", async () => {
  const id = await submittedFixture(app.admin, customer.id, [room]);
  await consent(id);
  const opportunity = await grant(id);
  await app.admin.query("INSERT INTO organization_membership (organization_id, user_id, role) VALUES ($1, $2, 'member')", [hotelOrg, staff.id]);
  await expect(readSupplierOpportunity(staff.session, hotelOrg, opportunity)).rejects.toMatchObject({ code: "missing" });
  await app.admin.query("UPDATE organization_membership SET role = 'admin' WHERE organization_id = $1 AND user_id = $2", [hotelOrg, staff.id]);
  await expect(readSupplierOpportunity(staff.session, hotelOrg, opportunity)).resolves.toMatchObject({ id: opportunity });
  await app.admin.query('UPDATE "user" SET "emailVerified" = false WHERE id = $1', [staff.id]);
  await expect(readSupplierOpportunity(staff.session, hotelOrg, opportunity)).rejects.toMatchObject({ code: "unauthenticated" });
  await app.admin.query('UPDATE "user" SET "emailVerified" = true WHERE id = $1', [staff.id]);
  await updateMembership(hotel.session, hotelOrg, { userId: staff.id, change: "revoke" });
  await expect(readSupplierOpportunity(staff.session, hotelOrg, opportunity)).rejects.toMatchObject({ code: "missing" });
  await setOrganizationStatus(operator.session, { id: hotelOrg, status: "suspended" });
  await expect(readSupplierOpportunity(hotel.session, hotelOrg, opportunity)).rejects.toMatchObject({ code: "missing" });
  await setOrganizationStatus(operator.session, { id: hotelOrg, status: "active" });
  await expect(readSupplierOpportunity(hotel.session, hotelOrg, opportunity)).rejects.toMatchObject({ code: "missing" });
  await reviewSupplier(operator.session, hotelOrg, { verification: "verified", eligibility: "eligible" });
  await expect(readSupplierOpportunity(hotel.session, hotelOrg, opportunity)).rejects.toMatchObject({ code: "missing" });
  await expect(grant(id)).rejects.toMatchObject({ code: "conflict" });
});

test("operator revocation, expiry and withdrawal close existing grants without reissuance", async () => {
  const id = await submittedFixture(app.admin, customer.id, [room]);
  await consent(id);
  const opportunity = await grant(id);
  await expect(revokeOpportunityGrant(mutation(customer), id, opportunity)).rejects.toMatchObject({ code: "forbidden" });
  await Promise.all([revokeOpportunityGrant(mutation(operator), id, opportunity), revokeOpportunityGrant(mutation(operator), id, opportunity)]);
  await expect(grant(id)).rejects.toMatchObject({ code: "conflict" });
  await expect(readSupplierOpportunity(hotel.session, hotelOrg, opportunity)).rejects.toMatchObject({ code: "missing" });
  expect((await reviewMatchingRequest(operator.session, id, selection)).history).toMatchObject([{ id: opportunity, status: "revoked" }]);

  const expiring = await submittedFixture(app.admin, customer.id, [room]);
  await consent(expiring);
  const expiredGrant = await grant(expiring);
  await app.admin.query("UPDATE supplier_opportunity SET created_at = now() - interval '2 days', expires_at = now() - interval '1 day' WHERE id = $1", [expiredGrant]);
  await expect(readSupplierOpportunity(hotel.session, hotelOrg, expiredGrant)).rejects.toMatchObject({ code: "missing" });
  expect((await reviewMatchingRequest(operator.session, expiring, selection)).history).toMatchObject([{ status: "expired" }]);

  const withdrawn = await submittedFixture(app.admin, customer.id, [room]);
  await consent(withdrawn);
  const previouslyShared = await grant(withdrawn);
  await consent(withdrawn, "withdraw");
  await expect(readSupplierOpportunity(hotel.session, hotelOrg, previouslyShared)).rejects.toMatchObject({ code: "missing" });
  await expect(consent(withdrawn)).rejects.toMatchObject({ code: "conflict" });

  const old = await submittedFixture(app.admin, customer.id, [room], { old: true });
  await expect(consent(old)).rejects.toMatchObject({ code: "conflict" });
});

test("cancellation and revision replacement end access to the exact granted revision", async () => {
  const id = await submittedFixture(app.admin, customer.id, [room]);
  await consent(id);
  const opportunity = await grant(id);
  await transitionTravelRequest(customer.session, id, "cancel", 1);
  await expect(readSupplierOpportunity(hotel.session, hotelOrg, opportunity)).rejects.toMatchObject({ code: "missing" });
  expect((await reviewMatchingRequest(operator.session, id, selection)).history).toMatchObject([{ status: "closed" }]);

  const another = await app.provision(undefined, "Fixture traveller with a replacement revision");
  const revisedOwner = { id: await fixtureUserId(app.admin, another.email), session: another.session };
  const superseded = await submittedFixture(app.admin, revisedOwner.id, [room]);
  await consent(superseded, "agree", revisedOwner);
  const supersededGrant = await grant(superseded);
  // Submitted revision replacement belongs to a later workflow. Simulate its persisted result here.
  await app.admin.query(
    `INSERT INTO travel_request_revision (request_id, revision, destination, starting_location, date_mode,
      duration, adults, children, budget_mode, preferences, editor_step)
     VALUES ($1, 2, '', '', 'flexible', 1, 1, 0, 'estimate', '{}', 0)`, [superseded],
  );
  await app.admin.query("UPDATE travel_request SET revision = 2 WHERE id = $1", [superseded]);
  await expect(readSupplierOpportunity(hotel.session, hotelOrg, supersededGrant)).rejects.toMatchObject({ code: "missing" });
  await expect(grant(superseded)).rejects.toMatchObject({ code: "conflict" });
  expect((await reviewMatchingRequest(operator.session, superseded, selection)).history).toMatchObject([{ revision: 1, status: "closed" }]);
});
