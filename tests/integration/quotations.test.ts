import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { testOpportunityPolicy } from "@/features/opportunities/contract";
import { emptyQuotation, quotationPath, supplierQuotationsPath } from "@/features/quotations/contract";
import { safeReturnPath } from "@/server/auth/return-path";
import { changeOpportunityConsent } from "@/server/opportunities/consent";
import { createOpportunityGrant, revokeOpportunityGrant } from "@/server/opportunities/operations";
import { readSupplierActivity } from "@/server/opportunities/supplier";
import { reviewSupplier, setOrganizationStatus } from "@/server/organizations/administration";
import { updateMembership } from "@/server/organizations/memberships";
import { readQuotation, writeQuotation } from "@/server/quotations/quotations";
import { transitionTravelRequest } from "@/server/travel-requests/requests";
import { startFoundation } from "../support/foundation";
import { approveFixtureSupplier, fixtureUserId, submittedFixture } from "../support/opportunities";

let app: Awaited<ReturnType<typeof startFoundation>>;
type Identity = { id: string; session: Headers };
let operator: Identity;
let member: Identity;
let other: Identity;
let otherOrg: string;
const room = { category: "hotels-stays", quantity: 2 } as const;

async function identity(name: string) {
  const { email, session } = await app.provision(undefined, name);
  return { id: await fixtureUserId(app.admin, email), session };
}

beforeAll(async () => {
  app = await startFoundation(3195, true, false, false, true);
  for (const [key, value] of Object.entries(app.env)) if (value) vi.stubEnv(key, value);
  [operator, member, other] = await Promise.all([
    identity("Quotation fixture operator"), identity("Quotation fixture staff"), identity("Competing fixture supplier"),
  ]);
  await app.admin.query("INSERT INTO platform_administrator (user_id) VALUES ($1)", [operator.id]);
  otherOrg = await approveFixtureSupplier(app.admin, other.id, "Competing test rooms", [{ category: room.category, destinations: ["pokhara"] }]);
});

afterAll(async () => {
  await app?.close();
  vi.unstubAllEnvs();
});

const mutation = (actor: Identity, origin = app.baseURL) => new Headers({ Cookie: actor.session.get("Cookie")!, Origin: origin });

async function scenario() {
  const [customer, supplier] = await Promise.all([identity("Private traveller 123456"), identity("Quotation fixture supplier")]);
  const [requestId, organizationId] = await Promise.all([
    submittedFixture(app.admin, customer.id, [room, { category: "bus-rentals", quantity: 1, destination: "kathmandu" }], { exact: true }),
    approveFixtureSupplier(app.admin, supplier.id, `Fixture rooms ${randomUUID().slice(0, 8)}`, [{ category: room.category, destinations: ["pokhara"] }]),
  ]);
  const consent = (decision: "agree" | "withdraw") => changeOpportunityConsent(mutation(customer), { id: requestId, revision: 1, policy: testOpportunityPolicy, decision });
  await consent("agree");
  const grant = (orgId: string = organizationId) => createOpportunityGrant(mutation(operator), { requestId, organizationId: orgId, revision: 1, category: room.category });
  const opportunityId = await grant();
  const identifiers = { organizationId, opportunityId };
  const read = (actor = supplier) => readQuotation(actor.session, organizationId, opportunityId);
  const write = (command: Record<string, unknown>, actor = supplier) => writeQuotation(mutation(actor), { ...identifiers, ...command });
  const { projection } = await read();
  const draft = { ...emptyQuotation(projection), details: { room: "Family", occupancy: "3", nights: "2", meals: "Breakfast" },
    serviceDate: "2099-08-10", confirmed: true, unitPrice: "3250.50", charge: "250.25", chargeLabel: "Setup",
    inclusions: "Fixture breakfast", exclusions: "Fixture transfers", terms: "Check-in after 2 pm." };
  return { ...identifiers, requestId, customer, supplier, grant, consent, read, write, draft };
}

async function review(example: Awaited<ReturnType<typeof scenario>>) {
  await example.write({ intent: "start" });
  const { editVersion } = await example.read();
  expect(await example.write({ intent: "review", editVersion, draft: example.draft })).toEqual({});
  const reviewed = await example.read();
  expect(reviewed.review?.price.totalMinor).toBe(675125);
  return reviewed.editVersion!;
}

test("keeps private drafts, server-priced immutable revisions and withdrawn versions consistent on retries", async () => {
  const example = await scenario();
  const { organizationId, opportunityId, requestId, draft, read, write, supplier } = example;
  expect(await read()).toMatchObject({ draft: null, revisions: [] });
  await Promise.all([write({ intent: "start" }), write({ intent: "start" })]);
  const started = (await read()).editVersion!;
  await expect(write({ intent: "submit", editVersion: started })).rejects.toMatchObject({ code: "conflict" });
  await expect(write({ intent: "save", editVersion: started, draft: { ...draft, quantity: 1 } })).rejects.toMatchObject({ code: "invalid" });
  await expect(write({ intent: "save", editVersion: started, draft: { ...draft, totalMinor: 1 } })).rejects.toMatchObject({ code: "invalid" });
  expect((await write({ intent: "review", editVersion: started, draft: { ...draft, details: { ...draft.details, room: "Coach" }, confirmed: false } })).errors)
    .toMatchObject({ "detail-room": expect.any(String), confirmed: expect.any(String) });
  const saves = await Promise.allSettled([
    write({ intent: "save", editVersion: started, draft }),
    write({ intent: "save", editVersion: started, draft: { ...draft, inclusions: "Another session" } }),
  ]);
  expect(saves.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
  expect(saves.filter(({ status }) => status === "rejected")).toEqual([expect.objectContaining({ reason: expect.objectContaining({ code: "conflict" }) })]);
  const saved = await read();
  expect(saved.draft).toMatchObject({ details: draft.details });
  expect(saved.review).toBeNull();
  await write({ intent: "review", editVersion: saved.editVersion, draft });
  const checked = await read();
  expect(checked.review?.price).toMatchObject({ quantity: 2, subtotalMinor: 650100, totalMinor: 675125 });
  expect(checked.review?.validUntil.getTime()).toBeLessThanOrEqual(checked.expiresAt.getTime());
  const submit = { intent: "submit", editVersion: checked.editVersion };
  await Promise.all([write(submit), write(submit)]);
  const first = await read();
  expect(first.draft).toBeNull();
  expect(first.revisions).toMatchObject([{ version: 1, status: "Submitted", validUntil: checked.review?.validUntil }]);
  await write({ intent: "revise", editVersion: first.editVersion, version: 1 });
  const revised = await read();
  expect(revised.draft?.confirmed).toBe(false);
  expect(revised.revisions[0]).toEqual(first.revisions[0]);
  const activity = () => readSupplierActivity(supplier.session, organizationId);
  expect((await activity()).rows).toMatchObject([{
    id: opportunityId, quotation: { hasDraft: true, latest: { version: 1, status: "Submitted", totalMinor: 675125 } },
  }]);
  const revisionDraft = { ...draft, unitPrice: "3500.50", terms: "<script>fixture_text</script>" };
  await write({ intent: "review", editVersion: revised.editVersion, draft: revisionDraft });
  await write({ intent: "submit", editVersion: (await read()).editVersion });
  const second = await read();
  expect(second.revisions).toMatchObject([{ version: 2, status: "Submitted", price: { totalMinor: 725125 } }, { version: 1, status: "Superseded" }]);
  expect(second.revisions[1]).toMatchObject({ offer: first.revisions[0]?.offer, price: first.revisions[0]?.price });
  const path = quotationPath(organizationId, opportunityId);
  expect(safeReturnPath(path)).toBe(path);
  const response = await fetch(app.baseURL + path, { headers: supplier.session });
  const body = await response.text();
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(response.headers.get("referrer-policy")).toBe("no-referrer");
  expect(body).toContain("&lt;script&gt;fixture_text&lt;/script&gt;");
  for (const hidden of [requestId, example.customer.id, "123456", "450000", "150000", "Bus Rentals", "Kathmandu", "09:25", "<script>fixture_text</script>"]) expect(body).not.toContain(hidden);
  const queuePath = supplierQuotationsPath(organizationId);
  expect(safeReturnPath(queuePath)).toBe(queuePath);
  const queue = await fetch(app.baseURL + queuePath, { headers: supplier.session });
  expect(queue.status).toBe(200);
  expect(queue.headers.get("cache-control")).toContain("no-store");
  const queueBody = await queue.text();
  expect(queueBody).toContain("NPR 7,251.25");
  for (const protectedText of [requestId, supplier.id, "fixture_text", "Fixture breakfast", "Fixture transfers"]) {
    expect(queueBody).not.toContain(protectedText);
  }
  expect((await fetch(app.baseURL + queuePath, { headers: other.session })).status).toBe(404);
  const withdrawal = { intent: "withdraw", editVersion: second.editVersion, version: 2 };
  await Promise.all([write(withdrawal), write(withdrawal)]);
  expect((await read()).revisions).toMatchObject([{ status: "Withdrawn" }, { status: "Superseded" }]);
  expect((await activity()).rows).toMatchObject([{ quotation: { hasDraft: false, latest: { status: "Withdrawn" } } }]);
  const { rows: [quote] } = await app.admin.query("SELECT id, request_id, request_revision, application_revision, category_id, organization_id, created_by FROM supplier_quotation WHERE opportunity_id = $1", [opportunityId]);
  expect(quote).toMatchObject({ request_id: requestId, request_revision: 1, application_revision: 1, category_id: room.category,
    organization_id: organizationId, created_by: supplier.id });
  const events = await app.admin.query("SELECT action, metadata FROM audit_event WHERE resource_id = $1 ORDER BY id", [quote.id]);
  expect(events.rows.map(({ action }) => action)).toEqual(["created", "draft_saved", "reviewed", "submitted", "revised", "reviewed", "submitted", "withdrawn"].map((action) => `supplier_quotation.${action}`));
  expect(events.rows[3]?.metadata).toEqual({ category: room.category, version: 1 });
});

test("denies manipulated identifiers, competing offers and unauthorized roles or origins", async () => {
  const example = await scenario();
  const { organizationId, opportunityId, read, write, supplier } = example;
  await review(example);
  const competingGrant = await example.grant(otherOrg);
  await writeQuotation(mutation(other), { intent: "start", organizationId: otherOrg, opportunityId: competingGrant });
  await expect(read(other)).rejects.toMatchObject({ code: "missing" });
  await expect(write({ intent: "start" }, other)).rejects.toMatchObject({ code: "missing" });
  await expect(write({ intent: "start", organizationId: otherOrg })).rejects.toMatchObject({ code: "missing" });
  await expect(readQuotation(other.session, otherOrg, opportunityId)).rejects.toMatchObject({ code: "missing" });
  await expect(readQuotation(supplier.session, organizationId, randomUUID())).rejects.toMatchObject({ code: "missing" });
  await expect(write({ intent: "start", opportunityId: "incorrect" })).rejects.toMatchObject({ code: "invalid" });
  await expect(readQuotation(new Headers(), organizationId, opportunityId)).rejects.toMatchObject({ code: "unauthenticated" });
  const headers = mutation(supplier, "http://127.0.0.1:8321");
  await expect(async () => writeQuotation(headers, { organizationId, opportunityId, intent: "start" })).rejects.toMatchObject({ code: "forbidden" });
  const path = quotationPath(organizationId, opportunityId);
  expect((await fetch(app.baseURL + path, { headers: other.session })).status).toBe(404);
  expect((await fetch(app.baseURL + quotationPath(otherOrg, opportunityId), { headers: other.session })).status).toBe(404);
  await app.admin.query("INSERT INTO organization_membership (organization_id, user_id, role) VALUES ($1, $2, 'member')", [organizationId, member.id]);
  await expect(read(member)).rejects.toMatchObject({ code: "missing" });
  await expect(write({ intent: "start" }, member)).rejects.toMatchObject({ code: "missing" });
  await updateMembership(supplier.session, organizationId, { userId: member.id, change: "admin" });
  expect((await read(member)).review).toBeTruthy();
  await expect(write({ intent: "start" }, member)).resolves.toEqual({});
  await updateMembership(supplier.session, organizationId, { userId: member.id, change: "member" });
  await expect(write({ intent: "start" }, member)).rejects.toMatchObject({ code: "missing" });
  await updateMembership(supplier.session, organizationId, { userId: member.id, change: "revoke" });
  await expect(read(member)).rejects.toMatchObject({ code: "missing" });
});

type Scenario = Awaited<ReturnType<typeof scenario>>;
const closingCases: Array<[string, (s: Scenario) => Promise<unknown>]> = [
  ["grant expiry", ({ opportunityId }) => app.admin.query("UPDATE supplier_opportunity SET expires_at = created_at + interval '1 microsecond' WHERE id = $1", [opportunityId])],
  ["operator revocation", ({ requestId, opportunityId }) => revokeOpportunityGrant(mutation(operator), requestId, opportunityId)],
  ["consent withdrawal", ({ consent }) => consent("withdraw")],
  ["request cancellation", ({ customer, requestId }) => transitionTravelRequest(customer.session, requestId, "cancel", 1)],
  ["request revision replacement", async ({ requestId }) => {
    await app.admin.query(`INSERT INTO travel_request_revision (request_id, revision, destination, starting_location, date_mode,
      duration, adults, children, budget_mode, preferences, editor_step)
      VALUES ($1, 2, '', '', 'flexible', 1, 1, 0, 'estimate', '{}', 0)`, [requestId]);
    await app.admin.query("UPDATE travel_request SET revision = 2 WHERE id = $1", [requestId]);
  }],
  ["supplier suspension", ({ organizationId }) => setOrganizationStatus(operator.session, { id: organizationId, status: "suspended" })],
  ["loss of verification", ({ organizationId }) => reviewSupplier(operator.session, organizationId, { verification: "pending", eligibility: "ineligible" })],
  ["loss of commercial eligibility", ({ organizationId }) => reviewSupplier(operator.session, organizationId, { verification: "verified", eligibility: "ineligible" })],
  ["loss of approved category scope", ({ organizationId }) => app.admin.query(`DELETE FROM supplier_application_scope
    WHERE kind = 'category' AND application_id = (SELECT id FROM supplier_application WHERE organization_id = $1)`, [organizationId])],
];

test.each(closingCases)("%s closes read and write paths while preserving submitted storage", async (name, close) => {
  const example = await scenario();
  await example.write({ intent: "submit", editVersion: await review(example) });
  await close(example);
  await expect(example.read()).rejects.toMatchObject({ code: "missing" });
  await expect(example.write({ intent: "start" })).rejects.toMatchObject({ code: "missing" });
  await expect(example.write({ intent: "withdraw", editVersion: 3, version: 1 })).rejects.toMatchObject({ code: "missing" });
  const activity = readSupplierActivity(example.supplier.session, example.organizationId);
  if (name === "supplier suspension") await expect(activity).rejects.toMatchObject({ code: "missing" });
  else await expect(activity).resolves.toMatchObject({ rows: [] });
  expect((await app.admin.query(`SELECT r.version FROM supplier_quotation_revision r JOIN supplier_quotation q ON q.id = r.quotation_id
    WHERE q.opportunity_id = $1`, [example.opportunityId])).rows).toEqual([{ version: 1 }]);
});

test("separates quote expiry from grant availability and restricts runtime writes", async () => {
  const example = await scenario();
  const reviewed = await review(example);
  await example.write({ intent: "submit", editVersion: reviewed });
  const { rows: [quote] } = await app.admin.query<{ id: string }>("SELECT id FROM supplier_quotation WHERE opportunity_id = $1", [example.opportunityId]);
  const id = quote!.id;
  await expect(app.app.query("UPDATE supplier_quotation_revision SET offer = '{}' WHERE quotation_id = $1", [id])).rejects.toMatchObject({ code: "42501" });
  await expect(app.app.query("DELETE FROM supplier_quotation_revision WHERE quotation_id = $1", [id])).rejects.toMatchObject({ code: "42501" });
  await expect(app.app.query("UPDATE supplier_quotation SET request_revision = 2 WHERE id = $1", [id])).rejects.toMatchObject({ code: "42501" });
  await expect(app.app.query("DELETE FROM supplier_quotation_withdrawal WHERE quotation_id = $1", [id])).rejects.toMatchObject({ code: "42501" });
  await expect(app.app.query("SELECT * FROM audit_event LIMIT 1")).rejects.toMatchObject({ code: "42501" });
  await expect(app.admin.query("UPDATE supplier_quotation SET category_id = 'bus-rentals' WHERE id = $1", [id])).rejects.toMatchObject({ code: "23503" });
  await expect(app.admin.query("UPDATE supplier_quotation_revision SET unit_price_minor = 100000000000 WHERE quotation_id = $1", [id])).rejects.toMatchObject({ code: "23514" });
  await app.admin.query("UPDATE supplier_quotation_revision SET valid_until = submitted_at + interval '1 microsecond' WHERE quotation_id = $1", [id]);
  const expired = await example.read();
  expect(expired.revisions).toMatchObject([{ status: "Expired" }]);
  expect((await readSupplierActivity(example.supplier.session, example.organizationId)).rows)
    .toMatchObject([{ quotation: { latest: { status: "Expired" } } }]);
  await expect(example.write({ intent: "withdraw", editVersion: expired.editVersion, version: 1 })).rejects.toMatchObject({ code: "conflict" });
  await example.write({ intent: "revise", editVersion: expired.editVersion, version: 1 });
  expect((await example.read()).draft?.confirmed).toBe(false);
});

test("requires the isolated gate and enforces the persisted per-actor quotation rate limit", async () => {
  const example = await scenario();
  const { opportunityId, organizationId, supplier } = example;
  vi.stubEnv("OPPORTUNITY_ISOLATED_TEST_ENABLED", "false");
  try {
    await expect(example.read()).rejects.toMatchObject({ code: "forbidden" });
    await expect(example.write({ intent: "start" })).rejects.toMatchObject({ code: "forbidden" });
    vi.stubEnv("OPPORTUNITY_ISOLATED_TEST_ENABLED", "true");
    vi.stubEnv("DATABASE_URL", app.env.DATABASE_URL!.replace(/_test$/, "_dev"));
    await expect(example.write({ intent: "start" })).rejects.toMatchObject({ code: "forbidden" });
  } finally {
    vi.stubEnv("OPPORTUNITY_ISOLATED_TEST_ENABLED", "true");
    vi.stubEnv("DATABASE_URL", app.env.DATABASE_URL);
  }
  await app.admin.query(`INSERT INTO account_operation_limit (user_id, operation, window_start, attempts)
    VALUES ($1, 'supplier_quotation_write', clock_timestamp(), 40) ON CONFLICT (user_id, operation) DO UPDATE SET attempts = 40, window_start = clock_timestamp()`, [supplier.id]);
  await expect(example.write({ intent: "start" })).rejects.toMatchObject({ code: "limited" });
  expect(await readQuotation(supplier.session, organizationId, opportunityId)).toMatchObject({ draft: null });
});
