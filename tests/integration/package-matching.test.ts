import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { consumerQuotationCategories, type ConsumerQuotationCategory } from "@/config/category-capabilities";
import { packageOpportunityPolicy, serviceOpportunityPolicy } from "@/features/opportunities/contract";
import { runGeographicMatch } from "@/server/geographic-matching/matcher";
import { changeOpportunityConsent, readOpportunityConsent } from "@/server/opportunities/consent";
import { createOpportunityGrant } from "@/server/opportunities/operations";
import { readPackageOpportunity } from "@/server/opportunities/packages";
import { readSupplierOpportunity } from "@/server/opportunities/supplier";
import { readQuotation } from "@/server/quotations/quotations";
import { changeReplacementDraft, readReplacementDraft, saveTravelRequest, transitionTravelRequest } from "@/server/travel-requests/requests";
import { startFoundation } from "../support/foundation";
import { retirePackageFixtureBranches } from "../support/package-quotations";
import { distanceFixtures, originPoint } from "../support/geographic-fixtures";
import { approveFixtureSupplier, fixtureUserId, submittedFixture } from "../support/opportunities";

vi.mock(import("@/server/opportunities/policy"), async original => ({
  ...await original(), customerQuotationComparisonEnabled: vi.fn(() => true),
}));

const tour = "tours-experiences";
const hotel = "hotels-stays";
const bus = "bus-rentals";
const transport = "transport";
const all = [...consumerQuotationCategories];
const selections: ConsumerQuotationCategory[][] = [
  [tour], [tour,hotel], [tour,transport], [tour,bus], [tour,hotel,transport], [tour,hotel,bus], [tour,transport,bus], all,
];
let app: Awaited<ReturnType<typeof startFoundation>>;
let customer: Actor, reviewer: Actor, owner: Actor, stranger: Actor;
type Actor = Awaited<ReturnType<typeof identity>>;
const places: Record<string,string> = {};
const fixtureOrganizations: string[] = [];

async function identity(name: string) {
  const user = await app.provision(undefined,name);
  return { ...user, id: await fixtureUserId(app.admin,user.email) };
}

beforeAll(async () => {
  app = await startFoundation(3201,true,true,false,true,true);
  for (const [key,value] of Object.entries(app.env)) if (value) vi.stubEnv(key,value);
  vi.stubEnv("GHUMIOO_GEO_FIXTURES","automatic");
  vi.stubEnv("GHUMIOO_PACKAGE_FIXTURES","true");
  vi.stubEnv("GHUMIOO_GEO_BATCH_SIZE","1");
  [customer,reviewer,owner,stranger] = await Promise.all([
    identity("Package traveller"), identity("Package reviewer"), identity("Agency supplier"), identity("Unrelated member"),
  ]);
  await app.admin.query("INSERT INTO platform_administrator(user_id) VALUES ($1)", [reviewer.id]);
  await app.admin.query(`INSERT INTO geographic_fixture_operator(user_id,auth_generation)
    SELECT id,decision_auth_generation FROM "user" WHERE id=$1`, [reviewer.id]);
  const suffix = randomUUID().slice(0,8);
  for (const [key,latitude,longitude,verified] of [
    ["kathmandu",originPoint.latitude,originPoint.longitude,true], ["pokhara",28.2096,83.9856,true],
    ["koshi-tappu",originPoint.latitude,originPoint.longitude,true], ["ghandruk",28,85,false],
    ...distanceFixtures.map(point => [`package-${point.key}-${suffix}`,point.latitude,point.longitude,true] as const),
  ] as const) {
    await app.admin.query(`INSERT INTO geographic_place(place_key,revision,locality,latitude,longitude,precision_metres,provenance,verified_at)
      VALUES ($1,1,'Synthetic package locality',$2,$3,1,'reviewed-synthetic-fixture',CASE WHEN $4 THEN statement_timestamp() END)
      ON CONFLICT DO NOTHING`, [key,latitude,longitude,verified]);
  }
  for (const point of distanceFixtures) places[point.key] = `package-${point.key}-${suffix}`;
});

afterAll(async () => {
  try {
    if (app) await retirePackageFixtureBranches(app.admin,fixtureOrganizations);
  } finally { await app?.close(); vi.unstubAllEnvs(); }
});

function mutate(actor: Actor) {
  const headers = new Headers(actor.session);
  headers.set("Origin",app.baseURL);
  return headers;
}

async function request(categories: ConsumerQuotationCategory[], actor = customer, start: string | null = "kathmandu") {
  const id = await submittedFixture(app.admin,actor.id,categories.map(category => ({ category, quantity: category === tour ? 6 : 1 })));
  await app.admin.query("UPDATE travel_request_revision SET starting_location_id=$2 WHERE request_id=$1", [id,start]);
  await app.admin.query(`UPDATE travel_request_service SET
    matching_location=jsonb_build_object('known',CASE WHEN category_id=ANY($2::text[]) THEN 'pokhara' ELSE 'kathmandu' END,'custom',''),
    service_schedule=CASE WHEN category_id=$3 THEN '{"dates":{"mode":"exact","start":"2090-06-11","end":"2090-06-13"},"party":{"adults":2,"children":1}}'::jsonb
      ELSE '{"dates":{"mode":"exact","start":"2090-06-10","end":"","time":"08:30"}}'::jsonb END,
    attributes=CASE WHEN category_id=$3 THEN '{"facilities":["Breakfast"]}'::jsonb ELSE '{}'::jsonb END
    WHERE request_id=$1`, [id,[hotel,tour],hotel]);
  return id;
}

const consent = (id: string, actor = customer, revision = 1, decision: "agree" | "withdraw" = "agree") =>
  changeOpportunityConsent(mutate(actor),{id,revision,decision,policy:packageOpportunityPolicy});

async function grants(id: string, revision = 1) {
  return (await app.admin.query<{id:string;organization_id:string;category_id:string;operating_location_id:string;policy_version:string}>(
    `SELECT id,organization_id,category_id,operating_location_id,policy_version FROM supplier_opportunity
     WHERE (request_id,revision)=($1,$2) ORDER BY created_at,id`, [id,revision],
  )).rows;
}

async function drain(id: string) {
  for (let pass = 0; pass < 40; pass++) {
    await Promise.all([runGeographicMatch(),runGeographicMatch()]);
    if (!(await app.admin.query(`SELECT 1 FROM geographic_match_job WHERE request_id=$1 AND status IN ('queued','matching')`, [id])).rowCount) return;
  }
  throw new Error("Package fixture jobs did not finish.");
}

async function branch(organization: string, place: string, categories: ConsumerQuotationCategory[], complete = true) {
  fixtureOrganizations.push(organization);
  const { rows: [location] } = await app.admin.query<{id:string}>(`INSERT INTO supplier_operating_location
    (organization_id,revision,place_key,place_revision,approved_at) VALUES ($1,1,$2,1,statement_timestamp()) RETURNING id`,
    [organization,places[place] ?? place]);
  for (const category of categories) await app.admin.query(`INSERT INTO supplier_operating_scope
    (location_id,category_id,locality_keys,unit_capacity,party_capacity,capabilities)
    VALUES ($1,$2,$3,10,20,ARRAY['facilities:Breakfast'])`,
    [location!.id,category,complete || category === hotel ? ["kathmandu","pokhara"] : ["pokhara"]]);
  return location!.id;
}

async function provider(name: string, place: string, options: {
  rank?: number; categories?: ConsumerQuotationCategory[]; reviewed?: ConsumerQuotationCategory[] | false;
  complete?: boolean; eligible?: boolean;
} = {}) {
  const categories = options.categories ?? all;
  const organizationId = options.rank ? `${String(options.rank).padStart(8,"0")}${randomUUID().slice(8)}` : undefined;
  const organization = await approveFixtureSupplier(app.admin,owner.id,name,categories.map(category => ({
    category,destinations:["kathmandu","pokhara"],
  })), { organizationId, eligible:options.eligible });
  if (options.reviewed !== false) await app.admin.query(`INSERT INTO consumer_package_provider
    (organization_id,application_id,application_revision,categories,approved_by)
    SELECT $1,id,revision,$2,$3 FROM supplier_application WHERE organization_id=$1`, [organization,options.reviewed ?? categories,reviewer.id]);
  const location = await branch(organization,place,categories,options.complete);
  return { organization,location };
}

test("Tour and all seven combinations freeze one exact revision and one job despite concurrent consent", async () => {
  for (const categories of selections) {
    const id = await request(categories);
    expect(await readOpportunityConsent(customer.session,id)).toMatchObject({policy:packageOpportunityPolicy});
    await expect(changeOpportunityConsent(mutate(customer),{id,revision:1,decision:"agree",policy:serviceOpportunityPolicy})).rejects.toMatchObject({code:"conflict"});
    await Promise.all([consent(id),consent(id)]);
    const { rows } = await app.admin.query(`SELECT s.revision,l.category_id AS category,j.status
      FROM consumer_package_scope s JOIN geographic_match_job j ON (j.request_id,j.request_revision)=(s.request_id,s.revision)
      JOIN travel_request_service l ON l.line_id=s.tour_line_id WHERE s.request_id=$1`,[id]);
    expect(rows).toEqual([{revision:1,category:tour,status:"queued"}]);
    const members = await app.admin.query("SELECT category_id FROM travel_request_service WHERE request_id=$1 ORDER BY position",[id]);
    expect(members.rows.map(row => row.category_id)).toEqual(categories);
    await drain(id);
    expect(await grants(id)).toEqual([]);
  }
});

test("qualified providers match once from the verified trip start with complete coverage, distance ordering and lease recovery", async () => {
  const traveller = await identity("Ordering traveller");
  const edge = await provider("Agency just inside","ten-metres-inside",{rank:1});
  const nearest = await provider("Agency at start","exact-origin",{rank:2});
  const tieFirst = await provider("Agency at equal distance A","cross-district",{rank:3});
  const next = await provider("Agency next","nearby",{rank:4});
  const tieSecond = await provider("Agency at equal distance B","cross-district",{rank:5});
  const boundary = await provider("Agency at boundary","on-limit",{rank:6});
  const suspended = await provider("Agency suspended mid-match","nearby",{rank:7});
  const outside = await provider("Agency outside","ten-metres-outside",{rank:8});
  const otherCity = await provider("Agency at meeting place","pokhara");
  const partial = await provider("Agency approved only for Tour","exact-origin",{reviewed:[tour]});
  const incomplete = await provider("Agency partial start coverage","exact-origin",{complete:false});
  const mismatched = await provider("Agency without requested breakfast","exact-origin");
  await app.admin.query("UPDATE supplier_operating_scope SET capabilities='{}' WHERE location_id=$1 AND category_id=$2",[mismatched.location,hotel]);
  const undersized = await provider("Agency with undersized tour capacity","exact-origin");
  await app.admin.query("UPDATE supplier_operating_scope SET party_capacity=1 WHERE location_id=$1 AND category_id=$2",[undersized.location,tour]);
  const branchRevoked = await provider("Agency with selected branch revoked during matching","nearby");
  await branch(branchRevoked.organization,"cross-district",all);
  const unapproved = await provider("Unverified agency profile","exact-origin",{eligible:false});
  const unreviewed = await provider("Ordinary multicategory supplier","exact-origin",{reviewed:false});
  const ordinary = [];
  for (const category of [hotel,transport,bus] as const) ordinary.push(await provider(`Ordinary ${category}`,"exact-origin",{categories:[category],reviewed:false}));
  const { rows: [agency] } = await app.admin.query<{id:string}>("INSERT INTO organization(type,display_name) VALUES ('agency','Procurement only') RETURNING id");
  await app.admin.query("INSERT INTO organization_membership(organization_id,user_id,role) VALUES ($1,$2,'owner')", [agency!.id,stranger.id]);
  await expect(app.admin.query(`INSERT INTO supplier_profile(organization_id,business_name) VALUES ($1,'Procurement only')`,[agency!.id]))
    .rejects.toMatchObject({code:"23503"});
  const duplicate = await branch(nearest.organization,"exact-origin",all);
  // This branch is closer to the anchor, but cannot serve the complete scope.
  await branch(edge.organization,"exact-origin",[tour]);
  const id = await request(all,traveller);
  await consent(id,traveller);
  const persisted = async () => (await grants(id)).map(grant => grant.organization_id);
  await runGeographicMatch();
  expect(await persisted()).toEqual([nearest.organization]);
  expect((await grants(id))[0]?.operating_location_id).toBe([nearest.location,duplicate].sort()[0]);
  await app.admin.query("UPDATE organization SET status='suspended' WHERE id=$1",[suspended.organization]);
  await app.admin.query("UPDATE supplier_operating_location SET revoked_at=statement_timestamp() WHERE id=$1",[branchRevoked.location]);

  const expired = randomUUID();
  await app.admin.query("UPDATE geographic_match_job SET lease_token=$2,lease_until=clock_timestamp()-interval '1 second' WHERE request_id=$1",[id,expired]);
  const locker = await app.admin.connect();
  try {
    await locker.query("BEGIN");
    await locker.query("SELECT id FROM organization WHERE id=$1 FOR UPDATE",[next.organization]);
    const recovering = runGeographicMatch();
    try {
      await expect.poll(async () => (await app.admin.query(`SELECT 1 FROM geographic_match_job
        WHERE request_id=$1 AND lease_token<>$2 AND lease_until>clock_timestamp()`,[id,expired])).rowCount).toBe(1);
      expect(await runGeographicMatch()).toBe(false);
      expect(await persisted()).toEqual([nearest.organization]);
    } finally {
      await locker.query("ROLLBACK");
      await recovering;
    }
  } finally { locker.release(); }
  expect(await persisted()).toEqual([nearest.organization,next.organization]);
  await drain(id);
  expect(await persisted()).toEqual([nearest,next,tieFirst,tieSecond,edge,boundary].map(item => item.organization));
  const issued = await grants(id);
  expect(issued.every(row => row.category_id === tour && row.policy_version === packageOpportunityPolicy)).toBe(true);
  expect(issued.find(row => row.organization_id === edge.organization)?.operating_location_id).toBe(edge.location);
  for (const denied of [outside,otherCity,partial,incomplete,mismatched,undersized,branchRevoked,unapproved,unreviewed,suspended,...ordinary]) {
    expect(issued.some(row => row.organization_id === denied.organization)).toBe(false);
  }
  expect((await app.admin.query(`SELECT c.location_id,c.status FROM geographic_match_candidate c JOIN geographic_match_job j ON j.id=c.job_id
    WHERE (j.request_id,c.organization_id)=($1,$2)`,[id,branchRevoked.organization])).rows)
    .toEqual([{location_id:branchRevoked.location,status:"skipped"}]);
  expect((await app.admin.query("SELECT anchor_key,status FROM geographic_match_job WHERE request_id=$1",[id])).rows)
    .toEqual([{anchor_key:"kathmandu",status:"matched"}]);
  expect((await app.admin.query("SELECT 1 FROM marketplace_notice WHERE opportunity_id=ANY($1::uuid[])",[issued.map(row => row.id)])).rowCount).toBe(0);

  const first = issued[0]!;
  const detail = await readPackageOpportunity(owner.session,nearest.organization,first.id);
  expect(detail).toMatchObject({ kind:"package",start:"kathmandu",destinations:["pokhara","kathmandu"] });
  expect(detail.services).toHaveLength(4);
  expect(detail.services.find(line => line.category === hotel)).toMatchObject({matchingLocation:"pokhara",party:{adults:2,children:1},
    dates:{start:"2090-06-11",end:"2090-06-13"},attributes:{facilities:["Breakfast"]}});
  expect(detail.services.find(line => line.category === tour)).toMatchObject({matchingLocation:"pokhara",schedule:{time:"08:30"}});
  for (const value of [traveller.id,traveller.email,id,"Private pickup","Private service note","150000","450000","latitude"]) {
    expect(JSON.stringify(detail)).not.toContain(value);
  }
  await expect(readPackageOpportunity(owner.session,edge.organization,first.id)).rejects.toMatchObject({code:"missing"});
  await expect(readPackageOpportunity(stranger.session,agency!.id,first.id)).rejects.toMatchObject({code:"missing"});
  await expect(readSupplierOpportunity(owner.session,nearest.organization,first.id)).rejects.toMatchObject({code:"missing"});
  await expect(readQuotation(owner.session,nearest.organization,first.id)).rejects.toMatchObject({code:"missing"});
  await app.admin.query("INSERT INTO organization_membership(organization_id,user_id,role) VALUES ($1,$2,'admin')",[nearest.organization,stranger.id]);
  expect(await readPackageOpportunity(stranger.session,nearest.organization,first.id)).toEqual(detail);
  await app.admin.query("UPDATE organization_membership SET status='revoked' WHERE (organization_id,user_id)=($1,$2)",[nearest.organization,stranger.id]);
  await expect(readPackageOpportunity(stranger.session,nearest.organization,first.id)).rejects.toMatchObject({code:"missing"});

  await expect(createOpportunityGrant(mutate(reviewer),{requestId:id,revision:1,category:hotel,organizationId:ordinary[0]!.organization}))
    .rejects.toMatchObject({code:"forbidden"});
  await expect(app.app.query(`INSERT INTO supplier_quotation(opportunity_id,organization_id,request_id,request_revision,category_id,
    application_id,application_revision,created_by,draft) SELECT id,organization_id,request_id,revision,category_id,
    application_id,application_revision,$2,'{}' FROM supplier_opportunity WHERE id=$1`,[first.id,owner.id])).rejects.toMatchObject({code:"23514"});
  await expect(app.admin.query("UPDATE travel_request_service SET quantity=2 WHERE (request_id,revision,category_id)=($1,1,$2)",[id,hotel]))
    .rejects.toMatchObject({code:"23514"});
  const foreign = await request([tour],traveller);
  const foreignSource = await request([tour],traveller);
  await expect(app.admin.query(`INSERT INTO consumer_package_scope(request_id,revision,tour_line_id)
    SELECT $1,1,line_id FROM travel_request_service WHERE request_id=$2`,[foreign,foreignSource])).rejects.toMatchObject({code:"23503"});
  await expect(app.admin.query(`INSERT INTO consumer_package_scope(request_id,revision,tour_line_id)
    SELECT request_id,2,line_id FROM travel_request_service WHERE request_id=$1`,[foreign])).rejects.toMatchObject({code:"23503"});
  await expect(app.app.query(`INSERT INTO geographic_match_job(request_id,request_revision,category_id,service_line_id,consent_policy,owner_generation,mode,deadline,policy)
    SELECT request_id,revision,category_id,line_id,'travel-opportunity-service-v2',0,'automatic',now()+interval '1 day','service-50000-wgs84-fixture-v2'
    FROM travel_request_service WHERE request_id=$1 AND category_id=$2`,[id,hotel])).rejects.toMatchObject({code:"23503"});

  await app.admin.query(`UPDATE geographic_match_candidate SET status='pending' WHERE organization_id=$2 AND job_id=(SELECT id FROM geographic_match_job WHERE request_id=$1)`,[id,nearest.organization]);
  await app.admin.query("UPDATE geographic_match_job SET status='queued' WHERE request_id=$1",[id]);
  await drain(id);
  expect(await grants(id)).toEqual(issued);
  await app.admin.query("UPDATE consumer_package_provider SET revoked_at=statement_timestamp() WHERE organization_id=$1",[nearest.organization]);
  await expect(readPackageOpportunity(owner.session,nearest.organization,first.id)).rejects.toMatchObject({code:"missing"});
  await consent(id,traveller,1,"withdraw");
  const later = issued[1]!;
  await expect(readPackageOpportunity(owner.session,later.organization_id,later.id)).rejects.toMatchObject({code:"missing"});

  await consent(foreign,traveller);
  await drain(foreign);
  const tourGrant = (await grants(foreign)).find(grant => grant.organization_id === partial.organization);
  expect(tourGrant).toBeDefined();
  expect(await readPackageOpportunity(owner.session,partial.organization,tourGrant!.id)).toMatchObject({
    kind:"tour",start:"kathmandu",services:[{category:tour,matchingLocation:"pokhara"}],
  });
});

test("missing and unverified starts never fall back and an uncovered trip has a no-match state", async () => {
  const traveller = await identity("Location test traveller");
  for (const [start,status] of [[null,"location_required"],["ghandruk","location_required"],["koshi-tappu","no_match"]] as const) {
    const id = await request([tour,hotel],traveller,start);
    await consent(id,traveller);
    await drain(id);
    expect((await app.admin.query("SELECT status FROM geographic_match_job WHERE request_id=$1",[id])).rows).toEqual([{status}]);
    expect(await grants(id)).toEqual([]);
  }
});

test("replacing and cancelling an active package closes pending work and stale grant reads", async () => {
  const traveller = await identity("Revision test traveller");
  const id = await request([tour,hotel],traveller);
  await consent(id,traveller);
  await runGeographicMatch();
  const [first] = await grants(id);
  expect(first).toBeDefined();
  await changeReplacementDraft(mutate(traveller),id,{intent:"start",base:1});
  const replacement = await readReplacementDraft(traveller.session,id);
  const {revision} = await saveTravelRequest(mutate(traveller),id,replacement.draft,replacement.revision,1);
  await changeReplacementDraft(mutate(traveller),id,{intent:"submit",base:1,draft:revision});
  await drain(id);
  expect((await app.admin.query("SELECT status FROM geographic_match_job WHERE request_id=$1",[id])).rows).toEqual([{status:"suppressed"}]);
  await expect(readPackageOpportunity(owner.session,first!.organization_id,first!.id)).rejects.toMatchObject({code:"missing"});
  await consent(id,traveller,revision);
  const scopes = await app.admin.query("SELECT revision,tour_line_id FROM consumer_package_scope WHERE request_id=$1 ORDER BY revision",[id]);
  expect(scopes.rows.map(row => row.revision)).toEqual([1,revision]);
  expect(new Set(scopes.rows.map(row => row.tour_line_id)).size).toBe(2);
  await transitionTravelRequest(mutate(traveller),id,"cancel",revision);
  await drain(id);
  expect(await grants(id,revision)).toEqual([]);
});
