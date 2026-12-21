import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { packageOpportunityPolicy } from "@/features/opportunities/contract";
import { database, UnknownCommitOutcomeError } from "@/server/database/connection";
import { runGeographicMatch } from "@/server/geographic-matching/matcher";
import { changeOpportunityConsent } from "@/server/opportunities/consent";
import { respondToPackageAvailability, writeCustomerPackageDecision } from "@/server/quotations/package-acceptance";
import { readPackageComparison, readPackageQuotation, readPackageQuotationOversight, writePackageQuotation } from "@/server/quotations/package-quotations";
import { changeReplacementDraft, transitionTravelRequest } from "@/server/travel-requests/requests";
import { startFoundation } from "../support/foundation";
import { fixtureUserId } from "../support/opportunities";
import { packageAgency, packageFixtureFlags, packageGrants, packageRequest, preparePackageReviewer, retirePackageFixtureBranches } from "../support/package-quotations";
import { postgresInterruption } from "../support/postgres-interruption";

vi.mock(import("@/server/opportunities/policy"),async original => ({
  ...await original(),customerQuotationComparisonEnabled:vi.fn(() => true),
}));

const categories = ["tours-experiences","hotels-stays","bus-rentals"] as const;
const schedules = { "tours-experiences":{ start:"2099-08-10",end:"2099-08-11" } };
let app: Awaited<ReturnType<typeof startFoundation>>;
let proxy: Awaited<ReturnType<typeof postgresInterruption>>;
let runtimePool: ReturnType<typeof database>;
let traveller: Identity, operator: Identity, first: Identity, second: Identity, unrelated: Identity;
let orgA: string, orgB: string;
const organizations: string[] = [];
type Identity = Awaited<ReturnType<typeof identity>>;
type Grant = Awaited<ReturnType<typeof packageGrants>>[number];

async function identity(name: string) {
  const user = await app.provision(undefined,name);
  return { ...user,id:await fixtureUserId(app.admin,user.email) };
}
function origin(user: Identity) {
  const headers = new Headers(user.session);
  headers.set("origin",app.baseURL);
  return headers;
}

beforeAll(async () => {
  app = await startFoundation(3214,true,true,false,true,true);
  proxy = await postgresInterruption(app.env.DATABASE_URL);
  for (const [key,value] of Object.entries({ ...app.env,...packageFixtureFlags,DATABASE_URL:proxy.url })) if (value) vi.stubEnv(key,value);
  runtimePool = database();
  [traveller,operator,first,second,unrelated] = await Promise.all([
    identity("Award traveller"),identity("Award reviewer"),identity("Award vendor A"),identity("Award vendor B"),identity("Unrelated award account"),
  ]);
  await preparePackageReviewer(app.admin,operator.id);
  orgA = await packageAgency(app.admin,first.id,operator.id,"Award supplier A",[...categories]);
  orgB = await packageAgency(app.admin,second.id,operator.id,"Award supplier B",[...categories]);
  organizations.push(orgA,orgB);
});
beforeEach(async () => {
  await app.admin.query("DELETE FROM account_operation_limit WHERE user_id=ANY($1::text[])",[[traveller.id,first.id,second.id]]);
});
afterAll(async () => {
  try {
    if (app) await retirePackageFixtureBranches(app.admin,organizations);
  } finally {
    await Promise.all([runtimePool?.end(), app?.close()]);
    await proxy?.close();
    vi.unstubAllEnvs();
  }
});

function consent(requestId: string, decision: "agree" | "withdraw" = "agree") {
  return changeOpportunityConsent(origin(traveller),{ id:requestId,revision:1,decision,policy:packageOpportunityPolicy });
}
function quote(grant: Grant, command: object, user: Identity) {
  return writePackageQuotation(origin(user),{ organizationId:grant.organization,opportunityId:grant.id,...command });
}
async function reviewQuote(grant: Grant, user: Identity, total: string, flexible: boolean) {
  const state = (await readPackageQuotation(user.session,grant.organization,grant.id))!;
  await quote(grant,{ intent:"review",editVersion:state.editVersion,draft:{ ...state.draft,total,priceMode:"itemized",
    services:state.draft!.services.map((line,i) => ({ ...line,availability:flexible && i === 0 ? "conditional" : "confirmed",allocation:i === 0 ? total : "0" })),
  } },user);
  return (await readPackageQuotation(user.session,grant.organization,grant.id))!.editVersion!;
}
async function fixture(flexible = false, competing = false) {
  const requestId = await packageRequest(app.admin,traveller.id,[...categories],flexible);
  await consent(requestId);
  for (let count=0; count<18; count++) {
    if ((await packageGrants(app.admin,requestId)).length === 2) break;
    await runGeographicMatch();
  }
  const grants = await packageGrants(app.admin,requestId);
  expect(grants).toHaveLength(2);
  const grant = grants.find(g => g.organization === orgA)!;
  const rivalGrant = grants.find(g => g.organization === orgB)!;
  await quote(grant,{ intent:"start" },first);
  await quote(grant,{ intent:"submit",editVersion:await reviewQuote(grant,first,"65000.01",flexible),complete:true },first);
  if (competing) {
    await quote(rivalGrant,{ intent:"start" },second);
    await quote(rivalGrant,{ intent:"submit",editVersion:await reviewQuote(rivalGrant,second,"70000",flexible),complete:true },second);
  }
  const comparison = await readPackageComparison(traveller.session,requestId);
  const [a,b] = comparison.current;
  return { requestId, grant, rivalGrant, a:{ requestId,revision:1,reference:a!.reference,version:1 },
    b:b && { requestId,revision:1,reference:b.reference,version:1 } };
}
const command = (keys: object,intent: "select" | "request_availability" | "accept", user = traveller) =>
  writeCustomerPackageDecision(origin(user),{ ...keys,intent,...(intent === "accept" ? {complete:true} : {}) });
const respond = (grant: Grant, outcome: "confirmed" | "declined", dates: object, user = first, version = 1) =>
  respondToPackageAvailability(origin(user),{ organizationId:grant.organization,opportunityId:grant.id,version,outcome,schedules:dates });

async function state(requestId: string) {
  return (await app.admin.query(`
    SELECT (SELECT count(*)::int FROM consumer_package_acceptance WHERE request_id=$1) AS awards,
      (SELECT count(*)::int FROM consumer_offer_choice WHERE request_id=$1) AS lines,
      (SELECT count(*)::int FROM package_decision_audit d JOIN consumer_package_quotation h ON h.opportunity_id::text=d.resource_id
        WHERE h.request_id=$1 AND d.action='package_decision.accepted') AS audits,
      (SELECT v.total_minor::text FROM consumer_package_acceptance a JOIN consumer_package_quotation_version v USING(opportunity_id,version)
        WHERE a.request_id=$1) AS amount
  `,[requestId])).rows[0];
}

test("recovers the exact award after PostgreSQL commits and its acknowledgement is lost", async () => {
  const { requestId, a, b, grant } = await fixture(false, true);
  await command(a, "select");
  const before = await app.admin.query("SELECT * FROM consumer_package_quotation_version WHERE opportunity_id=$1", [grant.id]);
  const interruptions = proxy.interruptions;
  proxy.arm("COMMIT", "query");
  await expect(command(a, "accept")).rejects.toBeInstanceOf(UnknownCommitOutcomeError);
  expect(proxy.interruptions).toBe(interruptions + 1);
  expect(await state(requestId)).toEqual({ awards: 0, lines: 0, audits: 0, amount: null });
  proxy.arm("INSERT INTO consumer_package_acceptance", "commit");
  await expect(command(a, "accept")).rejects.toBeInstanceOf(UnknownCommitOutcomeError);
  expect(proxy.interruptions).toBe(interruptions + 2);
  const { rows: [saved] } = await app.admin.query("SELECT accepted_at FROM consumer_package_acceptance WHERE request_id=$1", [requestId]);
  expect(saved?.accepted_at).toBeInstanceOf(Date);
  expect(await command(a, "accept")).toEqual({ acceptedAt: saved?.accepted_at });
  await expect(command(b!, "accept")).rejects.toThrow(/already been accepted/);
  expect(await state(requestId)).toEqual({ awards: 1, lines: 0, audits: 1, amount: "6500001" });
  expect((await app.admin.query("SELECT * FROM consumer_package_quotation_version WHERE opportunity_id=$1", [grant.id])).rows).toEqual(before.rows);
  expect((await app.admin.query("SELECT 1 FROM consumer_checkout_order WHERE request_id=$1", [requestId])).rowCount).toBe(0);
  expect((await readPackageComparison(traveller.session, requestId)).accepted).toMatchObject({ version: 1, totalMinor: 6500001 });
});

test("matching resumes an unacknowledged claim and preserves a committed candidate", async () => {
  const requestId = await packageRequest(app.admin, traveller.id, [...categories], false);
  await Promise.all([consent(requestId), consent(requestId)]);
  const jobs = await app.admin.query("SELECT id FROM geographic_match_job WHERE request_id=$1", [requestId]);
  expect(jobs.rowCount).toBe(1);
  const job = jobs.rows[0]!.id;
  const jobState = async () => (await app.admin.query("SELECT status, attempts, lease_token FROM geographic_match_job WHERE id=$1", [job])).rows[0]!;
  const expire = () => app.admin.query("UPDATE geographic_match_job SET lease_until=clock_timestamp() WHERE id=$1", [job]);
  await app.admin.query("UPDATE geographic_match_job SET deadline=clock_timestamp()+interval '1 hour' WHERE id=$1", [job]);

  const count = proxy.interruptions;
  proxy.arm("UPDATE geographic_match_job j SET status = 'matching'", "commit");
  await expect(runGeographicMatch()).rejects.toBeInstanceOf(UnknownCommitOutcomeError);
  expect(proxy.interruptions).toBe(count + 1);
  const claimed = await jobState();
  expect(claimed).toMatchObject({ status: "matching", attempts: 0, lease_token: expect.any(String) });
  expect(await packageGrants(app.admin, requestId)).toHaveLength(0);
  await expire();
  proxy.arm("INSERT INTO supplier_opportunity", "commit");
  expect(await runGeographicMatch()).toBe(true);
  expect(proxy.interruptions).toBe(count + 2);
  const interrupted = await jobState();
  expect(interrupted).toMatchObject({ status: "matching", attempts: 0, lease_token: expect.any(String) });
  expect(interrupted.lease_token).not.toBe(claimed.lease_token);
  const issued = await packageGrants(app.admin, requestId);
  expect(issued).toHaveLength(1);
  expect((await app.admin.query("SELECT 1 FROM geographic_match_candidate WHERE job_id=$1 AND status='issued'", [job])).rowCount).toBe(1);
  await expire();
  for (let pass = 0; pass < 3 && (await jobState()).status !== "matched"; pass++) await runGeographicMatch();
  expect(await jobState()).toMatchObject({ status: "matched", attempts: 0, lease_token: null });
  const grants = await packageGrants(app.admin, requestId);
  expect(grants).toHaveLength(2);
  expect(grants).toContainEqual(issued[0]);
  expect((await app.admin.query("SELECT 1 FROM geographic_match_candidate WHERE job_id=$1 AND status='issued'", [job])).rowCount).toBe(2);
});

test("selection, current review, complete confirmation and immutable accepted history",async () => {
  const { a,b,grant,rivalGrant,requestId } = await fixture(true,true);
  await expect(command({...a,reference:randomUUID()},"select")).rejects.toMatchObject({ code:"conflict" });
  await expect(command({...a,requestId:randomUUID()},"select")).rejects.toMatchObject({ code:"conflict" });
  await expect(command({...a,version:2},"select")).rejects.toMatchObject({ code:"conflict" });
  await expect(command(a,"select",unrelated)).rejects.toMatchObject({ code:"conflict" });
  await expect(command({...a,amount:1},"select")).rejects.toMatchObject({ code:"invalid" });
  await expect(command(a,"accept")).rejects.toThrow(/Select this exact package/);
  await command(b!,"select");
  await command(a,"select");
  await expect(command(a,"accept")).rejects.toThrow(/availability/);
  await command(a,"request_availability");
  await expect(respond(grant,"confirmed",schedules,second)).rejects.toMatchObject({ code:"missing" });
  await expect(respond(grant,"confirmed",{ "tours-experiences":{ start:"2099-08-10",end:"2099-08-10" } })).rejects.toMatchObject({ code:"invalid" });
  await expect(respond(grant,"confirmed",{ ...schedules,"hotels-stays":schedules["tours-experiences"] })).rejects.toMatchObject({ code:"invalid" });
  await expect(respond(grant,"confirmed",{ "tours-experiences":{ start:"2099-08-12",end:"2099-08-13" } })).rejects.toMatchObject({ code:"invalid" });
  await respond(grant,"confirmed",schedules);
  expect((await readPackageComparison(traveller.session,requestId)).selected).toMatchObject({ availability:"ready",schedules });
  await expect(writeCustomerPackageDecision(origin(traveller),{ ...a,intent:"accept",complete:false })).rejects.toMatchObject({ code:"invalid" });
  const firstResult = await command(a,"accept");
  expect(firstResult?.acceptedAt).toBeInstanceOf(Date);
  expect(await command(a,"accept")).toEqual(firstResult);
  await expect(command(b!,"accept")).rejects.toThrow(/already been accepted/);
  await expect(transitionTravelRequest(origin(traveller),requestId,"cancel",1)).rejects.toThrow(/accepted package/);
  await expect(changeReplacementDraft(origin(traveller),requestId,{ intent:"start",base:1 })).rejects.toThrow(/accepted package/);
  const winner = await readPackageQuotation(first.session,orgA,grant.id);
  const loser = await readPackageQuotation(second.session,orgB,rivalGrant.id);
  expect(winner?.accepted).toMatchObject({ version:1,schedules });
  expect(loser).toMatchObject({ closed:true,accepted:null });
  expect(JSON.stringify(loser)).not.toContain(orgA);
  expect(JSON.stringify(winner)).not.toContain(traveller.email);
  const saved = await readPackageComparison(traveller.session,requestId);
  expect(saved.accepted).toMatchObject({ totalMinor:6500001,schedules,services:[
    {category:categories[0],allocation:6500001},{category:categories[1],allocation:0},{category:categories[2],allocation:0},
  ] });
  expect(JSON.stringify(saved)).not.toContain(orgA);
  expect(JSON.stringify(saved)).not.toContain(grant.id);
  const oversight = await readPackageQuotationOversight(operator.session);
  expect(oversight.rows.find(row => row.reference === a.reference)).toMatchObject({
    status:"Accepted package",response:"confirmed",totalMinor:6500001,
  });
  await consent(requestId,"withdraw");
  expect(await command(a,"accept")).toEqual(firstResult);
  expect((await readPackageComparison(traveller.session,requestId)).accepted).toEqual(saved.accepted);
  await expect(readPackageQuotation(first.session,orgA,grant.id)).rejects.toMatchObject({ code:"missing" });
  expect(await state(requestId)).toEqual({ awards:1,lines:0,audits:1,amount:"6500001" });
  expect((await app.admin.query(`SELECT count(*)::int AS count FROM consumer_checkout_order WHERE request_id=$1`,[requestId])).rows[0]?.count).toBe(0);
});

async function blocked(locker: PoolClient) {
  const { rows: [backend] } = await locker.query<{pid:number}>("SELECT pg_backend_pid() AS pid");
  await expect.poll(async () => (await app.admin.query(
    "SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND $1=ANY(pg_blocking_pids(pid))",[backend!.pid],
  )).rowCount,{ timeout:5000 }).toBeGreaterThan(0);
}

async function contended<T>(lock: string, params: unknown[], actions: () => Promise<T>, release?: (locker: PoolClient) => Promise<unknown>) {
  const locker = await app.admin.connect();
  try {
    await locker.query("BEGIN");
    await locker.query(lock,params);
    const settled = actions().then(value => ({ value }),error => ({ error }));
    await blocked(locker);
    await release?.(locker);
    await locker.query("COMMIT");
    const result = await settled;
    if ("error" in result) throw result.error;
    return result.value;
  } finally {
    await locker.query("ROLLBACK");
    locker.release();
  }
}
const requestLock = "SELECT 1 FROM travel_request WHERE id=$1 FOR UPDATE";
const headerLock = "SELECT 1 FROM consumer_package_quotation WHERE opportunity_id=$1 FOR UPDATE";

test("overlapping same-offer and competing accepts serialize to one award",async () => {
  const { a,b,requestId } = await fixture(false,true);
  await command(b!,"select");
  await command(a,"select");
  await expect(command(a,"request_availability")).rejects.toThrow(/already has confirmed/);
  const [one,retry,competing] = await contended(requestLock,[requestId],() => Promise.allSettled([
    command(a,"accept"),command(a,"accept"),command(b!,"accept"),
  ]));
  expect(one?.status).toBe("fulfilled");
  expect(retry).toEqual(one);
  expect(competing?.status).toBe("rejected");
  expect(await state(requestId)).toEqual({ awards:1,lines:0,audits:1,amount:"6500001" });
});

test("duplicate reconfirmation requests and opposing responses serialize; a newer offer needs new confirmation",async () => {
  const { a,grant,requestId } = await fixture(true);
  await command(a,"select");
  await contended(requestLock,[requestId],() => Promise.all([command(a,"request_availability"),command(a,"request_availability")]));
  const [one,two] = await contended(requestLock,[requestId],() => Promise.allSettled([
    respond(grant,"confirmed",schedules),respond(grant,"declined",{}),
  ]));
  expect([one?.status,two?.status].sort()).toEqual(["fulfilled","rejected"]);
  const outcomes = await app.admin.query("SELECT action FROM package_decision_audit WHERE resource_id=$1 ORDER BY occurred_at",[grant.id]);
  expect(outcomes.rows.map(row => row.action)).toEqual(["package_decision.selected","package_decision.availability_requested",
    expect.stringMatching(/^package_decision\.(?:confirmed|declined)$/)]);
  const prior = (await readPackageQuotation(first.session,orgA,grant.id))!;
  await quote(grant,{ intent:"revise",version:1,editVersion:prior.editVersion },first);
  const editVersion = await reviewQuote(grant,first,"66000",true);
  const results = await contended(headerLock,[grant.id],() => Promise.allSettled([respond(grant,"confirmed",schedules)]),
    locker => publishNewVersion(locker,grant.id,editVersion));
  expect(results[0]?.status).toBe("rejected");
  await expect(command(a,"accept")).rejects.toMatchObject({ code:"conflict" });
  await command({ ...a,version:2 },"select");
  await expect(command({ ...a,version:2 },"accept")).rejects.toThrow(/availability/);
  await command({ ...a,version:2 },"request_availability");
  await respond(grant,"declined",{},first,2);
  expect((await readPackageComparison(traveller.session,requestId)).selected?.availability).toBe("declined");
  await expect(command({ ...a,version:2 },"accept")).rejects.toThrow(/availability/);
});

function publishNewVersion(locker: PoolClient, grant: string, editVersion: number) {
  return locker.query(`INSERT INTO consumer_package_quotation_version(opportunity_id,version,source_edit_version,currency,total_minor,
    availability,allocations,valid_until,submitted_by,submission_auth_generation,submission_membership_generation)
    SELECT h.opportunity_id,2,h.edit_version,v.currency,(h.review->>'totalMinor')::bigint,h.review->'availability',
      h.review->'allocations',h.review_expires_at,v.submitted_by,v.submission_auth_generation,v.submission_membership_generation
    FROM consumer_package_quotation h JOIN consumer_package_quotation_version v USING(opportunity_id)
    WHERE h.opportunity_id=$1 AND h.edit_version=$2 AND v.version=1`,[grant,editVersion]);
}

test.each(["revision","withdrawal","consent","replacement","cancellation","suspension","qualification","branch","expiry"] as const)(
  "acceptance waiting on %s rechecks authority and leaves no award",async kind => {
    const { a,grant,requestId } = await fixture();
    await command(a,"select");
    let editVersion = 0;
    if (kind === "revision") {
      const current = (await readPackageQuotation(first.session,orgA,grant.id))!;
      await quote(grant,{ intent:"revise",version:1,editVersion:current.editVersion },first);
      editVersion = await reviewQuote(grant,first,"65500",false);
    }
    let successor: number | undefined;
    if (kind === "replacement") {
      await changeReplacementDraft(origin(traveller),requestId,{ intent:"start",base:1 });
      successor = (await app.admin.query("SELECT draft_revision FROM travel_request_replacement WHERE request_id=$1",[requestId])).rows[0]!.draft_revision;
    }
    const cutoff = kind === "expiry" ? (await app.admin.query(
      "UPDATE supplier_opportunity SET expires_at=clock_timestamp()+interval '2 seconds' WHERE id=$1 RETURNING expires_at",[grant.id],
    )).rows[0]!.expires_at : null;
    const location = (await app.admin.query("SELECT operating_location_id FROM supplier_opportunity WHERE id=$1",[grant.id])).rows[0]!.operating_location_id;
    const [lock,param] = kind === "suspension" || kind === "qualification"
      ? ["SELECT 1 FROM organization WHERE id=$1 FOR UPDATE",orgA]
      : kind === "branch" ? ["SELECT 1 FROM supplier_operating_location WHERE id=$1 FOR UPDATE",location]
      : ["revision","withdrawal","expiry"].includes(kind) ? [headerLock,grant.id] : [requestLock,requestId];
    try {
      const [result] = await contended(lock,[param],() => Promise.allSettled([command(a,"accept")]), async locker => {
        switch (kind) {
          case "revision": await publishNewVersion(locker,grant.id,editVersion); break;
          case "withdrawal": await locker.query("INSERT INTO consumer_package_quotation_withdrawal(opportunity_id,version,withdrawn_by) VALUES ($1,1,$2)",[grant.id,first.id]); break;
          case "consent": await locker.query("UPDATE travel_opportunity_consent SET withdrawn_at=clock_timestamp() WHERE request_id=$1",[requestId]); break;
          case "replacement": await locker.query("UPDATE travel_request SET revision=$2 WHERE id=$1",[requestId,successor]); break;
          case "cancellation": await locker.query("UPDATE travel_request SET status='cancelled' WHERE id=$1",[requestId]); break;
          case "suspension": await locker.query("UPDATE organization SET status='suspended' WHERE id=$1",[orgA]); break;
          case "qualification": await locker.query("UPDATE consumer_package_provider SET revoked_at=clock_timestamp() WHERE organization_id=$1",[orgA]); break;
          case "branch": await locker.query("UPDATE supplier_operating_location SET revoked_at=clock_timestamp() WHERE id=$1",[location]); break;
          case "expiry":
            await expect.poll(async () => (await locker.query("SELECT clock_timestamp()>=$1::timestamptz AS expired",[cutoff])).rows[0]?.expired,
              { timeout:5000 }).toBe(true);
            break;
        }
      });
      expect(result?.status).toBe("rejected");
      expect(await state(requestId)).toEqual({ awards:0,lines:0,audits:0,amount:null });
    } finally {
      if (kind === "suspension") await app.admin.query("UPDATE organization SET status='active' WHERE id=$1",[orgA]);
      // The qualification and branch revocation triggers retain history. Replace the testing organization.
      if (kind === "branch" || kind === "qualification") {
        await retirePackageFixtureBranches(app.admin,[orgA]);
        orgA = await packageAgency(app.admin,first.id,operator.id,"Award supplier A replacement",[...categories]);
        organizations.push(orgA);
      }
    }
  },
);

test("runtime rejects invalid direct writes; audit failure rolls back and retry recovers the award",async () => {
  const { a,grant,requestId } = await fixture();
  await command(a,"select");
  await expect(app.app.query("INSERT INTO consumer_package_acceptance(request_id,request_revision,opportunity_id,version,customer_id) VALUES ($1,1,$2,1,$3)",
    [requestId,grant.id,unrelated.id])).rejects.toMatchObject({ code:"23514" });
  await expect(app.app.query("INSERT INTO consumer_package_reconfirmation_response(opportunity_id,version,outcome,schedules,actor_id) VALUES ($1,1,'confirmed','{}',$2)",
    [grant.id,unrelated.id])).rejects.toMatchObject({ code:"23514" });
  await expect(app.app.query("UPDATE consumer_package_quotation_version SET total_minor=1 WHERE opportunity_id=$1",[grant.id])).rejects.toMatchObject({ code:"42501" });
  await expect(app.app.query("UPDATE consumer_package_acceptance SET accepted_at=clock_timestamp() WHERE request_id=$1",[requestId])).rejects.toMatchObject({ code:"42501" });
  await expect(app.app.query("SELECT guard_package_decision()")).rejects.toMatchObject({ code:"42501" });
  await app.admin.query(`CREATE FUNCTION fail_fixture_award_audit() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.action='package_decision.accepted' THEN RAISE EXCEPTION 'Injected audit failure'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER fail_fixture_award_audit BEFORE INSERT ON audit_event FOR EACH ROW EXECUTE FUNCTION fail_fixture_award_audit()`);
  try {
    await expect(command(a,"accept")).rejects.toThrow(/Injected audit failure/);
    expect(await state(requestId)).toEqual({ awards:0,lines:0,audits:0,amount:null });
  } finally {
    await app.admin.query("DROP TRIGGER fail_fixture_award_audit ON audit_event; DROP FUNCTION fail_fixture_award_audit()");
  }
  await command(a,"accept"); // Discard the response and recover via the same business identity.
  expect((await command(a,"accept"))?.acceptedAt).toBeInstanceOf(Date);
  await expect(app.app.query("UPDATE travel_request SET status='cancelled' WHERE id=$1",[requestId])).rejects.toMatchObject({ code:"23514" });
  expect(await state(requestId)).toEqual({ awards:1,lines:0,audits:1,amount:"6500001" });
});

test("revoked responder membership cannot authorize an award and owner history survives supplier suspension",async () => {
  const { a,grant,requestId } = await fixture(true);
  const responder = await identity("Additional package responder");
  await app.admin.query("INSERT INTO organization_membership(organization_id,user_id,role) VALUES ($1,$2,'admin')",[orgA,responder.id]);
  await command(a,"select");
  await command(a,"request_availability");
  await respond(grant,"confirmed",schedules,responder);
  await app.admin.query("UPDATE organization_membership SET status='revoked' WHERE (organization_id,user_id)=($1,$2)",[orgA,responder.id]);
  expect((await readPackageComparison(traveller.session,requestId)).selected?.availability).toBe("unavailable");
  await expect(command(a,"accept")).rejects.toThrow(/availability/);
  expect(await state(requestId)).toEqual({ awards:0,lines:0,audits:0,amount:null });

  const exact = await fixture();
  await command(exact.a,"select");
  const result = await command(exact.a,"accept");
  await app.admin.query("UPDATE organization SET status='suspended' WHERE id=$1",[orgA]);
  try {
    expect(await command(exact.a,"accept")).toEqual(result);
    expect((await readPackageComparison(traveller.session,exact.requestId)).accepted?.totalMinor).toBe(6500001);
    await expect(readPackageQuotation(first.session,orgA,exact.grant.id)).rejects.toMatchObject({ code:"missing" });
  } finally {
    await app.admin.query("UPDATE organization SET status='active' WHERE id=$1",[orgA]);
  }
});

async function writeBeforeWithdrawal(
  requestId: string,
  hold: (client: PoolClient) => Promise<unknown>,
  write: () => Promise<unknown>,
) {
  const barrier = await app.admin.connect();
  try {
    await barrier.query("BEGIN");
    await hold(barrier);
    const { rows: [backend] } = await barrier.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");
    const writer = write().then(value => ({ value }), error => ({ error }));
    let writerPid: number | undefined;
    await expect.poll(async () => {
      const { rows: [blocked] } = await app.admin.query<{ pid: number }>(
        "SELECT pid FROM pg_stat_activity WHERE datname=current_database() AND $1=ANY(pg_blocking_pids(pid))", [backend!.pid],
      );
      writerPid = blocked?.pid;
      return writerPid;
    }, { timeout: 3_000 }).toBeTypeOf("number");

    const withdrawal = consent(requestId, "withdraw").then(() => "committed", error => error);
    await expect.poll(async () => (await app.admin.query(
      "SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND $1=ANY(pg_blocking_pids(pid))", [writerPid],
    )).rowCount, { timeout: 3_000 }).toBeGreaterThan(0);
    await barrier.query("COMMIT");
    expect(await writer).not.toHaveProperty("error");
    expect(await withdrawal).toBe("committed");
  } finally {
    await barrier.query("ROLLBACK");
    barrier.release();
  }
}

test("L5.4 withdrawal prevents queued matching and closes a grant issued while withdrawal waits", async () => {
  const queued = await packageRequest(app.admin, traveller.id, [...categories]);
  await consent(queued);
  await consent(queued, "withdraw");
  expect(await runGeographicMatch()).toBe(true);
  expect(await packageGrants(app.admin, queued)).toHaveLength(0);
  expect((await app.admin.query("SELECT status FROM geographic_match_job WHERE request_id=$1", [queued])).rows)
    .toEqual([{ status: "suppressed" }]);

  const racing = await packageRequest(app.admin, traveller.id, [...categories]);
  await consent(racing);
  await writeBeforeWithdrawal(racing, client => client.query("LOCK TABLE supplier_opportunity IN SHARE MODE"), runGeographicMatch);
  const issued = await packageGrants(app.admin, racing);
  expect(issued.length).toBeGreaterThan(0);
  for (const grant of issued) {
    const supplier = grant.organization === orgA ? first : second;
    await expect(readPackageQuotation(supplier.session, grant.organization, grant.id)).rejects.toMatchObject({ code: "missing" });
  }
  expect((await readPackageComparison(traveller.session, racing)).current).toEqual([]);
  expect(await packageGrants(app.admin, racing)).toEqual(issued);
});

test("L5.4 an overlapping publication is preserved as history and withdrawal closes every actionable quotation", async () => {
  const { requestId, grant, rivalGrant, a } = await fixture();
  await command(a, "select");
  await quote(rivalGrant, { intent: "start" }, second);
  const editVersion = await reviewQuote(rivalGrant, second, "70000", false);
  const submitted = { intent: "submit", editVersion, complete: true };
  await writeBeforeWithdrawal(requestId, client => client.query(headerLock, [rivalGrant.id]),
    () => quote(rivalGrant, submitted, second));

  const comparison = await readPackageComparison(traveller.session, requestId);
  expect(comparison.current).toEqual([]);
  expect(comparison.history).toEqual([
    expect.objectContaining({ status: "Unavailable", version: 1 }),
    expect.objectContaining({ status: "Unavailable", version: 1 }),
  ]);
  expect(JSON.stringify(comparison)).not.toContain(orgB);
  await expect(readPackageComparison(unrelated.session, requestId)).rejects.toMatchObject({ code: "missing" });
  await expect(readPackageQuotation(first.session, orgA, grant.id)).rejects.toMatchObject({ code: "missing" });
  await expect(readPackageQuotation(second.session, orgA, grant.id)).rejects.toMatchObject({ code: "missing" });
  await expect(quote(rivalGrant, submitted, second)).rejects.toMatchObject({ code: "missing" });
  await expect(quote(grant, { intent: "revise", version: 1, editVersion: 3 }, first)).rejects.toMatchObject({ code: "missing" });
  await expect(command(a, "select")).rejects.toMatchObject({ code: "conflict" });
  await expect(command(a, "accept")).rejects.toMatchObject({ code: "conflict" });
  expect(await state(requestId)).toEqual({ awards: 0, lines: 0, audits: 0, amount: null });
});
