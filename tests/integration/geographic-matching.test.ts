import { categories } from "@/config/categories";
import { consumerQuotationCategories } from "@/config/category-capabilities";
import type { DestinationId } from "@/config/destinations";
import { blankDraft, blankService } from "@/features/travel-requests/draft";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { serviceOpportunityPolicy, testOpportunityPolicy, type OpportunityCategory } from "@/features/opportunities/contract";
import { hotelOfferPolicy } from "@/features/quotations/customer-comparison";
import { changeConsumerOffer, chooseConsumerOffer, readAcceptanceOversight, readFixturePayableInput, readTripReview, respondToAvailability } from "@/server/quotations/acceptance";
import { readCustomerComparison, readCustomerOffer } from "@/server/quotations/customer-comparison";
import { changeQuotationOversight, readInternalQuotation } from "@/server/quotations/oversight";
import { readQuotation, writeQuotation } from "@/server/quotations/quotations";
import { runGeographicMatch } from "@/server/geographic-matching/matcher";
import { applyFixtureSmsReceipt, dispatchMarketplaceDelivery, leaseMarketplaceDelivery, opportunityNotice } from "@/server/geographic-matching/notices";
import { readMarketplaceInbox, readMatchProgress, readOperatingLocations, readGeographicOperations, revokeFixtureLocation } from "@/server/geographic-matching/workspaces";
import { changeOpportunityConsent } from "@/server/opportunities/consent";
import { createOpportunityGrant } from "@/server/opportunities/operations";
import { readSupplierOpportunity } from "@/server/opportunities/supplier";
import { changeReplacementDraft, createTravelRequest, readReplacementDraft, saveTravelRequest, transitionTravelRequest } from "@/server/travel-requests/requests";
import { startFoundation } from "../support/foundation";
import { distanceFixtures, originPoint } from "../support/geographic-fixtures";
import { approveFixtureSupplier, fixtureUserId, submittedFixture } from "../support/opportunities";
import { closeCheckoutOrder, createCheckoutOrder, readCheckout, readCheckoutOrder, readCheckoutOversight } from "@/server/checkout/orders";

vi.mock(import("@/server/opportunities/policy"), async (original) => ({
  ...await original(),
  customerQuotationComparisonEnabled: vi.fn(() => true),
}));

type Actor = Awaited<ReturnType<typeof identity>>;
type Supplier = Awaited<ReturnType<typeof supplier>>;
let app: Awaited<ReturnType<typeof startFoundation>>;
let owner: Actor, operator: Actor, outsider: Actor, serving: Supplier, boundary: Supplier, outside: Supplier, destinationOnly: Supplier;
let anchors: Record<string,string>;
const testOrganizations: string[] = [];

async function identity(name: string) {
  const actor = await app.provision(undefined, name);
  return { ...actor, id: await fixtureUserId(app.admin, actor.email) };
}

async function supplier(name: string, destinations: DestinationId[] = ["pokhara","kathmandu"],
  category: OpportunityCategory = "transport", options?: { organizationId?: string; eligible?: boolean; actor?: Actor }) {
  const actor = options?.actor ?? await identity(name);
  const organization = await approveFixtureSupplier(app.admin, actor.id, name, [{ category, destinations }], options);
  testOrganizations.push(organization);
  return { ...actor, organization };
}

beforeAll(async () => {
  app = await startFoundation(3199, true, true, false, true, true);
  for (const [key, value] of Object.entries(app.env)) if (value) vi.stubEnv(key, value);
  vi.stubEnv("GHUMIOO_GEO_FIXTURES","automatic");
  vi.stubEnv("GHUMIOO_GEO_BATCH_SIZE","1");
  const values = await Promise.all([
    identity("Private match traveller"), identity("Private fixture operator"), identity("Unassigned traveller"),
    supplier("Private carrier in radius"), supplier("Private exact boundary carrier"), supplier("Private outside carrier"),
    supplier("Private destination-only carrier"),
  ]);
  [owner, operator, outsider, serving, boundary, outside, destinationOnly] = values;
  await app.admin.query("INSERT INTO platform_administrator(user_id) VALUES ($1)",[operator.id]);
  await app.admin.query(`INSERT INTO geographic_fixture_operator(user_id,auth_generation)
    SELECT id,decision_auth_generation FROM "user" WHERE id=$1`,[operator.id]);
  const suffix = randomUUID().slice(0, 8);
  anchors = {};
  for (const [key, latitude, longitude] of [
    ["kathmandu",originPoint.latitude,originPoint.longitude], ["pokhara",28.2096,83.9856],
    ...distanceFixtures.map(point => [point.key,point.latitude,point.longitude] as const),
  ] as const) {
    const canonical = key === "kathmandu" || key === "pokhara";
    const place = canonical ? key : `${key}-${suffix}`;
    anchors[key] = place;
    await app.admin.query(
      `INSERT INTO geographic_place(place_key,revision,locality,province,district,latitude,longitude,precision_metres,provenance,verified_at)
       VALUES ($1,1,'Synthetic test locality','Bagmati',$2,$3,$4,1,'reviewed-synthetic-fixture',statement_timestamp())
       ON CONFLICT DO NOTHING`,[place, key === "cross-district" ? "Other district" : "Kathmandu",latitude,longitude],
    );
  }
  await app.admin.query(
    `UPDATE marketplace_notice_delivery
        SET state = 'suppressed', reason = 'scope_closed', lease_token = NULL, lease_until = NULL
      WHERE state IN ('queued', 'retry', 'sending')`,
  );
  await branch(serving, "nearby");
  await branch(serving, "exact-origin");
  await branch(boundary, "on-limit");
  await branch(outside, "outside-limit");
  await branch(destinationOnly, "pokhara");
});

afterAll(async () => {
  if (app) await app.admin.query("UPDATE supplier_operating_location SET revoked_at = coalesce(revoked_at,now()) WHERE organization_id=ANY($1::uuid[])", [testOrganizations]);
  await app?.close();
  vi.unstubAllEnvs();
});

function mut(actor: Actor) {
  const headers = new Headers(actor.session);
  headers.set("Origin",app.baseURL);
  return headers;
}
function consent(id: string, decision: "agree" | "withdraw", actor = owner) {
  return changeOpportunityConsent(mut(actor), { id,revision:1,policy:serviceOpportunityPolicy,decision });
}
async function request(actor = owner, lines: { category: OpportunityCategory; quantity: number; destination: string }[] =
  [{ category: "transport",quantity: 1,destination: "pokhara" }]) {
  const id = await submittedFixture(app.admin,actor.id,lines);
  await app.admin.query(
    `UPDATE travel_request_service SET matching_location = '{"known":"kathmandu","custom":""}' WHERE request_id = $1`, [id],
  );
  return id;
}
async function branch(supplier: Supplier, place: string, scope = ["pokhara","kathmandu"], approved = true, category: OpportunityCategory = "transport") {
  const { rows: [row] } = await app.admin.query<{ id: string }>(
    `INSERT INTO supplier_operating_location(revision,organization_id,place_key,place_revision,approved_at)
     VALUES (1,$1,$2,1,CASE WHEN $3 THEN statement_timestamp() ELSE NULL END) RETURNING id`,[supplier.organization,anchors[place],approved],
  );
  await app.admin.query(
    `INSERT INTO supplier_operating_scope(location_id,category_id,locality_keys,unit_capacity,party_capacity)
     VALUES ($1,$2,$3,10,40)`,[row!.id,category,scope],
  );
  return row!.id;
}

async function drain(id: string) {
  for (let attempt = 0; attempt < 90; attempt++) {
    await Promise.all([runGeographicMatch(),runGeographicMatch()]);
    const { rows: [result] } = await app.admin.query<{ remaining: number; count: number }>(
      `SELECT count(*) FILTER (WHERE status IN ('queued','matching'))::int AS remaining,
       count(*)::int AS count FROM geographic_match_job WHERE request_id = $1`,[id],
    );
    if (result?.count && result.remaining === 0) return;
  }
  throw new Error("Fixture matches did not reach a terminal state.");
}

async function delivery(noticeId: string, channel: string) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const item = await leaseMarketplaceDelivery();
    if (!item) throw new Error("Target delivery did not lease.");
    if (item.notice_id === noticeId && item.channel === channel) return item;
    await dispatchMarketplaceDelivery(item);
  }
  throw new Error("Target delivery was never reached.");
}

test("issues every eligible organization in batches, records shadow cases and prevents stale or duplicate fan-out", async () => {
  const id = await request(owner, [
    { category:"transport",quantity:1,destination:"pokhara" },
    { category:"bus-rentals",quantity:1,destination:"pokhara" },
  ]);
  await app.admin.query(
    `UPDATE travel_request_service SET locations = '[{"known":"pokhara","custom":""},{"known":"kathmandu","custom":""}]'
     WHERE request_id=$1 AND category_id='transport'`,[id],
  );
  const ineligible = await supplier("Private ineligible carrier");
  await branch(ineligible,"cross-district",["kathmandu"]);
  await branch(ineligible,"exact-origin",["kathmandu","pokhara"],false);
  const suspended = await supplier("Private inactive carrier");
  await branch(suspended,"inside-limit");
  await app.admin.query("UPDATE organization SET status='suspended' WHERE id=$1",[suspended.organization]);
  const before = await app.admin.query("SELECT 1 FROM geographic_match_job WHERE request_id=$1",[id]);
  expect(before.rowCount).toBe(0);
  await Promise.all([consent(id,"agree"),consent(id,"agree")]);
  await expect(createOpportunityGrant(mut(operator),{requestId:id,revision:1,category:"transport",organizationId:outside.organization}))
    .rejects.toMatchObject({code:"forbidden"});
  for (let pass = 0; pass < 10; pass++) {
    await runGeographicMatch();
    const result = await app.admin.query(
      "SELECT 1 FROM geographic_match_job WHERE request_id=$1 AND category_id='transport' AND cohort_at IS NOT NULL", [id],
    );
    if (result.rowCount) break;
  }
  const late = await supplier("Private late carrier");
  await branch(late,"inside-limit");
  await drain(id);
  const { rows: grants } = await app.admin.query<{ id:string; organization_id:string; operating_location_id:string; created_by:null }>(
    "SELECT id,organization_id,operating_location_id,created_by FROM supplier_opportunity WHERE request_id=$1",[id],
  );
  expect(new Set(grants.map(grant => grant.organization_id))).toEqual(new Set([serving.organization,boundary.organization]));
  expect(grants).toHaveLength(2);
  expect(grants.every(grant => grant.created_by === null)).toBe(true);
  const served = grants.find(grant => grant.organization_id === serving.organization)!;
  const { rows: [selected] } = await app.admin.query(
    "SELECT p.latitude,p.longitude FROM supplier_operating_location b JOIN geographic_place p ON (p.place_key,p.revision)=(b.place_key,b.place_revision) WHERE b.id=$1",
    [served.operating_location_id],
  );
  expect(selected).toEqual(originPoint);
  expect(await readMatchProgress(owner.session,id)).toEqual(expect.arrayContaining([
    expect.objectContaining({category:"transport",status:"matched",hasNotices:true}),
    expect.objectContaining({category:"bus-rentals",status:"no_match"}),
  ]));
  const meta = await readGeographicOperations(operator.session);
  expect(meta.jobs).toEqual(expect.arrayContaining([expect.objectContaining({category:"transport",issued:2,service:2,alternate:0})]));
  await expect(readGeographicOperations(outsider.session)).rejects.toMatchObject({code:"missing"});
  await expect(readSupplierOpportunity(outside.session,outside.organization,served.id)).rejects.toMatchObject({code:"missing"});
  const projection = JSON.stringify(await readSupplierOpportunity(serving.session,serving.organization,served.id));
  const notices = await readMarketplaceInbox(serving.session,serving.organization);
  expect(notices.notices.some(notice => notice.opportunityId === served.id)).toBe(true);
  const locationResponse = JSON.stringify(await readOperatingLocations(serving.session,serving.organization));
  for (const field of [owner.email,owner.id,id,"450000","latitude","longitude","distance_metres"]) {
    expect(projection).not.toContain(field);
    expect(JSON.stringify(notices)).not.toContain(field);
    expect(locationResponse).not.toContain(field);
  }
  await Promise.all([runGeographicMatch(),runGeographicMatch()]);
  expect((await app.admin.query("SELECT 1 FROM marketplace_notice WHERE opportunity_id=$1",[served.id])).rowCount).toBe(1);
  const notice = notices.notices.find(notice => notice.opportunityId === served.id)!;
  vi.stubEnv("GHUMIOO_FAKE_SMS_RESULT","retry-once");
  await dispatchMarketplaceDelivery(await delivery(notice.id,"sms"));
  await app.admin.query("UPDATE marketplace_notice_delivery SET due_at=now() WHERE notice_id=$1 AND channel='sms'",[notice.id]);
  await dispatchMarketplaceDelivery(await delivery(notice.id,"sms"));
  const { rows: [accepted] } = await app.admin.query("SELECT state,attempts FROM marketplace_notice_delivery WHERE notice_id=$1 AND channel='sms'",[notice.id]);
  expect(accepted).toEqual({state:"accepted",attempts:2});
  await applyFixtureSmsReceipt(notice.id,`ok-${notice.id}`,"delivered");
  await applyFixtureSmsReceipt(notice.id,`ok-${notice.id}`,"delivered");
  await applyFixtureSmsReceipt(notice.id,`late-${notice.id}`,"failed");
  expect((await app.admin.query("SELECT state FROM marketplace_notice_delivery WHERE notice_id=$1 AND channel='sms'",[notice.id])).rows)
    .toEqual([{state:"delivered"}]);
  expect((await app.admin.query("SELECT 1 FROM marketplace_notice_receipt WHERE notice_id=$1",[notice.id])).rowCount).toBe(2);
  const raw = await app.mailLink(serving.email,"/supplier");
  expect(new URL(raw).pathname).toBe("/supplier");
  expect(opportunityNotice).not.toMatch(/kathmandu|private|budget/i);
  await expect(revokeFixtureLocation(mut(outsider),served.operating_location_id)).rejects.toMatchObject({code:"missing"});
  await revokeFixtureLocation(mut(operator),served.operating_location_id);
  await expect(readSupplierOpportunity(serving.session,serving.organization,served.id)).rejects.toMatchObject({code:"missing"});
  expect((await readMarketplaceInbox(serving.session,serving.organization)).notices.find(row=>row.id===notice.id)?.opportunityId).toBeNull();
});

test("keeps service matching in shadow and never substitutes a destination for an unverified service location", async () => {
  vi.stubEnv("GHUMIOO_GEO_FIXTURES","shadow");
  const id = await request();
  await consent(id,"agree");
  await drain(id);
  expect((await app.admin.query("SELECT 1 FROM supplier_opportunity WHERE request_id=$1",[id])).rowCount).toBe(0);
  expect((await readMatchProgress(owner.session,id))[0]?.status).toBe("shadow_complete");

  vi.stubEnv("GHUMIOO_GEO_FIXTURES","automatic");
  const unresolved = await request();
  await app.admin.query("UPDATE travel_request_service SET matching_location=NULL WHERE request_id=$1",[unresolved]);
  await consent(unresolved,"agree");
  await drain(unresolved);
  expect((await readMatchProgress(owner.session,unresolved))[0]?.status).toBe("location_required");
  expect((await app.admin.query("SELECT 1 FROM supplier_opportunity WHERE request_id=$1",[unresolved])).rowCount).toBe(0);
  await expect(app.app.query("UPDATE geographic_place SET latitude=28")).rejects.toMatchObject({code:"42501"});
  await expect(app.app.query("UPDATE supplier_operating_scope SET locality_keys='{}'")).rejects.toMatchObject({code:"42501"});
});

test("revoked consent, suspended owners and ambiguous provider acceptance fail closed", async () => {
  const blocked = await identity("Suspended trip owner");
  const id = await request(blocked);
  await consent(id,"agree",blocked);
  await app.admin.query(`UPDATE "user" SET status='suspended' WHERE id=$1`,[blocked.id]);
  await drain(id);
  await app.admin.query(`UPDATE "user" SET status='active' WHERE id=$1`,[blocked.id]);
  expect((await app.admin.query("SELECT status FROM geographic_match_job WHERE request_id=$1",[id])).rows).toEqual([{status:"suppressed"}]);
  expect((await app.admin.query("SELECT 1 FROM supplier_opportunity WHERE request_id=$1",[id])).rowCount).toBe(0);

  const active = await request();
  await consent(active,"agree");
  await drain(active);
  const { rows: [note] } = await app.admin.query<{ id:string; opportunity_id:string }>(
    `SELECT n.id,n.opportunity_id FROM marketplace_notice n JOIN supplier_opportunity g ON g.id=n.opportunity_id
     WHERE g.request_id=$1 AND n.recipient_id=$2`,[active,boundary.id],
  );
  vi.stubEnv("GHUMIOO_FAKE_SMS_RESULT","ambiguous");
  await dispatchMarketplaceDelivery(await delivery(note!.id,"sms"));
  expect((await app.admin.query("SELECT state FROM marketplace_notice_delivery WHERE notice_id=$1 AND channel='sms'",[note!.id])).rows)
    .toEqual([{state:"ambiguous"}]);
  const stale = await request();
  await consent(stale,"agree");
  await drain(stale);
  const { rows: [pending] } = await app.admin.query<{ id:string; opportunity_id:string }>(
    `SELECT n.id,n.opportunity_id FROM marketplace_notice n JOIN supplier_opportunity g ON g.id=n.opportunity_id
      WHERE g.request_id=$1 AND n.recipient_id=$2`,[stale,boundary.id],
  );
  await consent(stale,"withdraw");
  const item = await delivery(pending!.id,"sms");
  await dispatchMarketplaceDelivery(item);
  expect((await app.admin.query("SELECT state FROM marketplace_notice_delivery WHERE notice_id=$1 AND channel='sms'",[pending!.id])).rows)
    .toEqual([{state:"suppressed"}]);
  await expect(readSupplierOpportunity(boundary.session,boundary.organization,pending!.opportunity_id)).rejects.toMatchObject({code:"missing"});
});

test("consent or recipient suspension between worker steps prevents remaining work", async () => {
  vi.stubEnv("GHUMIOO_FAKE_SMS_RESULT","success");
  const id = await request();
  await consent(id,"agree");
  for (let pass = 0; pass < 10; pass++) {
    await runGeographicMatch();
    const current = await app.admin.query("SELECT 1 FROM supplier_opportunity WHERE request_id=$1",[id]);
    if (current.rowCount) break;
  }
  expect((await app.admin.query("SELECT 1 FROM supplier_opportunity WHERE request_id=$1",[id])).rowCount).toBe(1);
  await consent(id,"withdraw");
  await drain(id);
  expect((await app.admin.query("SELECT 1 FROM supplier_opportunity WHERE request_id=$1",[id])).rowCount).toBe(1);
  expect((await app.admin.query("SELECT status FROM geographic_match_job WHERE request_id=$1",[id])).rows).toEqual([{status:"suppressed"}]);

  const other = await request();
  await consent(other,"agree");
  await drain(other);
  const { rows: [notice] } = await app.admin.query<{ id:string }>(
    `SELECT n.id FROM marketplace_notice n JOIN supplier_opportunity g ON g.id=n.opportunity_id
     WHERE g.request_id=$1 AND n.recipient_id=$2`,[other,boundary.id],
  );
  await app.admin.query('UPDATE "user" SET status=$2 WHERE id=$1',[boundary.id,"suspended"]);
  try {
    await dispatchMarketplaceDelivery(await delivery(notice!.id,"sms"));
    expect((await app.admin.query("SELECT state FROM marketplace_notice_delivery WHERE notice_id=$1 AND channel='sms'",[notice!.id])).rows)
      .toEqual([{state:"suppressed"}]);
  } finally {
    await app.admin.query('UPDATE "user" SET status=$2 WHERE id=$1',[boundary.id,"active"]);
  }
  expect((await readMarketplaceInbox(boundary.session,boundary.organization)).notices.some(row=>row.id===notice!.id)).toBe(false);
});

test("request replacement during fan-out closes the old line and gives the new line independent consent", async () => {
  const replacing = await identity("Replacing trip owner");
  const id = await request(replacing);
  await consent(id,"agree",replacing);
  for (let pass = 0; pass < 10; pass++) {
    await runGeographicMatch();
    const current = await app.admin.query("SELECT 1 FROM supplier_opportunity WHERE request_id=$1",[id]);
    if (current.rowCount) break;
  }
  const grants = () => app.admin.query<{ id: string; revision: number; service_line_id: string }>(
    "SELECT id,revision,service_line_id FROM supplier_opportunity WHERE request_id=$1 ORDER BY revision", [id],
  );
  const original = (await grants()).rows;
  expect(original).toHaveLength(1);
  await changeReplacementDraft(mut(replacing),id,{intent:"start",base:1});
  const replacement = await readReplacementDraft(replacing.session,id);
  const saved = await saveTravelRequest(mut(replacing),id,{...replacement.draft,adults:4},replacement.revision,1);
  await changeReplacementDraft(mut(replacing),id,{intent:"submit",base:1,draft:saved.revision});
  await drain(id);
  expect((await grants()).rows).toEqual(original);
  expect((await app.admin.query("SELECT request_revision,status FROM geographic_match_job WHERE request_id=$1",[id])).rows)
    .toEqual([{request_revision:1,status:"suppressed"}]);
  expect(await readMatchProgress(replacing.session,id)).toEqual([]);

  await changeOpportunityConsent(mut(replacing),{id,revision:saved.revision,policy:serviceOpportunityPolicy,decision:"agree"});
  await drain(id);
  const current = (await grants()).rows.filter(grant=>grant.revision===saved.revision);
  expect(current.length).toBeGreaterThan(0);
  expect(current.every(grant=>grant.service_line_id!==original[0]!.service_line_id)).toBe(true);
});


test("historical consent stays on its original policy and cannot enqueue service matching", async () => {
  const actor = await identity("Historically consented traveller");
  const id = await request(actor);
  vi.stubEnv("GHUMIOO_GEO_FIXTURES", "legacy");
  await changeOpportunityConsent(mut(actor), { id, revision: 1, decision: "agree", policy: testOpportunityPolicy });
  vi.stubEnv("GHUMIOO_GEO_FIXTURES", "automatic");
  await expect(changeOpportunityConsent(mut(actor), { id, revision: 1, decision: "agree", policy: serviceOpportunityPolicy }))
    .rejects.toMatchObject({ code: "conflict" });
  expect((await app.admin.query("SELECT policy_version FROM travel_opportunity_consent WHERE request_id=$1", [id])).rows)
    .toEqual([{ policy_version: testOpportunityPolicy }]);
  expect((await app.admin.query("SELECT 1 FROM geographic_match_job WHERE request_id=$1", [id])).rowCount).toBe(0);
});

test("geographic hotel publication preserves room-night arithmetic, exact provenance and tenant privacy", async () => {
  vi.stubEnv("GHUMIOO_AUTO_QUOTATION_FIXTURES","true");
  vi.stubEnv("GHUMIOO_HOTEL_QUOTATION_FIXTURES","true");
  const lodge = await supplier("Private geographic hotel",["pokhara"],"hotels-stays");
  await branch(lodge,"pokhara",["pokhara"],true,"hotels-stays");
  const id = await submittedFixture(app.admin,owner.id,[{category:"hotels-stays",quantity:2}]);
  await app.admin.query(`UPDATE travel_request_revision SET duration=4,adults=2,children=1,starting_location='',starting_location_id=NULL WHERE request_id=$1`,[id]);
  await app.admin.query(`UPDATE travel_request_service SET matching_location='{"known":"pokhara","custom":""}' WHERE request_id=$1`,[id]);
  await app.admin.query(`INSERT INTO quotation_fixture_staff (user_id,auth_generation,can_read,can_decide,can_suspend)
    SELECT id,decision_auth_generation,true,true,true FROM "user" WHERE id=$1`,[operator.id]);
  try {
    await consent(id,"agree");
    await drain(id);
    const {rows:[grant]} = await app.admin.query("SELECT id FROM supplier_opportunity WHERE request_id=$1 AND organization_id=$2",[id,lodge.organization]);
    expect(grant).toBeDefined();
    const read = () => readQuotation(lodge.session,lodge.organization,grant.id);
    const write = (command: Record<string,unknown>) => writeQuotation(mut(lodge),{...command,organizationId:lodge.organization,opportunityId:grant.id});
    await write({intent:"start"});
    const draft = (await read()).draft!;
    expect(draft.hotel).toBeDefined();
    const clean = {...draft,details:{room:"Twin",occupancy:"2",nights:"3",meals:"Breakfast"},confirmed:true,unitPrice:"2500",
      charge:"100",hotel:{...draft.hotel!,adults:"2",children:"1",feeType:"Service charge",feeBasis:"Per room per night",
        taxMode:"Charged separately",tax:"50",taxBasis:"Per night"}};
    const compare = () => readCustomerComparison(owner.session,id);
    const review = async (value: unknown) => write({intent:"review",editVersion:(await read()).editVersion,draft:value});
    expect(await review({...clean,hotel:{...clean.hotel,children:"0"}})).toMatchObject({errors:{"detail-occupancy":expect.any(String)}});
    expect(await review(clean)).toEqual({});
    const command = {intent:"submit",editVersion:(await read()).editVersion};
    await Promise.all([write(command),write(command)]);
    const comparison = await compare();
    expect(comparison).toMatchObject({count:1,lines:[{category:"hotels-stays",quotations:[{version:1,price:{subtotalMinor:1500000,chargeMinor:75000,totalMinor:1575000}}]}]});
    expect(JSON.stringify(comparison)).not.toContain("Private geographic hotel");
    const first = comparison.lines[0]!.quotations[0]!;
    const {rows:[source]} = await app.admin.query("SELECT id FROM supplier_quotation WHERE opportunity_id=$1",[grant.id]);
    await expect(readInternalQuotation(outsider.session,source.id,1)).rejects.toMatchObject({code:"missing"});
    await expect(readQuotation(serving.session,serving.organization,grant.id)).rejects.toMatchObject({code:"missing"});
    expect(await readInternalQuotation(operator.session,source.id,1)).toMatchObject({history:[{policy:hotelOfferPolicy,principal:"system",state:"published"}],preview:expect.any(Object)});
    await expect(app.app.query("UPDATE anonymous_offer_version SET terms='{}' WHERE false")).rejects.toMatchObject({code:"42501"});
    const decision = (version:number, sequence:number, action:string, reason:string|null) =>
      changeQuotationOversight(mut(operator),{id:source.id,version,sequence,action,reason});
    const selection = { request:id, revision:1, offer:first.id, version:1 };
    await Promise.all([chooseConsumerOffer(mut(owner),selection),chooseConsumerOffer(mut(owner),selection)]);
    const reviewState=await readTripReview(owner.session,id);
    expect(reviewState.choices).toHaveLength(1);
    expect(reviewState.choices[0]?.status).toBe("chosen");
    const choice={request:id,choice:reviewState.choices[0]!.id};
    await expect(changeConsumerOffer(mut(owner),{...choice,intent:"accept"})).rejects.toMatchObject({code:"conflict"});
    await expect(readTripReview(outsider.session,id)).rejects.toMatchObject({code:"missing"});
    await expect(readAcceptanceOversight(operator.session,"")).rejects.toMatchObject({code:"missing"});
    await expect(app.app.query("UPDATE consumer_offer_choice SET terms='{}' WHERE false")).rejects.toMatchObject({code:"42501"});
    await expect(app.app.query("DELETE FROM consumer_offer_acceptance WHERE false")).rejects.toMatchObject({code:"42501"});
    await expect(app.app.query("UPDATE consumer_acceptance_staff SET revoked_at=now() WHERE false")).rejects.toMatchObject({code:"42501"});
    await changeConsumerOffer(mut(owner),{...choice,intent:"request_availability",start:"2099-01-12",end:"2099-01-15"});
    await expect(respondToAvailability(mut(serving),{org:serving.organization,opportunity:grant.id,choice:choice.choice,outcome:"confirmed"}))
      .rejects.toMatchObject({code:"missing"});
    await respondToAvailability(mut(lodge),{org:lodge.organization,opportunity:grant.id,choice:choice.choice,outcome:"confirmed"});
    await Promise.all([
      changeConsumerOffer(mut(owner),{...choice,intent:"accept"}),changeConsumerOffer(mut(owner),{...choice,intent:"accept"}),
    ]);
    expect(await readFixturePayableInput(owner.session,choice)).toMatchObject({
      currency:"NPR",amountMinor:1575000,version:1,dates:{start:"2099-01-12",end:"2099-01-15"},
    });
    expect((await app.admin.query("SELECT count(*)::int AS count FROM consumer_offer_acceptance WHERE choice_id=$1",[choice.choice])).rows)
      .toEqual([{count:1}]);
    vi.stubEnv("GHUMIOO_CHECKOUT_FIXTURES","true");
    expect((await readCheckout(owner.session,id)).choices[0]?.options).toEqual([]);
    const policyRows = await app.admin.query<{id:string;mode:string}>(`
      INSERT INTO consumer_demo_payment_policy(category_id,organization_id,mode,version,status,effective_from,window_minutes,basis_points)
      VALUES ('hotels-stays',$1,'full',1,'active','2026-01-01T00:00:00Z',30,NULL),
        ('hotels-stays',$1,'percentage',1,'active','2026-01-01T00:00:00Z',30,2500)
      RETURNING id,mode`,[lodge.organization]);
    const full = policyRows.rows.find(policy => policy.mode === "full")!.id;
    const advance = policyRows.rows.find(policy => policy.mode === "percentage")!.id;
    const checkoutCommand = {request:id,command:randomUUID(),items:[{choice:choice.choice,policy:advance}]};
    await expect(readCheckout(outsider.session,id)).rejects.toMatchObject({code:"missing"});
    await expect(createCheckoutOrder(owner.session,checkoutCommand)).rejects.toMatchObject({code:"forbidden"});
    await expect(createCheckoutOrder(mut(owner),{...checkoutCommand,amount:"1"})).rejects.toMatchObject({code:"invalid"});
    await expect(createCheckoutOrder(mut(owner),{...checkoutCommand,items:[{choice:choice.choice,policy:randomUUID()}]}))
      .rejects.toMatchObject({code:"conflict"});
    const saved = await Promise.all([
      createCheckoutOrder(mut(owner),checkoutCommand),
      createCheckoutOrder(mut(owner),{...checkoutCommand,command:randomUUID()}),
      createCheckoutOrder(mut(owner),checkoutCommand),
    ]);
    expect(saved.every(result => result.id === saved[0]!.id && !result.overlap)).toBe(true);
    const orderId = saved[0]!.id;
    expect(await createCheckoutOrder(mut(owner),{...checkoutCommand,command:randomUUID(),items:[{choice:choice.choice,policy:full}]}))
      .toEqual({id:orderId,overlap:true});
    expect(await readCheckoutOrder(owner.session,id,orderId)).toMatchObject({
      order:{total:"1575000",required:"393750",balance:"1181250",expired:false},
      items:[{version:1,policyVersion:1,dates:{start:"2099-01-12",end:"2099-01-15"},live:true}],
    });
    await expect(readCheckoutOrder(outsider.session,id,orderId)).rejects.toMatchObject({code:"missing"});
    await expect(readCheckoutOrder(lodge.session,id,orderId)).rejects.toMatchObject({code:"missing"});
    await expect(readCheckoutOversight(operator.session)).rejects.toMatchObject({code:"missing"});
    await app.admin.query(`INSERT INTO consumer_checkout_staff(user_id,auth_generation)
      SELECT id,decision_auth_generation FROM "user" WHERE id=$1`,[operator.id]);
    expect(await readCheckoutOversight(operator.session)).toEqual(expect.arrayContaining([expect.objectContaining({id:orderId})]));
    await app.admin.query("UPDATE consumer_checkout_staff SET revoked_at=clock_timestamp() WHERE user_id=$1",[operator.id]);
    await expect(readCheckoutOversight(operator.session)).rejects.toMatchObject({code:"missing"});
    await expect(app.app.query("UPDATE consumer_checkout_order SET required_minor=1 WHERE false")).rejects.toMatchObject({code:"42501"});
    await expect(app.app.query("DELETE FROM consumer_checkout_claim WHERE false")).rejects.toMatchObject({code:"42501"});
    await expect(app.app.query("INSERT INTO consumer_demo_payment_policy DEFAULT VALUES")).rejects.toMatchObject({code:"42501"});
    expect((await app.admin.query("SELECT count(*)::int AS count FROM consumer_checkout_order WHERE request_id=$1",[id])).rows)
      .toEqual([{count:1}]);
    await app.admin.query("UPDATE supplier_profile SET eligibility_status='ineligible' WHERE organization_id=$1",[lodge.organization]);
    await expect(createCheckoutOrder(mut(owner),{...checkoutCommand,command:randomUUID()}))
      .rejects.toMatchObject({code:"conflict",message:expect.stringContaining("Hotels & Stays")});
    await app.admin.query("UPDATE supplier_profile SET eligibility_status='eligible' WHERE organization_id=$1",[lodge.organization]);
    await decision(1,1,"hold","policy_concern");
    await expect(createCheckoutOrder(mut(owner),{...checkoutCommand,command:randomUUID()})).rejects.toMatchObject({code:"conflict"});
    expect((await readCheckoutOrder(owner.session,id,orderId)).items[0]?.live).toBe(false);
    await expect(readFixturePayableInput(owner.session,choice)).rejects.toMatchObject({code:"conflict"});
    expect((await readTripReview(owner.session,id)).choices[0]).toMatchObject({status:"unavailable",acceptedAt:expect.any(Date)});
    expect((await compare()).count).toBe(0);
    await decision(1,2,"release",null);
    expect((await compare()).count).toBe(1);
    await expect(closeCheckoutOrder(mut(outsider),id,orderId)).rejects.toMatchObject({code:"missing"});
    await Promise.all([closeCheckoutOrder(mut(owner),id,orderId),closeCheckoutOrder(mut(owner),id,orderId)]);
    expect((await readCheckoutOrder(owner.session,id,orderId)).order).toMatchObject({closed:true,required:"393750"});
    const reopened = await createCheckoutOrder(mut(owner),{...checkoutCommand,command:randomUUID(),items:[{choice:choice.choice,policy:full}]});
    expect(reopened.id).not.toBe(orderId);
    expect((await readCheckoutOrder(owner.session,id,reopened.id)).order).toMatchObject({required:"1575000",balance:"0"});
    await closeCheckoutOrder(mut(owner),id,reopened.id);
    const {rows:[shortPolicy]} = await app.admin.query<{id:string}>(`
      INSERT INTO consumer_demo_payment_policy(category_id,organization_id,mode,version,status,effective_from,effective_until,window_minutes,basis_points)
      VALUES ('hotels-stays',$1,'percentage',2,'active',clock_timestamp(),clock_timestamp()+interval '4 seconds',30,2500)
      RETURNING id`,[lodge.organization]);
    const timed = await createCheckoutOrder(mut(owner),{...checkoutCommand,command:randomUUID(),items:[{choice:choice.choice,policy:shortPolicy!.id}]});
    await vi.waitFor(async () => {
      expect((await readCheckoutOrder(owner.session,id,timed.id)).order).toMatchObject({expired:true,required:"393750"});
    },{timeout:6500,interval:250});
    const afterExpiry = await createCheckoutOrder(mut(owner),{...checkoutCommand,command:randomUUID(),items:[{choice:choice.choice,policy:full}]});
    expect(afterExpiry).toMatchObject({overlap:false});
    expect(afterExpiry.id).not.toBe(timed.id);
    await expect(readCustomerOffer(outsider.session,id,first.id,"1")).rejects.toMatchObject({code:"missing"});
    await app.admin.query(`UPDATE "user" SET status='suspended' WHERE id=$1`,[lodge.id]);
    expect((await compare()).count).toBe(0);
    await app.admin.query(`UPDATE "user" SET status='active' WHERE id=$1`,[lodge.id]);
    expect((await compare()).count).toBe(0);
    lodge.session=(await app.signIn(lodge.email,lodge.ip)).session;
    await write({intent:"revise",version:1,editVersion:(await read()).editVersion});
    await review({...clean,terms:"Contact Private geographic hotel before arrival."});
    await write({intent:"submit",editVersion:(await read()).editVersion});
    expect(await readInternalQuotation(operator.session,source.id,2)).toMatchObject({publication:"held",preview:null,history:[{policy:hotelOfferPolicy,reason:"unsupported_terms"}]});
    await expect(decision(2,1,"release",null)).rejects.toMatchObject({code:"invalid"});
    await expect(readCustomerOffer(owner.session,id,first.id,"1")).rejects.toMatchObject({code:"missing"});
    expect((await compare()).count).toBe(0);
    await consent(id,"withdraw");
    await expect(read()).rejects.toMatchObject({code:"missing"});
  } finally {
    vi.stubEnv("GHUMIOO_AUTO_QUOTATION_FIXTURES","false");
    vi.stubEnv("GHUMIOO_HOTEL_QUOTATION_FIXTURES","false");
    vi.stubEnv("GHUMIOO_CHECKOUT_FIXTURES","false");
  }
});

test("rounds synthetic NPR advances in PostgreSQL and resolves effective policy versions", async () => {
  const {rows:[policy]} = await app.admin.query<{id:string}>(`
    INSERT INTO consumer_demo_payment_policy(category_id,organization_id,mode,version,status,effective_from,window_minutes,basis_points)
    VALUES ('transport',$1,'percentage',1,'active','2026-01-01T00:00:00Z',30,2500) RETURNING id`,[serving.organization]);
  const options = (total:number, at:string) => app.app.query(
    "SELECT policy_id,required_minor,balance_minor FROM consumer_demo_payment_options('transport',$1,$2,$3)",
    [serving.organization,total,at],
  );
  expect((await options(1,"2026-12-01")).rows).toEqual([]);
  expect((await options(2,"2026-12-01")).rows).toEqual([{policy_id:policy!.id,required_minor:"1",balance_minor:"1"}]);
  expect((await options(100000000000,"2026-12-01")).rows).toEqual([{policy_id:policy!.id,required_minor:"25000000000",balance_minor:"75000000000"}]);
  await app.admin.query(`
    INSERT INTO consumer_demo_payment_policy(category_id,organization_id,mode,version,status,effective_from,window_minutes,basis_points)
    VALUES ('transport',$1,'percentage',2,'retired','2027-01-01T00:00:00Z',30,2500)`,[serving.organization]);
  expect((await options(100,"2027-02-01")).rows).toEqual([]);
  await expect(app.admin.query("DELETE FROM consumer_demo_payment_policy WHERE id=$1",[policy!.id])).rejects.toMatchObject({code:"42501"});
});


test("consumer scope agrees with PostgreSQL and rejects forged categories before every distribution path", async () => {
  const {rows} = await app.app.query<{ category:string; allowed:boolean }>(
    "SELECT category,consumer_quote_category(category) AS allowed FROM unnest($1::text[]) category",
    [categories.map(({id}) => id)]);
  expect(rows.filter(row => row.allowed).map(row => row.category).sort()).toEqual([...consumerQuotationCategories].sort());
  const id = await createTravelRequest(owner.session,randomUUID(),{plan:"1",service:"wildlife"});
  await expect(saveTravelRequest(owner.session,id,{...blankDraft(),services:[blankService("wildlife")]},1)).rejects.toMatchObject({code:"invalid"});
  await expect(app.admin.query(`INSERT INTO travel_request_service (request_id,revision,position,category_id,quantity,required,preference,details,attributes)
    VALUES ($1,1,1,'wildlife',1,true,'','','{}')`,[id])).rejects.toMatchObject({code:"23514"});
  await expect(createOpportunityGrant(mut(operator), {requestId:id,revision:1,category:"self-drive-cars",organizationId:serving.organization}))
    .rejects.toMatchObject({code:"invalid"});
  const {rows:[counts]} = await app.admin.query(`SELECT
    (SELECT count(*)::int FROM geographic_match_job WHERE request_id=$1) AS jobs,
    (SELECT count(*)::int FROM supplier_opportunity WHERE request_id=$1) AS grants,
    (SELECT count(*)::int FROM marketplace_notice n JOIN supplier_opportunity g ON g.id=n.opportunity_id WHERE g.request_id=$1) AS notices,
    (SELECT count(*)::int FROM supplier_quotation WHERE request_id=$1) AS quotations`,[id]);
  expect(counts).toEqual({jobs:0,grants:0,notices:0,quotations:0});
});

test("matches Hotels, Transport and Bus independently and preserves the two schedules in Hotels plus Bus", async () => {
  const traveller = await identity("Independent service traveller");
  const [hotel, bus, carrier] = await Promise.all([
    supplier("Pokhara stay fixture", ["pokhara"], "hotels-stays"),
    supplier("Kathmandu boarding fixture", ["kathmandu"], "bus-rentals"),
    supplier("Kathmandu pickup fixture", ["kathmandu"], "transport"),
  ]);
  await branch(hotel, "pokhara", ["pokhara"], true, "hotels-stays");
  await branch(bus, "exact-origin", ["kathmandu"], true, "bus-rentals");
  await branch(carrier, "exact-origin", ["kathmandu"]);

  const stay = {
    ...blankService("hotels-stays"), matchingLocation: { known: "pokhara", custom: "" },
    schedule: { dates: { mode: "exact" as const, start: "2090-08-11", end: "2090-08-13" } },
  };
  const boarding = {
    ...blankService("bus-rentals"), matchingLocation: { known: "kathmandu", custom: "" },
    schedule: { dates: { mode: "exact" as const, start: "2090-08-10", end: "", time: "08:15" } },
  };
  const pickup = { ...boarding, category: "transport" as const };
  const submit = async (services: (typeof stay | typeof boarding | typeof pickup)[]) => {
    const id = await createTravelRequest(traveller.session, randomUUID(), {});
    const { revision } = await saveTravelRequest(traveller.session, id, {
      ...blankDraft(), destination: { known: "pokhara", custom: "" }, startingLocation: { known: "kathmandu", custom: "" },
      duration: 4, services, notes: "Private independent trip note",
    }, 1);
    await transitionTravelRequest(traveller.session, id, "submit", revision);
    await changeOpportunityConsent(mut(traveller), { id, revision, policy: serviceOpportunityPolicy, decision: "agree" });
    await drain(id);
    const { rows } = await app.admin.query<{ id: string; organization_id: string; category_id: string; anchor_key: string; service_line_id: string }>(
      `SELECT g.id,g.organization_id,g.category_id,j.anchor_key,g.service_line_id
       FROM supplier_opportunity g JOIN geographic_match_job j ON j.id=g.match_job_id WHERE j.request_id=$1`, [id],
    );
    return rows;
  };

  const stays = await submit([stay]);
  expect(stays).toContainEqual(expect.objectContaining({ organization_id: hotel.organization, category_id: "hotels-stays", anchor_key: "pokhara" }));
  const transport = await submit([pickup]);
  expect(transport).toContainEqual(expect.objectContaining({ organization_id: carrier.organization, category_id: "transport", anchor_key: "kathmandu" }));
  const buses = await submit([boarding]);
  expect(buses).toContainEqual(expect.objectContaining({ organization_id: bus.organization, category_id: "bus-rentals", anchor_key: "kathmandu" }));
  const combined = await submit([stay, boarding]);
  const hotelGrant = combined.find(grant => grant.organization_id === hotel.organization)!;
  const busGrant = combined.find(grant => grant.organization_id === bus.organization)!;
  expect(hotelGrant).toMatchObject({ category_id: "hotels-stays", anchor_key: "pokhara" });
  expect(busGrant).toMatchObject({ category_id: "bus-rentals", anchor_key: "kathmandu" });
  expect(hotelGrant.service_line_id).not.toBe(busGrant.service_line_id);

  const hotelView = await readSupplierOpportunity(hotel.session, hotel.organization, hotelGrant.id);
  const busView = await readSupplierOpportunity(bus.session, bus.organization, busGrant.id);
  expect(hotelView.projection).toMatchObject({ category: "hotels-stays", destinations: ["pokhara"], dates: { start: "2090-08-11", end: "2090-08-13" } });
  expect(busView.projection).toMatchObject({ category: "bus-rentals", destinations: ["kathmandu"], dates: { start: "2090-08-10" }, schedule: { time: "08:15" } });
  for (const view of [hotelView, busView]) expect(JSON.stringify(view)).not.toContain("Private independent trip note");
  await expect(readSupplierOpportunity(hotel.session, hotel.organization, busGrant.id)).rejects.toMatchObject({ code: "missing" });
});

test("issues persisted opportunities nearest-first across batches, equal distances and expired lease recovery", async () => {
  const route = "bhaktapur";
  const coverage = [route];
  await app.admin.query(
    `INSERT INTO geographic_place(place_key,revision,locality,province,district,latitude,longitude,precision_metres,provenance,verified_at)
     VALUES ($1,1,'Synthetic ordering anchor','Bagmati','Bhaktapur',$2,$3,1,'reviewed-synthetic-fixture',statement_timestamp())
     ON CONFLICT (place_key, revision) DO NOTHING`,
    [route, originPoint.latitude, originPoint.longitude],
  );
  const ranked = await Promise.all([
    { rank: 1, place: "ten-metres-inside" }, { rank: 2, place: "exact-origin" }, { rank: 3, place: "cross-district" },
    { rank: 4, place: "nearby" }, { rank: 5, place: "ten-metres-outside" }, { rank: 6, place: "cross-district" },
    { rank: 7, place: "on-limit" }, { rank: 8, place: "outside" }, { rank: 9, place: "nearby" },
  ].map(async ({ rank, place }) => {
    const organizationId = `${String(rank).padStart(8, "0")}${randomUUID().slice(8)}`;
    const actor = rank % 2 ? serving : boundary;
    const candidate = await supplier(`Synthetic order ${rank}`, [route], "transport", { organizationId, actor });
    return { ...candidate, location: await branch(candidate, place, coverage) };
  }));
  const [edge, nearest, firstTie, next, beyond, secondTie, boundaryCandidate, far, revoked] = ranked;
  const wrongBranch = await branch(edge!, "exact-origin", ["pokhara"]);
  const equalBranch = await branch(nearest!, "exact-origin", coverage);
  const alternate = await branch(revoked!, "cross-district", coverage);
  const [unapproved, wrongCategory, traveller] = await Promise.all([
    supplier("Unapproved order profile", [route], "transport", { eligible: false, actor: destinationOnly }),
    supplier("Wrong order category", [route], "hotels-stays", { actor: destinationOnly }),
    identity("Geographic ordering traveller"),
  ]);
  await branch(unapproved, "exact-origin", coverage);
  await branch(wrongCategory, "exact-origin", coverage);

  const id = await submittedFixture(app.admin, traveller.id, [{ category: "transport", quantity: 1 }]);
  await app.admin.query("UPDATE travel_request_service SET matching_location = $2 WHERE request_id = $1", [id, { known: route, custom: "" }]);
  await consent(id, "agree", traveller);
  const grants = async () => (await app.admin.query<{ id: string; organization_id: string; operating_location_id: string }>(
    "SELECT id,organization_id,operating_location_id FROM supplier_opportunity WHERE request_id=$1 ORDER BY created_at,id", [id],
  )).rows;
  const order = async () => (await grants()).map(grant => grant.organization_id);

  // This suite uses a batch size of one. A worker that sorted by UUID would pick edge first.
  await runGeographicMatch();
  expect(await order()).toEqual([nearest!.organization]);
  expect((await grants())[0]?.operating_location_id).toBe([nearest!.location, equalBranch].sort()[0]);
  await revokeFixtureLocation(mut(operator), revoked!.location);

  const interruptedLease = randomUUID();
  await app.admin.query(`UPDATE geographic_match_job SET lease_token=$2, lease_until=clock_timestamp()-interval '1 second'
    WHERE request_id=$1 AND status='matching'`, [id, interruptedLease]);
  const locker = await app.admin.connect();
  try {
    await locker.query("BEGIN");
    await locker.query("SELECT id FROM organization WHERE id=$1 FOR UPDATE", [next!.organization]);
    const recovering = runGeographicMatch();
    try {
      await expect.poll(async () => (await app.admin.query(
        `SELECT 1 FROM geographic_match_job WHERE request_id=$1 AND lease_token<>$2 AND lease_until>clock_timestamp()`, [id, interruptedLease],
      )).rowCount, { timeout: 3000 }).toBe(1);
      expect(await runGeographicMatch()).toBe(false);
      expect(await order()).toEqual([nearest!.organization]);
    } finally {
      await locker.query("ROLLBACK");
      await recovering;
    }
  } finally {
    locker.release();
  }
  expect(await order()).toEqual([nearest!.organization, next!.organization]);
  await drain(id);
  const expected = [nearest, next, firstTie, secondTie, edge, boundaryCandidate].map(candidate => candidate!.organization);
  const issued = await grants();
  expect(issued.map(grant => grant.organization_id)).toEqual(expected);
  expect(issued.find(grant => grant.organization_id === edge!.organization)?.operating_location_id).toBe(edge!.location);
  expect(issued.map(grant => grant.operating_location_id)).not.toContain(wrongBranch);
  expect(issued.map(grant => grant.operating_location_id)).not.toContain(alternate);
  expect((await app.admin.query(`SELECT c.status FROM geographic_match_candidate c JOIN geographic_match_job j ON j.id=c.job_id
    WHERE j.request_id=$1 AND c.organization_id=$2 AND c.location_id=$3`, [id, revoked!.organization, revoked!.location])).rows)
    .toEqual([{ status: "skipped" }]);
  for (const candidate of [beyond, far, unapproved, wrongCategory]) {
    expect(issued.some(grant => grant.organization_id === candidate!.organization)).toBe(false);
  }

  // Replaying a persisted candidate after an existing grant must not duplicate the grant or its notice.
  await app.admin.query(`UPDATE geographic_match_candidate SET status='pending' WHERE organization_id=$2 AND job_id=(
    SELECT id FROM geographic_match_job WHERE request_id=$1)`, [id, nearest!.organization]);
  await app.admin.query("UPDATE geographic_match_job SET status='queued' WHERE request_id=$1", [id]);
  await drain(id);
  expect(await grants()).toEqual(issued);
  expect((await app.admin.query("SELECT 1 FROM marketplace_notice WHERE opportunity_id=$1", [issued[0]!.id])).rowCount).toBe(1);

  await app.admin.query("INSERT INTO organization_membership (organization_id,user_id,role) VALUES ($1,$2,'admin')", [nearest!.organization, outsider.id]);
  await expect(readSupplierOpportunity(outsider.session, nearest!.organization, issued[0]!.id)).resolves.toMatchObject({ id: issued[0]!.id });
  await app.admin.query("UPDATE organization_membership SET status='revoked' WHERE (organization_id,user_id)=($1,$2)", [nearest!.organization, outsider.id]);
  await expect(readSupplierOpportunity(outsider.session, nearest!.organization, issued[0]!.id)).rejects.toMatchObject({ code: "missing" });
});

test("unverified locations need review and cancelling a queued request suppresses issuance", async () => {
  const traveller = await identity("Unverified locality traveller");
  const insertPlace = (key: string, latitude: number) => app.admin.query(
    `INSERT INTO geographic_place(place_key,revision,locality,province,district,latitude,longitude,precision_metres,provenance)
     VALUES ($1,1,'Unverified synthetic fixture','Gandaki','Tanahun',$2,85,1,'reviewed-synthetic-fixture')
     ON CONFLICT (place_key, revision) DO NOTHING`, [key, latitude],
  );
  await expect(insertPlace("invalid-fixture", 32)).rejects.toMatchObject({ code: "23514" });
  await insertPlace("bandipur", 28);
  const unresolved = await request(traveller);
  await app.admin.query("UPDATE travel_request_service SET matching_location=$2 WHERE request_id=$1", [unresolved, { known: "bandipur", custom: "" }]);
  await consent(unresolved, "agree", traveller);
  await drain(unresolved);
  expect(await readMatchProgress(traveller.session, unresolved)).toEqual([expect.objectContaining({ status: "location_required" })]);

  const cancelled = await request(traveller);
  await consent(cancelled, "agree", traveller);
  await transitionTravelRequest(traveller.session, cancelled, "cancel", 1);
  await drain(cancelled);
  expect((await app.admin.query("SELECT status FROM geographic_match_job WHERE request_id=$1", [cancelled])).rows).toEqual([{ status: "suppressed" }]);
  expect((await app.admin.query("SELECT 1 FROM supplier_opportunity WHERE request_id=ANY($1::uuid[])", [[unresolved, cancelled]])).rowCount).toBe(0);
});

test("L5.7 retains queued and leased legacy deliveries and creates only in-app notices under the pilot restriction", async()=>{
  const transport=await import("@/server/email/transport");
  const customer=await identity("Synthetic in-app-only fixture traveller");
  const carrier=await supplier("Synthetic in-app-only fixture carrier");
  await branch(carrier,"nearby");
  vi.stubEnv("GHUMIOO_GEO_FIXTURES","automatic");
  const priorMarker=process.env.GHUMIOO_HOSTED_TOURS_PILOT_ENABLED;
  const priorProfile=process.env.GHUMIOO_HOSTED_TOURS_PILOT_PROFILE;
  const smtp=vi.spyOn(transport,"smtpTransport").mockImplementation(()=>{throw new Error("Unexpected fixture notification transport construction.");});
  async function issue() {
    const id=await request(customer);
    await consent(id,"agree",customer);
    await drain(id);
    const {rows:[notice]}=await app.admin.query<{id:string;opportunity_id:string}>(
      `SELECT n.id,n.opportunity_id FROM marketplace_notice n JOIN supplier_opportunity g ON g.id=n.opportunity_id
        WHERE g.request_id=$1 AND n.recipient_id=$2`,[id,carrier.id],
    );
    expect(notice).toBeDefined();
    return {requestId:id,notice:notice!};
  }
  try {
    const reserved=await issue();
    const leases: NonNullable<Awaited<ReturnType<typeof leaseMarketplaceDelivery>>>[]=[];
    for(let i=0;i<50 && leases.length<2;i++) {
      const lease=await leaseMarketplaceDelivery();
      if(!lease) break;
      if(lease.notice_id===reserved.notice.id) leases.push(lease);
    }
    expect(leases.map(lease=>lease.channel).sort()).toEqual(["email","sms"]);
    const queued=await issue();
    const ids=[reserved.notice.id,queued.notice.id];
    const rows=async()=> (await app.admin.query(
      "SELECT to_jsonb(d) AS delivery FROM marketplace_notice_delivery d WHERE notice_id=ANY($1::uuid[]) ORDER BY notice_id,channel",[ids],
    )).rows.map(row=>row.delivery);
    const previous=await rows();
    expect(previous.filter((row:{state:string})=>row.state==="sending")).toHaveLength(2);
    expect(previous.filter((row:{state:string})=>row.state==="queued")).toHaveLength(2);
    vi.stubEnv("GHUMIOO_HOSTED_TOURS_PILOT_ENABLED","false");
    vi.stubEnv("GHUMIOO_HOSTED_TOURS_PILOT_PROFILE","retained-closed-pilot-profile");
    expect(await leaseMarketplaceDelivery()).toBeUndefined();
    for(const lease of leases) expect(await dispatchMarketplaceDelivery(lease)).toBeUndefined();
    const {runMarketplaceDelivery}=await import("@/server/geographic-matching/notices");
    await runMarketplaceDelivery();
    expect(await rows()).toEqual(previous);
    const fresh=await issue();
    expect((await app.admin.query("SELECT channel,state FROM marketplace_notice_delivery WHERE notice_id=$1 ORDER BY channel",[fresh.notice.id])).rows).toEqual([{channel:"in_app",state:"delivered"}]);
    const inbox=await readMarketplaceInbox(carrier.session,carrier.organization);
    expect(inbox.notices).toEqual(expect.arrayContaining([expect.objectContaining({id:fresh.notice.id,opportunityId:fresh.notice.opportunity_id})]));
    await expect(readSupplierOpportunity(outside.session,outside.organization,fresh.notice.opportunity_id)).rejects.toMatchObject({code:"missing"});
    await consent(fresh.requestId,"withdraw",customer);
    expect((await readMarketplaceInbox(carrier.session,carrier.organization)).notices.find(row=>row.id===fresh.notice.id)?.opportunityId).toBeNull();
    await expect(readSupplierOpportunity(carrier.session,carrier.organization,fresh.notice.opportunity_id)).rejects.toMatchObject({code:"missing"});
    expect(await rows()).toEqual(previous);
    expect(smtp).not.toHaveBeenCalled();
    expect((await app.admin.query("SELECT 1 FROM marketplace_notice_delivery WHERE notice_id=ANY($1::uuid[]) AND channel IN ('email','sms') AND (attempts>0 OR provider_ref IS NOT NULL)",[ids])).rowCount).toBe(0);
    console.log("L5.7: zero legacy SMTP constructions or fake-SMS attempts; existing queued and leased deliveries preserved and fresh in-app notice authorized until withdrawal.");
  } finally {
    smtp.mockRestore();
    vi.stubEnv("GHUMIOO_HOSTED_TOURS_PILOT_ENABLED",priorMarker);
    vi.stubEnv("GHUMIOO_HOSTED_TOURS_PILOT_PROFILE",priorProfile);
  }
},60_000);
