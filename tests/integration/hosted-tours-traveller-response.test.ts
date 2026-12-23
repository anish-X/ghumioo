import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { packageOpportunityPolicy } from "@/features/opportunities/contract";
import { SimulatedResendEmailAdapter } from "@/server/notifications/adapters/simulated-resend";
import { SimulatedSparrowSmsAdapter } from "@/server/notifications/adapters/simulated-sparrow-sms";
import { runNotificationWorkerPass } from "@/server/notifications/worker";
import { changeOpportunityConsent } from "@/server/opportunities/consent";
import { issueHostedToursOpportunity } from "@/server/opportunities/hosted-tours-issuance";
import { readHostedToursPackageOffer } from "@/server/quotations/hosted-tours-package";
import {
  handleHostedToursResponse, readHostedToursPackageComparison, readTravellerHostedToursResponse, requestHostedToursResponse,
} from "@/server/quotations/hosted-tours-traveller-response";
import { readPackageQuotation, writePackageQuotation } from "@/server/quotations/package-quotations";
import { draft, prepareHostedToursIssuance, privateNote, privatePickup } from "../support/hosted-tours-issuance";

let app: Awaited<ReturnType<typeof prepareHostedToursIssuance>>;
const comparisonFlag = "GHUMIOO_HOSTED_TOURS_QUOTATION_COMPARISON_ENABLED";
const responseFlag = "GHUMIOO_HOSTED_TOURS_QUOTATION_RESPONSE_ENABLED";
const publicationFlag = "GHUMIOO_HOSTED_TOURS_QUOTATION_PUBLICATION_ENABLED";
const closedTables = [
  "marketplace_notice","marketplace_notice_delivery","supplier_notification_intent","supplier_notification_job",
  "supplier_notification_attempt","supplier_notification_sim_ledger","consumer_package_selection",
  "consumer_package_reconfirmation","consumer_package_reconfirmation_response","consumer_package_acceptance",
  "consumer_offer_acceptance","consumer_checkout_order","consumer_checkout_item",
] as const;

beforeAll(async () => {
  app = await prepareHostedToursIssuance({ response:true });
  await app.grant();
  await app.admin.query(`INSERT INTO hosted_tours_quotation_capability(generation,capability)
    SELECT $1,unnest(ARRAY['authoring','publication','comparison','response'])`,[app.pilot.generation]);
  Object.assign(app.env,{
    GHUMIOO_HOSTED_TOURS_QUOTATION_ENABLED:"true",
    [publicationFlag]:"true",[comparisonFlag]:"true",[responseFlag]:"true",
  });
});
beforeEach(async () => {
  await app.admin.query("DELETE FROM account_operation_limit WHERE user_id=ANY($1::text[])",[[app.recipient.id,app.other.id,app.traveller.id]]);
});
afterAll(async () => {
  if (!app) return;
  try {
    for (const table of closedTables) expect((await app.admin.query(`SELECT count(*)::int FROM ${table}`)).rows[0]?.count, table).toBe(0);
    const adapters = { email:new SimulatedResendEmailAdapter(),sms:new SimulatedSparrowSmsAdapter() };
    const email = vi.spyOn(adapters.email,"dispatch");
    const sms = vi.spyOn(adapters.sms,"dispatch");
    await expect(runNotificationWorkerPass({ adapters,env:{
      ...app.env,GHUMIOO_NOTIFICATION_WORKER_LOCAL_SIMULATION:"true",GHUMIOO_NOTIFICATION_PROVIDER:"simulated",
    } })).rejects.toThrow("tours_pilot_in_app_only");
    expect(email).not.toHaveBeenCalled();
    expect(sms).not.toHaveBeenCalled();
    console.log("No request-derived delivery, fixture commercial decisions or checkout records.");
  } finally {
    await app.admin.query("SELECT public.revoke_hosted_tours_pilot_authority($1,$2)",[app.pilot.id,app.pilot.generation]);
    await app.close();
  }
});

const date = (days: number) => new Date(Date.now()+days*86_400_000).toISOString().slice(0,10);
const fixed = () => ({ ...draft,dateMode:"exact" as const,departure:date(8) });
type Issuance = Awaited<ReturnType<typeof app.prepare>>;
const compare = (target: { requestId:string; revision:number }, actor = app.traveller) =>
  readHostedToursPackageComparison(actor.headers,target.requestId,String(target.revision));

async function author(issued: Issuance, options: { second?:boolean; confirmed?:boolean; held?:boolean; short?:boolean } = {}) {
  const { organizationId,locationId } = options.second ? app.second : app.first;
  const supplier = options.second ? app.other : app.recipient;
  const { opportunityId } = await issueHostedToursOpportunity(app.operator.headers,{ ...issued,organizationId,locationId });
  const keys = { organizationId,opportunityId };
  const change = (command: object) => writePackageQuotation(supplier.headers,{ ...keys,...command });
  const read = () => readPackageQuotation(supplier.headers,organizationId,opportunityId);
  await change({ intent:"start" });
  const state = (await read())!;
  const kind = options.confirmed ? "follow_up" as const : "reconfirmation" as const;
  const availability = options.confirmed ? "confirmed" as const : "conditional" as const;
  const terms = { ...state.draft!, total:options.second ? "1900" : "1200.01",
    services:state.draft!.services.map(line => ({ ...line,availability })) };
  await change({ intent:"review",editVersion:state.editVersion,draft:terms });
  const { rows:[header] } = await app.admin.query<{ reference:string; edit:number; deadline:Date }>(options.short
    ? `UPDATE consumer_package_quotation SET review_expires_at=clock_timestamp()+interval '3 seconds',edit_version=edit_version+1
        WHERE opportunity_id=$1 RETURNING public_reference AS reference,edit_version AS edit,review_expires_at AS deadline`
    : `SELECT public_reference AS reference,edit_version AS edit,review_expires_at AS deadline
        FROM consumer_package_quotation WHERE opportunity_id=$1`,[opportunityId]);
  if (options.held) app.env[publicationFlag] = "false";
  try {
    await change({ intent:"submit",editVersion:header!.edit,complete:true });
  } finally {
    app.env[publicationFlag] = "true";
  }
  const request = { requestId:issued.requestId,revision:issued.revision,reference:header!.reference,version:1,kind };
  return { request, keys, supplier, change, read, terms, deadline:header!.deadline };
}
type Quote = Awaited<ReturnType<typeof author>>;
const requestResponse = (quote: Quote) => requestHostedToursResponse(app.traveller.headers,quote.request);
const handle = (quote: Quote,outcome: "acknowledged" | "confirmed" | "declined",schedules = {},actor = quote.supplier) =>
  handleHostedToursResponse(actor.headers,{ ...quote.keys,version:quote.request.version,outcome,schedules });

async function counts({ keys }: Quote) {
  const { rows:[result] } = await app.admin.query(`SELECT
    (SELECT count(*)::int FROM hosted_tours_package_response_request WHERE opportunity_id=$1) AS requests,
    (SELECT count(*)::int FROM hosted_tours_package_response_outcome WHERE opportunity_id=$1) AS outcomes,
    (SELECT count(*)::int FROM audit_event WHERE resource_id=$1::text
      AND action IN ('hosted_tours_package_quotation.response_requested','hosted_tours_package_quotation.response_handled')) AS audits`,[keys.opportunityId]);
  return result;
}

test("owner gets a truthful empty state, two ordered complete offers and allowlisted matching exact details", async () => {
  const issued = await app.prepare();
  expect(await compare(issued)).toMatchObject({ offers:[],revision:issued.revision });
  expect(await compare(issued,app.outsider)).toBeNull();
  expect(await compare({ ...issued,revision:issued.revision+1 })).toBeNull();
  const first = await author(issued);
  const second = await author(issued,{ second:true });
  const comparison = (await compare(issued))!;
  expect(comparison.offers.map(({ reference,totalMinor }) => ({ reference,totalMinor }))).toEqual([
    { reference:first.request.reference,totalMinor:120001 },{ reference:second.request.reference,totalMinor:190000 },
  ]);
  expect(comparison.itinerary.services.map(({ category }) => category)).toEqual(["tours-experiences","transport"]);
  for (const quote of [first,second]) {
    const exact = await readHostedToursPackageOffer(app.traveller.headers,issued.requestId,quote.request.reference,"1");
    expect(comparison.offers.find(offer => offer.reference === quote.request.reference)).toEqual(exact);
  }
  for (const privateValue of [app.recipient.id,app.recipient.name,app.recipient.phone,app.traveller.email,privateNote,privatePickup,
    app.first.organizationId,first.keys.opportunityId,"689531"]) {
    expect(JSON.stringify(comparison)).not.toContain(privateValue);
  }
  app.env[comparisonFlag] = "false";
  try {
    expect(await compare(issued)).toBeNull();
    expect(await readHostedToursPackageOffer(app.traveller.headers,issued.requestId,first.request.reference,"1")).toBeTruthy();
  } finally { app.env[comparisonFlag] = "true"; }
});

test("nonbinding follow-up and supplier acknowledgement replay once, with constrained actor and scope", async () => {
  const issued = await app.prepare(app.operator,fixed());
  const quote = await author(issued,{ confirmed:true });
  const unrelated = await app.submitted(fixed());
  await expect(requestHostedToursResponse(app.outsider.headers,quote.request)).rejects.toMatchObject({ code:"missing" });
  await expect(requestHostedToursResponse(app.traveller.headers,{ ...quote.request,requestId:unrelated.requestId })).rejects.toMatchObject({ code:"missing" });
  await expect(requestHostedToursResponse(app.traveller.headers,{ ...quote.request,kind:"reconfirmation" })).rejects.toMatchObject({ code:"missing" });
  await expect(handle(quote,"acknowledged")).rejects.toMatchObject({ code:"missing" });
  expect(await counts(quote)).toEqual({ requests:0,outcomes:0,audits:0 });
  expect(await Promise.all([requestResponse(quote),requestResponse(quote)])).toEqual(Array(2).fill(expect.objectContaining({ status:"pending",kind:"follow_up" })));
  expect(await counts(quote)).toEqual({ requests:1,outcomes:0,audits:1 });
  await expect(handle(quote,"acknowledged",{},app.other)).rejects.toMatchObject({ code:"missing" });
  await expect(handleHostedToursResponse(app.other.headers,{ organizationId:app.second.organizationId,opportunityId:quote.keys.opportunityId,
    version:1,outcome:"acknowledged",schedules:{} })).rejects.toMatchObject({ code:"missing" });
  await expect(handle(quote,"confirmed")).rejects.toMatchObject({ code:"missing" });
  expect(await Promise.all([handle(quote,"acknowledged"),handle(quote,"acknowledged")])).toEqual(Array(2).fill(expect.objectContaining({ status:"acknowledged" })));
  expect(await requestResponse(quote)).toMatchObject({ status:"acknowledged" });
  expect(await counts(quote)).toEqual({ requests:1,outcomes:1,audits:2 });
  expect((await quote.read())).toMatchObject({ pilotResponse:{ status:"acknowledged" } });
});

test("conditional packages validate exact dates, preserve immutable terms and reject a differing replay", async () => {
  const quote = await author(await app.prepare());
  expect(await requestResponse(quote)).toMatchObject({ kind:"reconfirmation",status:"pending",schedules:null });
  for (const schedules of [{}, { "tours-experiences":{ start:date(9),end:date(10) } }]) {
    await expect(handle(quote,"confirmed",schedules)).rejects.toMatchObject({ code:"22023" });
  }
  expect(await counts(quote)).toEqual({ requests:1,outcomes:0,audits:1 });
  const schedules = {
    "tours-experiences":{ start:date(9),end:date(11) },
    transport:{ start:date(9),end:date(11) },
  };
  expect(await handle(quote,"confirmed",schedules)).toMatchObject({ status:"confirmed",schedules });
  await expect(handle(quote,"declined")).rejects.toMatchObject({ code:"23505" });
  const { requestId,reference,version } = quote.request;
  expect(await readTravellerHostedToursResponse(app.traveller.headers,{ requestId,reference,version }))
    .toMatchObject({ response:{ status:"confirmed",schedules } });
  expect(await counts(quote)).toEqual({ requests:1,outcomes:1,audits:2 });
  const submitted = (await quote.read())!;
  await quote.change({ intent:"revise",editVersion:submitted.editVersion,version:1 });
  const revised = (await quote.read())!;
  await quote.change({ intent:"review",editVersion:revised.editVersion,draft:quote.terms });
  const reviewed = (await quote.read())!;
  await quote.change({ intent:"submit",editVersion:reviewed.editVersion,complete:true });
  expect((await compare(quote.request))?.offers.map(offer => offer.version)).toEqual([2]);
  await expect(requestResponse(quote)).rejects.toMatchObject({ code:"missing" });
  await expect(handle(quote,"confirmed",schedules)).rejects.toMatchObject({ code:"missing" });
  const v2 = (await quote.read())!;
  await quote.change({ intent:"withdraw",editVersion:v2.editVersion,version:2 });
  expect((await compare(quote.request))?.offers).toEqual([]);
  await expect(requestHostedToursResponse(app.traveller.headers,{ ...quote.request,version:2 })).rejects.toMatchObject({ code:"missing" });
  expect(await counts(quote)).toEqual({ requests:1,outcomes:1,audits:2 });
});

test("conditional offers on fixed dates reconfirm the frozen itinerary without supplier date substitutions", async () => {
  const quote = await author(await app.prepare(app.operator,fixed()));
  await requestResponse(quote);
  await expect(handle(quote,"confirmed",{ transport:{ start:date(10),end:date(10) } }))
    .rejects.toMatchObject({ code:"22023" });
  const response = await handle(quote,"confirmed");
  expect(response.status).toBe("confirmed");
  expect(response.schedules).toMatchObject({
    "tours-experiences":{ start:date(8) }, transport:{ start:date(8) },
  });
  expect(await counts(quote)).toEqual({ requests:1,outcomes:1,audits:2 });
});

test("held and invalid projection, missing contact proof, withdrawn consent and runtime privileges fail closed", async () => {
  const issued = await app.prepare();
  const held = await author(issued,{ held:true });
  const published = await author(issued,{ second:true });
  expect((await compare(issued))?.offers.map(offer => offer.reference)).toEqual([published.request.reference]);
  await expect(requestResponse(held)).rejects.toMatchObject({ code:"missing" });
  const phone = (await app.admin.query("SELECT phone_verified_at FROM user_contact WHERE user_id=$1",[app.traveller.id])).rows[0]!.phone_verified_at;
  await app.admin.query("UPDATE user_contact SET phone_verified_at=NULL,phone_verification_generation=phone_verification_generation+1 WHERE user_id=$1",
    [app.traveller.id]);
  try {
    expect(await compare(issued)).toBeNull();
    await expect(requestResponse(published)).rejects.toMatchObject({ code:"missing" });
  } finally {
    await app.admin.query("UPDATE user_contact SET phone_verified_at=$2,phone_verification_generation=phone_verification_generation+1 WHERE user_id=$1",
      [app.traveller.id,phone]);
  }
  const projection = (await app.admin.query("SELECT projection FROM consumer_package_publication_event WHERE opportunity_id=$1",
    [published.keys.opportunityId])).rows[0]!.projection;
  async function replaceProjection(value: object) {
    const owner = await app.admin.connect();
    try {
      await owner.query("BEGIN");
      await owner.query("ALTER TABLE consumer_package_publication_event DISABLE TRIGGER retain_package_publication_event");
      await owner.query("UPDATE consumer_package_publication_event SET projection=$2 WHERE opportunity_id=$1",[published.keys.opportunityId,value]);
      await owner.query("ALTER TABLE consumer_package_publication_event ENABLE TRIGGER retain_package_publication_event");
      await owner.query("COMMIT");
    } finally {
      await owner.query("ROLLBACK");
      owner.release();
    }
  }
  await replaceProjection({ ...projection,privateValue:"Synthetic projection failure" });
  expect((await compare(issued))?.offers).toEqual([]);
  await expect(requestResponse(published)).rejects.toMatchObject({ code:"missing" });
  await replaceProjection(projection);
  const supplierPhone = (await app.admin.query("SELECT phone_verified_at FROM user_contact WHERE user_id=$1",
    [app.other.id])).rows[0]!.phone_verified_at;
  await app.admin.query("UPDATE user_contact SET phone_verified_at=NULL,phone_verification_generation=phone_verification_generation+1 WHERE user_id=$1",
    [app.other.id]);
  try {
    expect((await compare(issued))?.offers).toEqual([]);
    await expect(requestResponse(published)).rejects.toMatchObject({ code:"missing" });
    await expect(handle(published,"declined")).rejects.toMatchObject({ code:"missing" });
  } finally {
    await app.admin.query("UPDATE user_contact SET phone_verified_at=$2,phone_verification_generation=phone_verification_generation+1 WHERE user_id=$1",
      [app.other.id,supplierPhone]);
  }
  for (const table of ["hosted_tours_package_response_request","hosted_tours_package_response_outcome"]) {
    await expect(app.runtime.query(`SELECT * FROM ${table}`)).rejects.toMatchObject({ code:"42501" });
    await expect(app.runtime.query(`INSERT INTO ${table} DEFAULT VALUES`)).rejects.toMatchObject({ code:"42501" });
  }
  await expect(app.runtime.query("SELECT public.hosted_tours_package_response_state($1,1)",[published.keys.opportunityId]))
    .rejects.toMatchObject({ code:"42501" });
  const wrong = await app.runtime.query("SELECT * FROM public.discover_hosted_tours_package_offers($1,$2,$3,$4,$5,$6)",
    [issued.requestId,issued.revision,app.outsider.sessionId,app.pilot.id,app.pilot.generation,app.pilot.fingerprint]);
  expect(wrong.rows).toEqual([]);
  await changeOpportunityConsent(app.traveller.headers,{ id:issued.requestId,revision:issued.revision,policy:packageOpportunityPolicy,decision:"withdraw" });
  expect(await compare(issued)).toBeNull();
  await expect(requestResponse(published)).rejects.toMatchObject({ code:"missing" });
  expect(await counts(published)).toEqual({ requests:0,outcomes:0,audits:0 });
});

async function blockedBy(client: PoolClient) {
  const { rows:[backend] } = await client.query<{ pid:number }>("SELECT pg_backend_pid() AS pid");
  await expect.poll(async () => (await app.admin.query(
    "SELECT pid FROM pg_stat_activity WHERE datname=current_database() AND $1=ANY(pg_blocking_pids(pid))",[backend!.pid],
  )).rowCount,{ timeout:2500 }).toBeGreaterThan(0);
}

test("overlapping restricted SQL retries commit one response and one audit", async () => {
  const quote = await author(await app.prepare());
  const barrier = await app.admin.connect();
  const first = await app.runtime.connect();
  const second = await app.runtime.connect();
  const { requestId,revision,reference,version,kind } = quote.request;
  const run = (client: PoolClient) => client.query(
    "SELECT response FROM public.traveller_hosted_tours_package_response($1,$2,$3,$4,$5,$6,$7,$8,$9)",
    [requestId,revision,reference,version,app.traveller.sessionId,app.pilot.id,app.pilot.generation,app.pilot.fingerprint,kind],
  );
  let original: ReturnType<typeof run> | undefined;
  let retry: ReturnType<typeof run> | undefined;
  try {
    const { rows:[backend] } = await first.query<{ pid:number }>("SELECT pg_backend_pid() AS pid");
    await barrier.query("BEGIN; LOCK TABLE audit_event IN SHARE MODE");
    original = run(first);
    await blockedBy(barrier);
    retry = run(second);
    await expect.poll(async () => (await app.admin.query(
      "SELECT pid FROM pg_stat_activity WHERE datname=current_database() AND $1=ANY(pg_blocking_pids(pid))",[backend!.pid],
    )).rowCount,{ timeout:2500 }).toBeGreaterThan(0);
    await barrier.query("COMMIT");
    const outcomes = await Promise.all([original,retry]);
    expect(outcomes[0].rows).toMatchObject([{ response:{ status:"pending" } }]);
    expect(outcomes[0].rows).toEqual(outcomes[1].rows);
    expect(await counts(quote)).toEqual({ requests:1,outcomes:0,audits:1 });
  } finally {
    await barrier.query("ROLLBACK");
    await Promise.allSettled([original,retry]);
    barrier.release();
    first.release();
    second.release();
  }
});

test.each(["request","handle"] as const)("actual expiry while %s is waiting rolls back and leaves no new response", async operation => {
  const quote = await author(await app.prepare(),{ short:true });
  if (operation === "handle") await requestResponse(quote);
  const client = await app.admin.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT 1 FROM consumer_package_quotation WHERE opportunity_id=$1 FOR UPDATE",[quote.keys.opportunityId]);
    const pending = (operation === "request" ? requestResponse(quote) : handle(quote,"declined")).catch((error: unknown) => error);
    await blockedBy(client);
    await expect.poll(async () => (await client.query("SELECT clock_timestamp()>=$1 AS expired",[quote.deadline])).rows[0]!.expired,
      { timeout:3700 }).toBe(true);
    await client.query("COMMIT");
    expect(await pending).toMatchObject({ code:"missing" });
    expect((await compare(quote.request))?.offers).toEqual([]);
    const prior = operation === "handle" ? 1 : 0;
    expect(await counts(quote)).toEqual({ requests:prior,outcomes:0,audits:prior });
  } finally { await client.query("ROLLBACK"); client.release(); }
});

test("audit persistence failure rolls back the request and a clean retry saves once", async () => {
  const quote = await author(await app.prepare());
  await app.admin.query(`CREATE FUNCTION public.test_deny_package_response_audit() RETURNS trigger LANGUAGE plpgsql AS
    $$ BEGIN IF NEW.action='hosted_tours_package_quotation.response_requested' THEN RAISE EXCEPTION 'Synthetic audit failure'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER test_deny_package_response_audit BEFORE INSERT ON public.audit_event
      FOR EACH ROW EXECUTE FUNCTION public.test_deny_package_response_audit()`);
  try {
    await expect(requestResponse(quote)).rejects.toMatchObject({ code:"P0001" });
    expect(await counts(quote)).toEqual({ requests:0,outcomes:0,audits:0 });
  } finally {
    await app.admin.query("DROP TRIGGER test_deny_package_response_audit ON public.audit_event; DROP FUNCTION public.test_deny_package_response_audit()");
  }
  expect(await requestResponse(quote)).toMatchObject({ status:"pending" });
  expect(await counts(quote)).toEqual({ requests:1,outcomes:0,audits:1 });
});

test("revocation and response transactions serialize in both commit orders", async () => {
  const first = await author(await app.prepare());
  const second = await author(await app.prepare());
  const blocker = await app.admin.connect();
  const runtime = await app.runtime.connect();
  try {
    await blocker.query("BEGIN");
    await blocker.query("UPDATE supplier_opportunity SET revoked_at=clock_timestamp(),revoked_by=$2 WHERE id=$1",
      [first.keys.opportunityId,app.operator.id]);
    const denied = requestResponse(first).catch((error: unknown) => error);
    await blockedBy(blocker);
    await blocker.query("COMMIT");
    expect(await denied).toMatchObject({ code:"missing" });
    expect(await counts(first)).toEqual({ requests:0,outcomes:0,audits:0 });

    await runtime.query("BEGIN");
    const { requestId,revision,reference,version,kind } = second.request;
    const recorded = await runtime.query(`SELECT response FROM public.traveller_hosted_tours_package_response($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [requestId,revision,reference,version,app.traveller.sessionId,app.pilot.id,app.pilot.generation,app.pilot.fingerprint,kind]);
    expect(recorded.rows).toMatchObject([{ response:{ status:"pending" } }]);
    const revoked = blocker.query("SELECT public.revoke_hosted_tours_pilot_authority($1,$2)",[app.pilot.id,app.pilot.generation]);
    await blockedBy(runtime);
    await runtime.query("COMMIT");
    await revoked;
    expect(await compare(second.request)).toBeNull();
    await expect(requestResponse(second)).rejects.toMatchObject({ code:"missing" });
    await expect(handle(second,"declined")).rejects.toMatchObject({ code:"missing" });
    expect(await counts(second)).toEqual({ requests:1,outcomes:0,audits:1 });
    expect(await compare({ requestId:randomUUID(),revision:1 })).toBeNull();
  } finally {
    await Promise.all([blocker.query("ROLLBACK"),runtime.query("ROLLBACK")]);
    blocker.release();
    runtime.release();
  }
});
