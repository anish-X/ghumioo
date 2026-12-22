import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { consumerQuotationCategories, type ConsumerQuotationCategory } from "@/config/category-capabilities";
import { packageOpportunityPolicy, serviceOpportunityPolicy } from "@/features/opportunities/contract";
import type { PackageDraft } from "@/features/quotations/package";
import { runGeographicMatch } from "@/server/geographic-matching/matcher";
import { changeOpportunityConsent } from "@/server/opportunities/consent";
import { readPackageComparison, readPackageQuotation, readPackageQuotationOversight, writePackageQuotation } from "@/server/quotations/package-quotations";
import { writeQuotation } from "@/server/quotations/quotations";
import { changeReplacementDraft, readReplacementDraft, saveTravelRequest, transitionTravelRequest } from "@/server/travel-requests/requests";
import { startFoundation } from "../support/foundation";
import { fixtureUserId } from "../support/opportunities";
import { packageAgency, packageFixtureFlags, packageGrants, packageRequest, preparePackageReviewer, retirePackageFixtureBranches } from "../support/package-quotations";

vi.mock(import("@/server/opportunities/policy"),async original => ({
  ...await original(),customerQuotationComparisonEnabled:vi.fn(() => true),
}));

const [hotel,transport,bus,tour] = consumerQuotationCategories;
const all = [hotel,transport,bus,tour];
const selections: ConsumerQuotationCategory[][] = [
  [tour],[tour,hotel],[tour,transport],[tour,bus],[tour,hotel,transport],[tour,hotel,bus],[tour,transport,bus],all,
];
let app: Awaited<ReturnType<typeof startFoundation>>;
let customer: Identity, reviewer: Identity, agency: Identity, rival: Identity, outsider: Identity;
let organization: string, second: string, ordinary: string;
type Identity = Awaited<ReturnType<typeof identity>>;
type Grant = Awaited<ReturnType<typeof packageGrants>>[number];

async function identity(name: string) {
  const user = await app.provision(undefined,name);
  return { ...user,id:await fixtureUserId(app.admin,user.email) };
}

beforeAll(async () => {
  app = await startFoundation(3212,true,true,false,true,true);
  for (const [key,value] of Object.entries({ ...app.env,...packageFixtureFlags })) if (value) vi.stubEnv(key,value);
  [customer,reviewer,agency,rival,outsider] = await Promise.all([
    identity("Private Traveller 6B2"),identity("Package Oversight 6B2"),identity("Private Agency A 6B2"),
    identity("Private Agency B 6B2"),identity("Ordinary Supplier 6B2"),
  ]);
  await preparePackageReviewer(app.admin,reviewer.id);
  organization = await packageAgency(app.admin,agency.id,reviewer.id,"Hidden Blue Agency",all);
  second = await packageAgency(app.admin,rival.id,reviewer.id,"Hidden Green Agency",all);
  ordinary = await packageAgency(app.admin,outsider.id,reviewer.id,"Ordinary Supplier",all,false);
});

beforeEach(async () => {
  // Keep the existing limiter active. Separate scenarios start in a fresh fixture window.
  await app.admin.query("DELETE FROM account_operation_limit WHERE user_id=ANY($1::text[])",[[agency.id,rival.id,customer.id]]);
});

afterAll(async () => {
  try {
    if (app) await retirePackageFixtureBranches(app.admin,[organization,second,ordinary].filter(Boolean));
  } finally { await app?.close(); vi.unstubAllEnvs(); }
});

function origin(user: Identity) {
  const headers = new Headers(user.session);
  headers.set("origin",app.baseURL);
  return headers;
}

function consent(id: string, decision:"agree" | "withdraw" = "agree") {
  return changeOpportunityConsent(origin(customer),{ id,revision:1,policy:packageOpportunityPolicy,decision });
}

async function match(categories = all, flexible = false) {
  const request = await packageRequest(app.admin,customer.id,categories,flexible);
  await consent(request);
  for (let i=0; i<12; i++) {
    const status = (await app.admin.query("SELECT status FROM geographic_match_job WHERE request_id=$1",[request])).rows[0]?.status;
    if (status === "matched") break;
    await runGeographicMatch();
  }
  const grants = await packageGrants(app.admin,request);
  return { request, first:grants.find(g => g.organization === organization)!, other:grants.find(g => g.organization === second)!, grants };
}

const change = (grant: Grant, command: object, user = agency) =>
  writePackageQuotation(origin(user),{ organizationId:grant.organization,opportunityId:grant.id,...command });
const read = (grant: Grant, user = agency) => readPackageQuotation(user.session,grant.organization,grant.id);
const comparison = (id: string) => readPackageComparison(customer.session,id);

async function draft(grant: Grant, user = agency) {
  await change(grant,{ intent:"start" },user);
  const state = (await read(grant,user))!;
  return { editVersion:state.editVersion!,draft:state.draft! };
}

function price(input: PackageDraft, total = "65000.01", itemized = false, conditional = false): PackageDraft {
  return { ...input, total, priceMode:itemized ? "itemized" : "total", services:input.services.map((line,index) => ({
    ...line,availability:conditional && index === 0 ? "conditional" : "confirmed", allocation:index === 0 ? total : "0",
  })) };
}

async function review(grant: Grant, user = agency, total?: string, conditional = false) {
  const initial = await draft(grant,user);
  await change(grant,{ ...initial,intent:"review",draft:price(initial.draft,total,false,conditional) },user);
  return (await read(grant,user))!.editVersion!;
}

const submit = (grant: Grant, editVersion: number, user = agency) => change(grant,{ intent:"submit",editVersion,complete:true },user);

test("every approved Tour combination publishes one exact complete package", async () => {
  for (const categories of selections) {
    const { request,first,grants } = await match(categories);
    expect(grants).toHaveLength(2);
    expect(grants.map(grant => grant.organization)).not.toContain(ordinary);
    await submit(first,await review(first));
    const published = await comparison(request);
    expect(published.current).toHaveLength(1);
    expect(published.current[0]).toMatchObject({ version:1,totalMinor:6500001 });
    expect(published.current[0]!.services.map(line => line.category)).toEqual(categories);
    expect(published.package.services.map(line => [line.category,line.required])).toEqual(categories.map(category => [category,true]));
    expect((await app.admin.query("SELECT 1 FROM supplier_quotation WHERE request_id=$1",[request])).rowCount).toBe(0);
  }
});

test("price validation, implicit and reconciled itemized prices, draft privacy and fixed availability terms", async () => {
  const { request,first,other } = await match([tour,hotel,bus],true);
  const initial = await draft(first);
  const prepared = price(initial.draft,"65000.01",true,true);
  expect((await comparison(request)).current).toEqual([]);
  const draftReference = (await app.admin.query("SELECT public_reference FROM consumer_package_quotation WHERE opportunity_id=$1",[first.id])).rows[0]!.public_reference;
  expect((await readPackageQuotationOversight(reviewer.session)).rows).not.toContainEqual(expect.objectContaining({ reference:draftReference }));
  const invalid: Array<[unknown,string | RegExp]> = [
    [{ ...prepared,currency:"USD" },/fields/],
    [{ ...prepared,description:"email@invalid.test" },/fields/],
    ...["-1","0","0.00","1.001","1e5","1000000000.01","9999999999.99"].map<[unknown,RegExp]>(total =>
      [{ ...prepared,total },/positive NPR/]),
    [{ ...prepared,services:prepared.services.slice(0,2) },/every service/],
    [{ ...prepared,services:[prepared.services[0],prepared.services[0],prepared.services[2]] },/exactly once/],
    [{ ...prepared,services:prepared.services.map((line,i) => i ? line : { ...line,lineId:randomUUID() }) },/exactly once/],
    [{ ...prepared,services:prepared.services.map((line,i) => i ? line : { ...line,availability:"confirmed" }) },/flexible dates/],
    [{ ...prepared,services:prepared.services.map((line,i) => i ? line : { ...line,allocation:"" }) },/allocation/],
    [{ ...prepared,services:prepared.services.map((line,i) => i ? line : { ...line,allocation:"-1" }) },/allocation/],
    [{ ...prepared,services:prepared.services.map((line,i) => i ? line : { ...line,allocation:"65000.00" }) },/add up exactly/],
  ];
  for (const [value,message] of invalid) await expect(change(first,{ ...initial,intent:"review",draft:value })).rejects.toThrow(message);
  await change(first,{ ...initial,intent:"review",draft:prepared });
  const saved = (await read(first))!;
  expect(saved.review?.totalMinor).toBe(6500001);
  expect(saved.review?.services.map(line => line.allocation)).toEqual([6500001,0,0]);
  expect((await comparison(request)).current).toHaveLength(0);
  await expect(change(first,{ intent:"submit",editVersion:saved.editVersion,complete:false })).rejects.toMatchObject({ code:"invalid" });
  await submit(first,saved.editVersion!);
  await submit(other,await review(other,rival,"65000.00",true),rival);
  const result = await comparison(request);
  expect(result.current.map(row => row.totalMinor)).toEqual([6500000,6500001]);
  expect(result.current[0]!.services.every(line => line.allocation === undefined)).toBe(true);
  expect(result.current[1]!.services[0]).toMatchObject({ category:tour,availability:"conditional",allocation:6500001 });
  for (const secret of [agency.id,agency.email,organization,other.id,first.id,"Hidden Blue Agency","Hidden Green Agency","submitted_by"]) {
    if (secret) expect(JSON.stringify(result)).not.toContain(secret);
  }
  const supplier = await read(first);
  for (const secret of [customer.id,customer.email,request,"Private customer note","Private service note","latitude","450000","150000"]) {
    expect(JSON.stringify(supplier)).not.toContain(secret);
  }
  expect((await readPackageQuotationOversight(reviewer.session)).rows.some(row => row.reference === result.current[1]!.reference)).toBe(true);
  await expect(readPackageQuotationOversight(outsider.session)).rejects.toMatchObject({ code:"missing" });
});

test("creation, competing edits, submission retries, revision supersession and durable withdrawal", async () => {
  const { request,first,other } = await match();
  await Promise.all([change(first,{intent:"start"}),change(first,{intent:"start"})]);
  const initial = (await read(first))!;
  const outcomes = await Promise.allSettled([
    change(first,{ intent:"save",editVersion:initial.editVersion,draft:price(initial.draft!,"800") }),
    change(first,{ intent:"save",editVersion:initial.editVersion,draft:price(initial.draft!,"801") }),
  ]);
  expect(outcomes.map(outcome => outcome.status).sort()).toEqual(["fulfilled","rejected"]);
  expect(outcomes.find(outcome => outcome.status === "rejected")).toMatchObject({ reason:{ code:"conflict" } });
  const edit = await review(first,agency,"800");
  await Promise.all([submit(first,edit),submit(first,edit)]);
  const history = () => app.admin.query("SELECT * FROM consumer_package_quotation_version WHERE opportunity_id=$1 ORDER BY version",[first.id]);
  const original = (await history()).rows[0];
  expect((await history()).rowCount).toBe(1);
  const otherEdit = await review(other,rival,"800");
  await submit(other,otherEdit,rival);
  const tied = (await comparison(request)).current.map(row => row.reference);
  expect(tied).toEqual([...tied].sort());

  const latest = (await read(first))!;
  await change(first,{ intent:"revise",version:1,editVersion:latest.editVersion });
  expect((await comparison(request)).current.map(row => row.reference)).toEqual(tied);
  const next = await review(first,agency,"799.99");
  await submit(first,next);
  await submit(first,edit);
  expect((await history()).rows).toEqual([original,expect.objectContaining({ version:2,total_minor:"79999" })]);
  const result = await comparison(request);
  expect(result.current.map(row => row.version)).toEqual([2,1]);
  expect(result.history).toEqual([{ reference:result.current[0]!.reference,version:1,status:"Superseded" }]);
  const state = (await read(first))!;
  const withdrawal = { intent:"withdraw",version:2,editVersion:state.editVersion };
  const racing = await Promise.allSettled([change(first,withdrawal),change(first,{ ...withdrawal,intent:"revise" })]);
  expect(racing.map(row => row.status).sort()).toEqual(["fulfilled","rejected"]);
  const after = (await read(first))!;
  await change(first,{ ...withdrawal,editVersion:after.editVersion });
  await change(first,withdrawal);
  expect((await comparison(request)).current).toHaveLength(1);
  expect((await comparison(request)).history).toContainEqual({ reference:result.current[0]!.reference,version:2,status:"Withdrawn" });
  expect((await app.admin.query("SELECT count(*)::int AS count FROM consumer_package_quotation_withdrawal WHERE opportunity_id=$1",[first.id])).rows[0])
    .toEqual({ count:1 });
});

test("tenant, qualification, member, ineligible supplier, cancellation, replacement and phase boundaries", async () => {
  const { request,first,other } = await match([tour,hotel]);
  const edit = await review(first);
  await expect(read(first,outsider)).rejects.toMatchObject({ code:"missing" });
  await expect(read({ ...first,organization:second },rival)).resolves.toBeNull();
  await expect(change({ ...first,organization:ordinary },{ intent:"start" },outsider)).rejects.toMatchObject({ code:"missing" });
  await expect(readPackageComparison(outsider.session,request)).rejects.toMatchObject({ code:"missing" });
  await expect(readPackageComparison(customer.session,randomUUID())).rejects.toMatchObject({ code:"missing" });
  await expect(writeQuotation(origin(agency),{ intent:"start",organizationId:organization,opportunityId:first.id })).rejects.toMatchObject({ code:"missing" });
  await app.admin.query("INSERT INTO organization_membership(organization_id,user_id,role) VALUES($1,$2,'admin') ON CONFLICT DO NOTHING",[organization,outsider.id]);
  const outsiderEdit = (await read(first,outsider))!.editVersion;
  expect(outsiderEdit).toBe(edit);
  await app.admin.query("UPDATE organization_membership SET status='revoked' WHERE (organization_id,user_id)=($1,$2)",[organization,outsider.id]);
  await expect(submit(first,edit,outsider)).rejects.toMatchObject({ code:"missing" });
  await submit(first,edit);
  await transitionTravelRequest(origin(customer),request,"cancel",1);
  expect((await comparison(request)).current).toEqual([]);
  await expect(read(first)).rejects.toMatchObject({ code:"missing" });
  await expect(change(other,{ intent:"start" },rival)).rejects.toMatchObject({ code:"missing" });

  const isolated = await match([tour]);
  await submit(isolated.first,await review(isolated.first));
  await changeReplacementDraft(origin(customer),isolated.request,{ intent:"start",base:1 });
  const replacement = await readReplacementDraft(customer.session,isolated.request);
  const { revision } = await saveTravelRequest(origin(customer),isolated.request,replacement.draft,replacement.revision,1);
  await changeReplacementDraft(origin(customer),isolated.request,{ intent:"submit",base:1,draft:revision });
  await expect(comparison(isolated.request)).rejects.toMatchObject({ code:"missing" });
  await expect(read(isolated.first)).rejects.toMatchObject({ code:"missing" });
  vi.stubEnv("GHUMIOO_AUTO_QUOTATION_FIXTURES","false");
  try {
    await expect(change(isolated.first,{ intent:"start" })).rejects.toMatchObject({ code:"missing" });
  } finally { vi.stubEnv("GHUMIOO_AUTO_QUOTATION_FIXTURES","true"); }
});

test("revoking the submitter removes the current offer while an authorized member retains quotation history", async () => {
  const { request,first } = await match([tour]);
  const delegate = await identity("Revocable package delegate");
  await app.admin.query("INSERT INTO organization_membership(organization_id,user_id,role) VALUES($1,$2,'admin')",[organization,delegate.id]);
  await submit(first,await review(first,delegate),delegate);
  const published = (await comparison(request)).current[0]!;
  await app.admin.query("UPDATE organization_membership SET status='revoked' WHERE (organization_id,user_id)=($1,$2)",[organization,delegate.id]);
  expect((await comparison(request)).current).toEqual([]);
  expect((await comparison(request)).history).toEqual([{ reference:published.reference,version:1,status:"Unavailable" }]);
  expect((await read(first))?.versions[0]).toMatchObject({ version:1,published:false });
  await expect(read(first,delegate)).rejects.toMatchObject({ code:"missing" });
});

test("earliest constituent deadline caps a 72-hour quote and the maximum NPR total remains exact", async () => {
  const request = await packageRequest(app.admin,customer.id,[tour,hotel]);
  const { rows: [deadline] } = await app.admin.query<{ deadline: Date }>(
    `WITH changed AS (
       UPDATE travel_request_service SET service_schedule=jsonb_set(service_schedule,'{dates,start}',
         to_jsonb(to_char((clock_timestamp() AT TIME ZONE 'Asia/Kathmandu')::date + 1,'YYYY-MM-DD')))
       WHERE request_id=$1 AND category_id=$2 RETURNING service_schedule
     )
     SELECT consumer_line_deadline(q.updated_at,r.departure_date,changed.service_schedule) AS deadline
     FROM travel_request q JOIN travel_request_revision r ON (r.request_id,r.revision)=(q.id,q.revision)
     CROSS JOIN changed WHERE q.id=$1`,[request,tour],
  );
  await consent(request);
  await runGeographicMatch();
  const first = (await packageGrants(app.admin,request)).find(grant => grant.organization === organization)!;
  const initial = await draft(first);
  await change(first,{ ...initial,intent:"review",draft:{ ...price(initial.draft,"1000000000.00",true),validityHours:"72" } });
  const saved = (await read(first))!;
  expect(saved.review?.validUntil).toEqual(deadline!.deadline);
  await submit(first,saved.editVersion!);
  expect((await comparison(request)).current[0]).toMatchObject({ totalMinor:100000000000,validUntil:deadline!.deadline });
});

async function waitOn(locker: PoolClient) {
  const pid = (await locker.query("SELECT pg_backend_pid() AS pid")).rows[0]!.pid;
  await expect.poll(async () => (await app.admin.query(
    "SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND $1 = ANY(pg_blocking_pids(pid))",[pid],
  )).rowCount).toBeGreaterThan(0);
}

test("submission waiting on consent, request replacement and organization changes rechecks live state", async () => {
  for (const outcome of ["withdrawn","replaced","suspended"] as const) {
    const { request,first } = await match([tour]);
    const edit = await review(first);
    let successor: number | undefined;
    if (outcome === "replaced") {
      await changeReplacementDraft(origin(customer),request,{ intent:"start",base:1 });
      const draft = await readReplacementDraft(customer.session,request);
      successor = draft.revision;
    }
    const locker = await app.admin.connect();
    try {
      await locker.query("BEGIN");
      if (outcome === "suspended") await locker.query("SELECT 1 FROM organization WHERE id=$1 FOR UPDATE",[organization]);
      else await locker.query("SELECT 1 FROM travel_request WHERE id=$1 FOR UPDATE",[request]);
      const pending = submit(first,edit).catch((error: unknown) => error);
      await waitOn(locker);
      if (outcome === "suspended") await locker.query("UPDATE organization SET status='suspended' WHERE id=$1",[organization]);
      else if (outcome === "withdrawn") {
        await locker.query("UPDATE travel_opportunity_consent SET withdrawn_at=clock_timestamp() WHERE request_id=$1",[request]);
      } else await locker.query("UPDATE travel_request SET revision=$2 WHERE id=$1",[request,successor]);
      await locker.query("COMMIT");
      expect(await pending).toMatchObject({ code:"missing" });
      expect((await app.admin.query("SELECT 1 FROM consumer_package_quotation_version WHERE opportunity_id=$1",[first.id])).rowCount).toBe(0);
      if (outcome === "suspended") await app.admin.query("UPDATE organization SET status='active' WHERE id=$1",[organization]);
    } finally {
      await locker.query("ROLLBACK");
      locker.release();
    }
  }
});

test("expiry after a quotation lock wait and provider revocation remove live availability", async () => {
  const { request,first,other } = await match([tour]);
  const otherEdit = await review(other,rival);
  await submit(other,otherEdit,rival);
  const edit = await review(first);
  // Give the tested grant and its reviewed draft the same short, database-clock deadline.
  const { rows: [cutoff] } = await app.admin.query(
    "UPDATE supplier_opportunity SET expires_at=clock_timestamp()+interval '2 seconds' WHERE id=$1 RETURNING expires_at",[first.id],
  );
  const locker = await app.admin.connect();
  try {
    await locker.query("BEGIN");
    await locker.query("SELECT 1 FROM consumer_package_quotation WHERE opportunity_id=$1 FOR UPDATE",[first.id]);
    const pending = submit(first,edit).catch((error: unknown) => error);
    await waitOn(locker);
    await expect.poll(async () => (await locker.query("SELECT clock_timestamp() >= $1::timestamptz AS expired",[cutoff!.expires_at])).rows[0]?.expired,{ timeout:5000 }).toBe(true);
    await locker.query("COMMIT");
    expect(await pending).toMatchObject({ code:"missing" });
  } finally {
    await locker.query("ROLLBACK");
    locker.release();
  }
  expect((await comparison(request)).current).toHaveLength(1);
  await app.admin.query("UPDATE consumer_package_provider SET revoked_at=clock_timestamp() WHERE organization_id=$1",[second]);
  expect((await comparison(request)).history).toContainEqual(expect.objectContaining({ status:"Unavailable" }));
  expect((await comparison(request)).current).toEqual([]);
  await expect(read(other,rival)).rejects.toMatchObject({ code:"missing" });
});

test("database rejects unrelated members, invalid money, independent grants and mutation of submitted snapshots", async () => {
  const { first,request } = await match([tour]);
  const edit = await review(first);
  const quote = (await read(first))!;
  const { rows: [line] } = await app.admin.query("SELECT line_id FROM travel_request_service WHERE request_id=$1",[request]);
  const foreign = await packageRequest(app.admin,customer.id,[transport]);
  await changeOpportunityConsent(origin(customer),{ id:foreign,revision:1,decision:"agree",policy:serviceOpportunityPolicy });
  await runGeographicMatch();
  const { rows: [source] } = await app.admin.query(
    `SELECT g.id,l.line_id FROM supplier_opportunity g JOIN travel_request_service l ON l.line_id=g.service_line_id
     WHERE (g.request_id,g.organization_id)=($1,$2)`,[foreign,organization],
  );
  expect(source).toBeDefined();
  await expect(change({ id:source!.id,organization },{ intent:"start" })).rejects.toMatchObject({ code:"missing" });
  await expect(app.app.query(
    "INSERT INTO consumer_package_quotation(opportunity_id,organization_id,request_id,request_revision,created_by) VALUES($1,$2,$3,1,$4)",
    [source!.id,organization,foreign,agency.id],
  )).rejects.toMatchObject({ code:"23503" });
  const insert = (availability: object, allocations: object | null, amount = "6500001", currency = "NPR") => app.app.query(
    `INSERT INTO consumer_package_quotation_version(opportunity_id,version,source_edit_version,currency,total_minor,
      availability,allocations,valid_until,submitted_by,submission_auth_generation,submission_membership_generation)
     SELECT h.opportunity_id,1,h.edit_version,$2,$3,$4,$5,h.review_expires_at,$6,u.decision_auth_generation,m.decision_auth_generation
       FROM consumer_package_quotation h JOIN organization_membership m ON (m.organization_id,m.user_id)=(h.organization_id,$6)
       JOIN "user" u ON u.id=m.user_id WHERE h.opportunity_id=$1`,[first.id,currency,amount,availability,allocations,agency.id],
  );
  const confirmed = { [line!.line_id]:"confirmed" };
  for (const broken of [() => insert({},null),() => insert({[source!.line_id]:"confirmed"},null),() => insert(confirmed,{}),
    () => insert(confirmed,{[line!.line_id]:6500000}),() => insert(confirmed,{[line!.line_id]:-1}),
    () => insert(confirmed,{[line!.line_id]:6500001.01}),() => insert(confirmed,null,"0"),
    () => insert(confirmed,null,"6500001","USD"),() => insert(confirmed,null,"6500002")]) {
    await expect(broken()).rejects.toMatchObject({ code:"23514" });
  }
  await expect(insert(confirmed,null,"9223372036854775808")).rejects.toMatchObject({ code:"22003" });
  const missingOpportunity = randomUUID();
  const insertMissingOpportunity =
    "INSERT INTO consumer_package_quotation(opportunity_id,organization_id,request_id,request_revision,created_by) VALUES($1,$2,$3,1,$4)";
  const missingArgs = [missingOpportunity,organization,request,agency.id];
  await expect(change({ id:missingOpportunity,organization },{ intent:"start" })).rejects.toMatchObject({ code:"missing" });
  expect((await app.app.query("SELECT row_security_active('public.consumer_package_quotation') AS active")).rows)
    .toEqual([{ active:true }]);
  // Migration 049 requires a runtime-visible opportunity before the foreign key is checked.
  await expect(app.app.query(insertMissingOpportunity,missingArgs)).rejects.toMatchObject({ code:"42501" });
  expect((await app.admin.query(`SELECT current_user=pg_get_userbyid(relowner) AS owner,
      row_security_active(oid) AS active FROM pg_class WHERE oid='public.consumer_package_quotation'::regclass`)).rows)
    .toEqual([{ owner:true,active:false }]);
  await expect(app.admin.query(insertMissingOpportunity,missingArgs)).rejects.toMatchObject({
    code:"23503", constraint:"consumer_package_quotation_opportunity_id_organization_id__fkey",
  });
  expect((await app.admin.query("SELECT 1 FROM consumer_package_quotation WHERE opportunity_id=$1",[missingOpportunity])).rowCount)
    .toBe(0);
  expect(quote.review).not.toBeNull();
  await submit(first,edit);
  await expect(app.app.query("UPDATE consumer_package_quotation_version SET total_minor=1 WHERE opportunity_id=$1",[first.id])).rejects.toMatchObject({ code:"42501" });
  await expect(app.admin.query("UPDATE consumer_package_quotation_version SET total_minor=1 WHERE opportunity_id=$1",[first.id])).rejects.toMatchObject({ code:"23514" });
  await expect(app.app.query("DELETE FROM consumer_package_quotation_version WHERE opportunity_id=$1",[first.id])).rejects.toMatchObject({ code:"42501" });
  await expect(app.admin.query("UPDATE consumer_package_quotation SET request_id=$2,edit_version=edit_version+1 WHERE opportunity_id=$1",[first.id,foreign]))
    .rejects.toMatchObject({ code:"23514" });
});
