import { setTimeout as delay } from "node:timers/promises";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { testOpportunityPolicy, type OpportunityCategory } from "@/features/opportunities/contract";
import { emptyQuotation } from "@/features/quotations/contract";
import { customerComparisonPath, customerOfferPath } from "@/features/quotations/customer-comparison";
import { changeOpportunityConsent } from "@/server/opportunities/consent";
import { createOpportunityGrant, revokeOpportunityGrant } from "@/server/opportunities/operations";
import { listSupplierOpportunities, readSupplierOpportunity } from "@/server/opportunities/supplier";
import { changeCustomerSelection, readCustomerComparison, readCustomerOffer } from "@/server/quotations/customer-comparison";
import { changeQuotationOversight, readInternalQuotation, readQuotationOversight } from "@/server/quotations/oversight";
import { readPublicationQueue, readPublicationReview, reviewAnonymousOffer } from "@/server/quotations/publication";
import { readQuotation, writeQuotation } from "@/server/quotations/quotations";
import { changeReplacementDraft, readReplacementDraft, readTravelRequest, saveTravelRequest, transitionTravelRequest } from "@/server/travel-requests/requests";
import { startFoundation } from "../support/foundation";
import { approveFixtureSupplier, fixtureUserId, submittedFixture } from "../support/opportunities";

vi.mock(import("@/server/opportunities/policy"), async (original) => ({ ...await original(), customerQuotationComparisonEnabled: vi.fn(() => true) }));

type Identity = Awaited<ReturnType<typeof identity>>;
type Supplier = Awaited<ReturnType<typeof supplier>>;
const hidden = { code: "missing" };
const conflict = { code: "conflict" };
const transportLine = { category: "transport", quantity: 1, destination: "pokhara" } as const;
const busLine = { category: "bus-rentals", quantity: 1, destination: "pokhara" } as const;
let app: Awaited<ReturnType<typeof startFoundation>>;
let operator: Identity, reviewer: Identity, customer: Identity, outsider: Identity;
let transfer: Supplier, rival: Supplier, bus: Supplier, hotel: Supplier;

async function identity(name: string) {
  const actor = await app.provision(undefined, name);
  return { ...actor, id: await fixtureUserId(app.admin, actor.email), name };
}
async function supplier(name: string, category: OpportunityCategory) {
  const actor = await identity(name);
  const organizationId = await approveFixtureSupplier(app.admin, actor.id, name, [{ category, destinations: ["pokhara"] }]);
  return { ...actor, organizationId, category };
}

beforeAll(async () => {
  app = await startFoundation(3197, true, true, false, true, true);
  for (const [key, value] of Object.entries(app.env)) if (value) vi.stubEnv(key, value);
  [operator, reviewer, customer, outsider, transfer, rival, bus, hotel] = await Promise.all([
    identity("Foundation platform operator"), identity("Assigned fixture reviewer"), identity("Private traveller for comparison"), identity("Other traveller"),
    supplier("Private Fixture Van", "transport"), supplier("Private Rival Van", "transport"),
    supplier("Private Fixture Bus", "bus-rentals"), supplier("Private Fixture Hotel", "hotels-stays"),
  ]);
  await app.admin.query("INSERT INTO platform_administrator (user_id) VALUES ($1)", [operator.id]);
});
afterAll(async () => {
  await app?.close();
  vi.unstubAllEnvs();
});

const mutation = ({ session }: Pick<Identity, "session">) => {
  const headers = new Headers(session);
  headers.set("Origin", app.baseURL);
  return headers;
};

function consent(id: string, decision: "agree" | "withdraw", owner = customer) {
  return changeOpportunityConsent(mutation(owner), { id, revision: 1, policy: testOpportunityPolicy, decision });
}
function assign(request: string, category: OpportunityCategory) {
  return app.admin.query(
    `INSERT INTO anonymous_offer_reviewer (user_id, request_id, request_revision, category_id, auth_generation)
     SELECT id, $2, 1, $3, decision_auth_generation FROM "user" WHERE id = $1`, [reviewer.id, request, category],
  );
}
function review(sourceId: string, version: number, decision: "publish" | "hold" | "reject" | "unpublish", actor = reviewer) {
  return reviewAnonymousOffer(mutation(actor), { sourceId, version, decision });
}

async function prepare(requestId: string, account: Supplier) {
  const { session, organizationId, category } = account;
  const opportunityId = await createOpportunityGrant(mutation(operator), { requestId, organizationId, revision: 1, category });
  const read = () => readQuotation(session, organizationId, opportunityId);
  const write = (operation: Record<string, unknown>) => writeQuotation(mutation(account), { ...operation, organizationId, opportunityId });
  await write({ intent: "start" });
  const { rows: [quote] } = await app.admin.query<{ id: string }>("SELECT id FROM supplier_quotation WHERE opportunity_id = $1", [opportunityId]);
  const { projection } = await read();
  const lodging = category === "hotels-stays";
  const details: Record<string, string> = lodging
    ? { room: "Twin", occupancy: "2", nights: "1", meals: "Breakfast" }
    : { subtype: category === "transport" ? "Van" : "Coach", seats: "24", route: "One way", driver: "Included", fuel: "Included" };
  const draft = { ...emptyQuotation(projection), details, confirmed: true,
    serviceDate: projection.dates.mode === "exact" ? projection.dates.start : "",
    availabilityConditions: projection.dates.mode === "flexible" ? "Subject to reconfirmation when dates are selected." : "",
    terms: lodging ? "Check-in after 2 pm." : "Pickup time to be agreed.",
    inclusions: lodging ? "Breakfast included." : "Driver and fuel included.",
  };
  return { opportunityId, sourceId: quote!.id, read, write, draft,
    submit: async (unitPrice: string, overrides: Partial<typeof draft> = {}) => {
      expect(await write({ intent: "review", editVersion: (await read()).editVersion, draft: { ...draft, unitPrice, ...overrides } })).toEqual({});
      await write({ intent: "submit", editVersion: (await read()).editVersion });
    },
  };
}

test("publishes only reviewed mobility bids and sends independent safe payloads to both sides", async () => {
  const id = await submittedFixture(app.admin, customer.id, [{ category: "hotels-stays", quantity: 2 }, transportLine, busLine], { exact: true });
  const compare = () => readCustomerComparison(customer.session, id);
  expect(await compare()).toMatchObject({ status: "consent-required", count: 0 });
  await expect(readCustomerComparison(outsider.session, id)).rejects.toMatchObject(hidden);
  await consent(id, "agree");
  expect(await compare()).toMatchObject({ status: "awaiting-match", count: 0 });
  const [van, coach, lodging] = await Promise.all([prepare(id, transfer), prepare(id, bus), prepare(id, hotel)]);
  await Promise.all([van.submit("1250.25"), coach.submit("2200"), lodging.submit("999")]);
  expect(await compare()).toMatchObject({ status: "matching", count: 0 });
  expect(await readPublicationQueue(operator.session)).toEqual([]);
  await expect(review(van.sourceId, 1, "publish", operator)).rejects.toMatchObject(hidden);
  await assign(id, "transport");
  await assign(id, "bus-rentals");
  await expect(readPublicationReview(reviewer.session, lodging.sourceId)).rejects.toMatchObject(hidden);
  await expect(readPublicationReview(outsider.session, van.sourceId)).rejects.toMatchObject(hidden);
  await expect(reviewAnonymousOffer(reviewer.session, { sourceId: van.sourceId, version: 1, decision: "publish" })).rejects.toMatchObject({ code: "forbidden" });
  const decisions = await Promise.all([review(van.sourceId, 1, "publish"), review(van.sourceId, 1, "publish")]);
  expect(decisions.filter(({ changed }) => changed)).toHaveLength(1);
  await review(coach.sourceId, 1, "publish");

  const comparison = await compare();
  expect(comparison).toMatchObject({ count: 2, lines: [
    { category: "hotels-stays", quotations: [] },
    { category: "transport", quotations: [{ version: 1, price: { totalMinor: 125025 } }] },
    { category: "bus-rentals", quotations: [{ version: 1, price: { totalMinor: 220000 } }] },
  ] });
  const first = comparison.lines[1]!.quotations[0]!;
  const second = comparison.lines[2]!.quotations[0]!;
  const sensitive = [transfer.name, bus.name, hotel.name, van.sourceId, coach.sourceId, transfer.organizationId, van.opportunityId,
    customer.id, reviewer.id, "Private customer note", "sourceId", "supplier_total_minor", "submittedBy"];
  for (const value of sensitive) expect(JSON.stringify(comparison)).not.toContain(value);
  const path = customerComparisonPath(id);
  for (const response of await Promise.all([
    fetch(new URL(path, app.baseURL), { headers: customer.session }),
    fetch(new URL(customerOfferPath(id, first.id, 1), app.baseURL), { headers: { ...Object.fromEntries(customer.session), RSC: "1" } }),
  ])) {
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    const body = await response.text();
    expect(body).toContain(first.label);
    for (const value of sensitive) expect(body).not.toContain(value);
  }
  expect((await fetch(new URL(customerOfferPath(id, van.sourceId, 1), app.baseURL), { headers: customer.session })).status).toBe(404);
  const offerPath = customerOfferPath(id, first.id, 1);
  const entry = await fetch(app.baseURL + offerPath, { redirect: "manual" });
  expect(entry.status).toBe(307);
  const login = new URL(entry.headers.get("location")!, app.baseURL);
  expect(login.pathname).toBe("/login");
  expect(login.searchParams.get("next")).toBe(offerPath);
  const signedIn = await app.signIn(customer.email, app.newIp());
  expect((await fetch(app.baseURL + offerPath, { headers: signedIn.session })).status).toBe(200);
  expect((await fetch(app.baseURL + offerPath, { headers: outsider.session })).status).toBe(404);
  expect((await fetch(app.baseURL + customerOfferPath(id, "invalid", 1), { headers: customer.session })).status).toBe(404);

  const command = { requestId: id, revision: 1, category: "transport", change: 0, offer: { id: first.id, version: 1 } };
  await expect(changeCustomerSelection(mutation(outsider), command)).rejects.toMatchObject(hidden);
  await expect(changeCustomerSelection(mutation(customer), { ...command, offer: { id: second.id, version: 1 } })).rejects.toMatchObject(conflict);
  await expect(changeCustomerSelection(mutation(customer), { ...command, offer: { id: van.sourceId, version: 1 } })).rejects.toMatchObject(conflict);
  const writes = await Promise.allSettled([changeCustomerSelection(mutation(customer), command), changeCustomerSelection(mutation(customer), command)]);
  expect(writes.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
  await changeCustomerSelection(mutation(customer), { ...command, category: "bus-rentals", offer: { id: second.id, version: 1 } });
  expect((await compare()).summary).toMatchObject({ totalMinor: 345025, selected: [{ category: "transport" }, { category: "bus-rentals" }] });
  const supplierResponse = await van.read();
  expect(supplierResponse.revisions[0]?.publication).toBe("Published");
  for (const forbidden of [customer.name, customer.id, first.id, bus.name, "450000", "customerPreference"]) {
    expect(JSON.stringify(supplierResponse)).not.toContain(forbidden);
  }
  await expect(readSupplierOpportunity(bus.session, bus.organizationId, van.opportunityId)).rejects.toMatchObject(hidden);
  await expect(readCustomerOffer(outsider.session, id, first.id, "1")).rejects.toMatchObject(hidden);
  await expect(readCustomerOffer(customer.session, id, first.id, "01")).rejects.toMatchObject(hidden);
});

test("holds unsafe terms, invalidates revised offers and never resurrects earlier versions", async () => {
  const id = await submittedFixture(app.admin, customer.id, [transportLine]);
  await consent(id, "agree");
  await assign(id, "transport");
  const [work, unsafe] = await Promise.all([prepare(id, transfer), prepare(id, rival)]);
  await Promise.all([work.submit("1250"), unsafe.submit("950", { terms: "Meet at Private Street 66 or call 555555555" })]);
  expect((await readPublicationReview(reviewer.session, unsafe.sourceId)).preview).toBeNull();
  await expect(review(unsafe.sourceId, 1, "publish")).rejects.toMatchObject({ code: "invalid" });
  await review(unsafe.sourceId, 1, "hold");
  await expect(review(unsafe.sourceId, 1, "publish")).rejects.toMatchObject(conflict);
  await review(work.sourceId, 1, "publish");
  const compared = () => readCustomerComparison(customer.session, id);
  const initial = (await compared()).lines[0]!.quotations[0]!;
  const choose = (change: number, version: number) => changeCustomerSelection(mutation(customer), {
    requestId: id, revision: 1, category: "transport", change, offer: { id: initial.id, version },
  });
  await choose(0, 1);
  await work.write({ intent: "revise", version: 1, editVersion: (await work.read()).editVersion });
  expect((await compared()).count).toBe(1);
  await work.submit("1300");
  expect((await compared()).count).toBe(0);
  await expect(choose(1, 1)).rejects.toMatchObject(conflict);
  await expect(review(work.sourceId, 1, "publish")).rejects.toMatchObject(conflict);
  await review(work.sourceId, 2, "publish");
  expect(await compared()).toMatchObject({ lines: [{ selection: { status: "revised" }, quotations: [{ id: initial.id, version: 2 }] }] });
  await choose(1, 2);
  await review(work.sourceId, 2, "unpublish");
  await expect(readCustomerOffer(customer.session, id, initial.id, "2")).rejects.toMatchObject(hidden);
  await expect(review(work.sourceId, 2, "publish")).rejects.toMatchObject(conflict);
  expect(await compared()).toMatchObject({ count: 0, summary: { needsReview: 1, totalMinor: 0 } });
  await work.write({ intent: "withdraw", version: 2, editVersion: (await work.read()).editVersion });
  expect((await compared()).count).toBe(0);
  await revokeOpportunityGrant(mutation(operator), id, work.opportunityId);
  await expect(work.read()).rejects.toMatchObject(hidden);
  await consent(id, "withdraw");
  expect(await compared()).toMatchObject({ status: "closed", count: 0 });
});

test("customer verification loss and suspension permanently close existing supplier grants", async () => {
  for (const field of ["verification", "suspension"] as const) {
    const owner = await identity("Traveller authorization fixture");
    const id = await submittedFixture(app.admin, owner.id, [transportLine]);
    await consent(id, "agree", owner);
    const work = await prepare(id, transfer);
    await work.submit("850");
    expect((await listSupplierOpportunities(transfer.session, transfer.organizationId)).rows.some(row => row.id === work.opportunityId)).toBe(true);
    const flag = field === "verification" ? '"emailVerified"' : "status";
    const down = field === "verification" ? false : "suspended";
    const up = field === "verification" ? true : "active";
    await app.admin.query(`UPDATE "user" SET ${flag} = $2 WHERE id = $1`, [owner.id, down]);
    await expect(readCustomerComparison(owner.session, id)).rejects.toMatchObject({ code: "unauthenticated" });
    expect((await listSupplierOpportunities(transfer.session, transfer.organizationId)).rows.some(row => row.id === work.opportunityId)).toBe(false);
    await expect(readSupplierOpportunity(transfer.session, transfer.organizationId, work.opportunityId)).rejects.toMatchObject(hidden);
    await expect(work.write({ intent: "start" })).rejects.toMatchObject(hidden);
    await app.admin.query(`UPDATE "user" SET ${flag} = $2 WHERE id = $1`, [owner.id, up]);
    await expect(work.read()).rejects.toMatchObject(hidden);
    await expect(createOpportunityGrant(mutation(operator), { requestId: id, revision: 1, organizationId: transfer.organizationId, category: "transport" })).rejects.toMatchObject(conflict);
  }
});

test("rechecks scope after a quote lock wait and denies immutable-record edits", async () => {
  const id = await submittedFixture(app.admin, customer.id, [transportLine]);
  await consent(id, "agree");
  await assign(id, "transport");
  const work = await prepare(id, transfer);
  await work.submit("850");
  const db = await app.admin.connect();
  try {
    await db.query("BEGIN");
    await db.query("SELECT 1 FROM supplier_quotation WHERE id = $1 FOR UPDATE", [work.sourceId]);
    const attempt = expect(review(work.sourceId, 1, "publish")).rejects.toMatchObject(conflict);
    await delay(100);
    await db.query(
      `INSERT INTO supplier_quotation_revision (quotation_id, version, source_edit_version, offer, quantity, unit_price_minor, charge_minor, submitted_by, valid_until)
       SELECT quotation_id, 2, source_edit_version + 1, offer, quantity, unit_price_minor + 1, charge_minor, submitted_by, valid_until
       FROM supplier_quotation_revision WHERE quotation_id = $1 AND version = 1`, [work.sourceId],
    );
    await db.query("COMMIT");
    await attempt;
  } finally {
    await db.query("ROLLBACK");
    db.release();
  }
  expect((await readCustomerComparison(customer.session, id)).count).toBe(0);
  await review(work.sourceId, 2, "publish");
  for (const sql of [
    "UPDATE anonymous_offer_version SET customer_unit_minor = 1",
    "DELETE FROM anonymous_offer_review",
    "UPDATE anonymous_offer_reviewer SET revoked_at = now()",
    "UPDATE supplier_opportunity SET customer_auth_generation = 0",
    "UPDATE customer_offer_preference SET change_number = 10",
    "INSERT INTO customer_quotation_selection (quotation_id) VALUES (NULL)",
  ]) await expect(app.app.query(sql)).rejects.toMatchObject({ code: "42501" });
  await app.admin.query("UPDATE anonymous_offer_reviewer SET revoked_at = now() WHERE request_id = $1", [id]);
  await expect(review(work.sourceId, 2, "unpublish")).rejects.toMatchObject(hidden);
});

test("reconciles an exact legacy preference only after authorized publication", async () => {
  const id = await submittedFixture(app.admin, customer.id, [transportLine]);
  await consent(id, "agree");
  await assign(id, "transport");
  const work = await prepare(id, transfer);
  await work.submit("930");
  await app.admin.query(
    `INSERT INTO customer_quotation_selection (request_id, customer_id, request_revision, category_id, change_number, opportunity_id,
       quotation_id, quotation_version, customer_auth_generation, submitter_auth_generation, membership_auth_generation)
     SELECT $1, u.id, 1, 'transport', 1, b.opportunity_id, b.id, 1, u.decision_auth_generation, s.decision_auth_generation, m.decision_auth_generation
     FROM "user" u CROSS JOIN supplier_quotation b
     JOIN supplier_quotation_revision r ON (r.quotation_id, r.version) = (b.id, 1)
     JOIN "user" s ON s.id = r.submitted_by
     JOIN organization_membership m ON (m.organization_id, m.user_id) = (b.organization_id, s.id)
     WHERE u.id = $2 AND b.id = $3`, [id, customer.id, work.sourceId],
  );
  expect(await readCustomerComparison(customer.session, id)).toMatchObject({ count: 0, summary: { totalMinor: 0, needsReview: 1 } });
  await review(work.sourceId, 1, "publish");
  const result = await readCustomerComparison(customer.session, id);
  expect(result).toMatchObject({ count: 1, summary: { totalMinor: 93000 }, lines: [{ selection: { status: "selected" } }] });
  expect(JSON.stringify(result)).not.toContain(work.sourceId);
});
test("a replacement revision cannot reveal an offer from the prior submitted revision", async () => {
  const id = await submittedFixture(app.admin, customer.id, [{ category: "transport", quantity: 1, destination: "pokhara" }]);
  await consent(id, "agree");
  const work = await prepare(id, transfer);
  await work.submit("850");
  await assign(id, "transport");
  await review(work.sourceId, 1, "publish");
  const comparison = await readCustomerComparison(customer.session, id);
  expect(comparison.count).toBe(1);
  const offer = comparison.lines[0]!.quotations[0]!;

  const owner = mutation(customer);
  const decide = { requestId: id, revision: 1, category: "transport", change: 0, offer: { id: offer.id, version: offer.version } };
  await changeCustomerSelection(owner, decide);
  const start = { intent: "start", base: 1 };
  await expect(changeReplacementDraft(mutation(outsider), id, start)).rejects.toMatchObject({ code: "missing" });
  await Promise.all([changeReplacementDraft(owner, id, start), changeReplacementDraft(owner, id, start)]);
  const first = await readReplacementDraft(customer.session, id);
  await expect(readReplacementDraft(operator.session, id)).rejects.toMatchObject({ code: "missing" });
  expect(first).toMatchObject({ baseRevision: 1, revision: 2, draft: { step: 0 } });
  const edits = await Promise.allSettled([
    saveTravelRequest(owner, id, { ...first.draft, adults: 4 }, 2, 1),
    saveTravelRequest(owner, id, { ...first.draft, adults: 3 }, 2, 1),
  ]);
  expect(edits.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
  expect(edits.find(({ status }) => status === "rejected")).toMatchObject({ reason: { code: "conflict" } });
  await expect(changeReplacementDraft(owner, id, { intent: "submit", base: 1, draft: 2 })).rejects.toMatchObject({ code: "conflict" });
  expect((await readCustomerComparison(customer.session, id)).summary.totalMinor).toBe(85_000);
  await changeReplacementDraft(owner, id, { intent: "discard", base: 1, draft: 3 });
  expect((await readTravelRequest(customer.session, id)).revision).toBe(1);
  await expect(readReplacementDraft(customer.session, id)).rejects.toMatchObject({ code: "missing" });
  await changeReplacementDraft(owner, id, start);
  const second = await readReplacementDraft(customer.session, id);
  expect(second.revision).toBe(4);
  const changed = await saveTravelRequest(owner, id, { ...second.draft, budgetMinor: 700_000 }, second.revision, 1);
  await changeReplacementDraft(owner, id, { intent: "submit", base: 1, draft: changed.revision });
  expect(await readCustomerComparison(customer.session, id)).toMatchObject({
    status: "consent-required", count: 0, revision: changed.revision,
    summary: { totalMinor: 0, budgetMinor: 700_000, needsReview: 0 },
  });
  await expect(changeCustomerSelection(owner, decide)).rejects.toMatchObject({ code: "conflict" });
  await expect(work.read()).rejects.toMatchObject({ code: "missing" });
  await expect(readCustomerOffer(customer.session, id, offer.id, String(offer.version))).rejects.toMatchObject({ code: "missing" });
  expect((await app.admin.query("SELECT version FROM supplier_quotation_revision WHERE quotation_id = $1", [work.sourceId])).rows).toEqual([{ version: 1 }]);
  expect((await app.admin.query("SELECT offer_version AS quotation_version FROM customer_offer_preference WHERE request_id = $1", [id])).rows)
    .toEqual([{ quotation_version: 1 }]);

  await changeReplacementDraft(owner, id, { intent: "start", base: changed.revision });
  await transitionTravelRequest(customer.session, id, "cancel", changed.revision);
  await expect(readCustomerComparison(customer.session, id)).rejects.toMatchObject({ code: "missing" });
  await expect(readReplacementDraft(customer.session, id)).rejects.toMatchObject({ code: "missing" });
  expect((await readTravelRequest(customer.session, id)).status).toBe("cancelled");
});


test("published offers and preferences fail closed on supplier eligibility loss and expiry", async () => {
  const id = await submittedFixture(app.admin, customer.id, [transportLine]);
  await consent(id, "agree");
  await assign(id, "transport");
  const work = await prepare(id, transfer);
  await work.submit("850");
  await review(work.sourceId, 1, "publish");
  const compare = () => readCustomerComparison(customer.session, id);
  const option = (await compare()).lines[0]!.quotations[0]!;
  const select = (change: number) => changeCustomerSelection(mutation(customer), {
    requestId: id, revision: 1, category: "transport", change, offer: { id: option.id, version: 1 },
  });
  await select(0);
  await app.admin.query("UPDATE organization SET status = 'suspended' WHERE id = $1", [transfer.organizationId]);
  try {
    await expect(readCustomerOffer(customer.session, id, option.id, "1")).rejects.toMatchObject(hidden);
    await expect(select(1)).rejects.toMatchObject(conflict);
    await expect(work.read()).rejects.toMatchObject(hidden);
  } finally {
    await app.admin.query("UPDATE organization SET status = 'active' WHERE id = $1", [transfer.organizationId]);
  }
  await app.admin.query(
    `UPDATE anonymous_offer_version SET published_at = now() - interval '2 days', valid_until = now() - interval '1 day' WHERE offer_id = $1`,
    [option.id],
  );
  expect(await compare()).toMatchObject({ count: 0, summary: { needsReview: 1 }, lines: [{ selection: { status: "expired" } }] });
  await expect(select(1)).rejects.toMatchObject(conflict);
});

test("automatically publishes exact immutable versions and restricts exception decisions", async () => {
  const id = await submittedFixture(app.admin,customer.id,[transportLine,busLine,{category:"hotels-stays",quantity:2}]);
  await consent(id,"agree");
  const [van,coach,lodging] = await Promise.all([prepare(id,transfer),prepare(id,bus),prepare(id,hotel)]);
  await app.admin.query(
    `INSERT INTO quotation_fixture_staff (user_id,auth_generation,can_read,can_decide,can_suspend)
     SELECT id,decision_auth_generation,true,id=$1::text,id=$1::text FROM "user" WHERE id IN ($1,$2,$3)`,
    [reviewer.id,outsider.id,transfer.id],
  );
  vi.stubEnv("GHUMIOO_GEO_FIXTURES","automatic");
  vi.stubEnv("GHUMIOO_AUTO_QUOTATION_FIXTURES","true");
  const compare = () => readCustomerComparison(customer.session,id);
  const internal = (quote = van,version?: number) => readInternalQuotation(reviewer.session,quote.sourceId,version);
  const decision = (version: number,sequence: number,action: string,reason: string | null,actor = reviewer) =>
    changeQuotationOversight(mutation(actor),{id:van.sourceId,version,sequence,action,reason});
  try {
    expect(await van.write({intent:"review",editVersion:(await van.read()).editVersion,draft:{...van.draft,unitPrice:"0"}}))
      .toMatchObject({errors:{unitPrice:expect.any(String)}});
    expect((await van.read()).revisions).toHaveLength(0);
    await van.write({intent:"review",editVersion:(await van.read()).editVersion,draft:{...van.draft,unitPrice:"1250.25"}});
    const submit = {intent:"submit",editVersion:(await van.read()).editVersion};
    await app.admin.query(`CREATE FUNCTION reject_quotation_fixture_5c2r2() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.quotation_id = '${van.sourceId}'::uuid THEN RAISE EXCEPTION 'Fixture transaction failure'; END IF;
      RETURN NEW; END $$;
      CREATE TRIGGER reject_quotation_fixture_5c2r2 BEFORE INSERT ON quotation_publication_event
      FOR EACH ROW EXECUTE FUNCTION reject_quotation_fixture_5c2r2()`);
    try {
      await expect(van.write(submit)).rejects.toThrow("Fixture transaction failure");
      expect((await van.read()).review).not.toBeNull();
      expect((await van.read()).revisions).toHaveLength(0);
      expect((await compare()).count).toBe(0);
    } finally {
      await app.admin.query("DROP TRIGGER reject_quotation_fixture_5c2r2 ON quotation_publication_event; DROP FUNCTION reject_quotation_fixture_5c2r2()");
    }
    await Promise.all([van.write(submit),van.write(submit),coach.submit("2500"),lodging.submit("1200")]);
    const comparison = await compare();
    expect(comparison).toMatchObject({count:2});
    const first = comparison.lines.find(line => line.category === "transport")!.quotations[0]!;
    const coachOffer = comparison.lines.find(line => line.category === "bus-rentals")!.quotations[0]!;
    expect(first).toMatchObject({version:1,price:{totalMinor:125025}});
    expect(JSON.stringify(comparison)).not.toContain(transfer.name);
    expect(JSON.stringify(comparison)).not.toContain(van.sourceId);
    expect(await internal()).toMatchObject({publication:"published",scope:{organization:transfer.name},
      history:[{sequence:1,principal:"system",staffId:null,state:"published"}],versions:[{version:1}],preview:expect.any(Object)});
    expect(await internal(lodging)).toMatchObject({publication:"held",preview:null,history:[{reason:"category_unavailable"}]});
    expect(await readQuotationOversight(reviewer.session,{request:id.slice(0,8),category:"hotels-stays",publication:"held"}))
      .toMatchObject({rows:[{id:lodging.sourceId}],hasNext:false});
    await expect(readQuotationOversight(operator.session,{})).rejects.toMatchObject(hidden);
    await expect(readInternalQuotation(transfer.session,van.sourceId,1)).rejects.toMatchObject(hidden);
    await expect(readQuotation(bus.session,bus.organizationId,van.opportunityId)).rejects.toMatchObject(hidden);
    await expect(decision(1,1,"hold","policy_concern",outsider)).rejects.toMatchObject(hidden);
    expect(await readInternalQuotation(outsider.session,van.sourceId,1)).toMatchObject({staff:{canDecide:false,canSuspend:false}});

    const input = {requestId:id,revision:1,category:"transport",change:0,offer:{id:first.id,version:1}};
    await changeCustomerSelection(mutation(customer),input);
    await Promise.all([decision(1,1,"hold","policy_concern"),decision(1,1,"hold","policy_concern")]);
    expect((await compare()).count).toBe(1);
    await expect(readCustomerOffer(customer.session,id,first.id,"1")).rejects.toMatchObject(hidden);
    const resolutions = await Promise.allSettled([decision(1,2,"release",null),decision(1,2,"reject","policy_concern")]);
    expect(resolutions.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect((await internal()).history).toHaveLength(3);

    await van.write({intent:"revise",version:1,editVersion:(await van.read()).editVersion});
    await van.submit("1450");
    const second = (await compare()).lines.find(line => line.category === "transport")!.quotations[0]!;
    expect(second).toMatchObject({id:first.id,version:2,price:{totalMinor:145000}});
    await van.write({intent:"revise",version:2,editVersion:(await van.read()).editVersion});
    const privateTerm = "A scenic detour fee is payable separately.";
    await van.submit("1700",{terms:privateTerm});
    expect(await internal()).toMatchObject({version:3,publication:"held",preview:null,history:[{reason:"unsupported_terms"}]});
    expect((await internal()).internal.offer?.terms).toBe(privateTerm);
    expect(await internal(van,2)).toMatchObject({status:"superseded"});
    await expect(decision(3,1,"release",null)).rejects.toMatchObject({code:"invalid"});
    await expect(decision(2,1,"suspend","policy_concern")).rejects.toMatchObject(conflict);
    await decision(3,1,"reject","material_terms");
    expect((await van.read()).revisions[0]?.publication).toBe("Correction required");
    await expect(readCustomerOffer(customer.session,id,second.id,"2")).rejects.toMatchObject(hidden);
    expect((await compare()).count).toBe(1);

    await app.admin.query(`UPDATE "user" SET status = 'suspended' WHERE id = $1`,[bus.id]);
    expect((await compare()).count).toBe(0);
    await app.admin.query(`UPDATE "user" SET status = 'active' WHERE id = $1`,[bus.id]);
    expect((await compare()).count).toBe(0);
    await expect(readCustomerOffer(customer.session,id,coachOffer.id,"1")).rejects.toMatchObject(hidden);
    const reinstated = await app.signIn(bus.email,bus.ip);
    bus.session = reinstated.session;
    const reviseCoach = (command: Record<string,unknown>) => writeQuotation(mutation(bus),{
      ...command,organizationId:bus.organizationId,opportunityId:coach.opportunityId,
    });
    const readCoach = () => readQuotation(bus.session,bus.organizationId,coach.opportunityId);
    await reviseCoach({intent:"revise",version:1,editVersion:(await readCoach()).editVersion});
    await reviseCoach({intent:"review",editVersion:(await readCoach()).editVersion,draft:{...coach.draft,unitPrice:"2900"}});
    await reviseCoach({intent:"submit",editVersion:(await readCoach()).editVersion});
    expect((await compare()).count).toBe(1);
    const {rows:[otherLine]} = await app.admin.query("SELECT service_line_id FROM supplier_quotation WHERE id=$1",[van.sourceId]);
    await expect(app.admin.query(`INSERT INTO quotation_publication_event (quotation_id,version,service_line_id,sequence,policy,state,reason,principal,staff_id,staff_auth_generation)
      SELECT $1,2,$2,2,'anonymous-mobility-automatic-v2','suspended','policy_concern','staff',id,decision_auth_generation FROM "user" WHERE id=$3`,
      [coach.sourceId,otherLine.service_line_id,reviewer.id])).rejects.toMatchObject({code:"23503"});
    const suspend = () => changeQuotationOversight(mutation(reviewer),{id:coach.sourceId,version:2,sequence:1,action:"suspend",reason:"policy_concern"});
    await Promise.all([suspend(),suspend()]);
    expect((await internal(coach,2)).history).toMatchObject([{state:"suspended",principal:"staff"},{state:"published",principal:"system"}]);
    expect((await compare()).count).toBe(0);
    await reviseCoach({intent:"revise",version:2,editVersion:(await readCoach()).editVersion});
    await reviseCoach({intent:"review",editVersion:(await readCoach()).editVersion,draft:{...coach.draft,unitPrice:"2990"}});
    await reviseCoach({intent:"submit",editVersion:(await readCoach()).editVersion});
    expect((await compare()).count).toBe(1);
    await app.admin.query(`UPDATE anonymous_offer_version SET published_at = now() - interval '2 days', valid_until = now() - interval '1 day'
      WHERE (source_quotation_id,version) = ($1,3)`,[coach.sourceId]);
    await app.admin.query(`UPDATE supplier_quotation_revision SET submitted_at = now() - interval '2 days', valid_until = now() - interval '1 day'
      WHERE (quotation_id,version) = ($1,3)`,[coach.sourceId]);
    expect((await compare()).count).toBe(0);
    expect(await internal(coach,3)).toMatchObject({status:"expired"});
    await consent(id,"withdraw");
    expect((await compare()).count).toBe(0);

    await expect(app.app.query("DELETE FROM quotation_publication_event WHERE false")).rejects.toMatchObject({code:"42501"});
    await expect(app.app.query("UPDATE quotation_fixture_staff SET can_suspend = true WHERE false")).rejects.toMatchObject({code:"42501"});
    await expect(app.app.query("UPDATE anonymous_offer_version SET terms = '{}' WHERE false")).rejects.toMatchObject({code:"42501"});
  } finally {
    vi.stubEnv("GHUMIOO_GEO_FIXTURES","legacy");
    vi.stubEnv("GHUMIOO_AUTO_QUOTATION_FIXTURES","false");
  }
});
