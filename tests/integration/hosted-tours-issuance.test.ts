import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { hostedToursSharingConsent, packageOpportunityPolicy } from "@/features/opportunities/contract";
import { admitHostedToursMatch } from "@/server/geographic-matching/hosted-tours-matching";
import { runGeographicMatch } from "@/server/geographic-matching/matcher";
import { SimulatedResendEmailAdapter } from "@/server/notifications/adapters/simulated-resend";
import { SimulatedSparrowSmsAdapter } from "@/server/notifications/adapters/simulated-sparrow-sms";
import { runNotificationWorkerPass } from "@/server/notifications/worker";
import { changeOpportunityConsent } from "@/server/opportunities/consent";
import { issueHostedToursOpportunity, readHostedToursSupplierOpportunity } from "@/server/opportunities/hosted-tours-issuance";
import { readSupplierActivity } from "@/server/opportunities/supplier";
import { readPackageComparison, readPackageQuotation, writePackageQuotation } from "@/server/quotations/package-quotations";
import { changeReplacementDraft, readReplacementDraft, saveTravelRequest } from "@/server/travel-requests/requests";
import { draft, prepareHostedToursIssuance, privateNote, privatePickup } from "../support/hosted-tours-issuance";

let app: Awaited<ReturnType<typeof prepareHostedToursIssuance>>;
type Target = Awaited<ReturnType<typeof app.prepare>>;
let admitted: Target;
let firstId: string;

const deny = (operation: Promise<unknown>) => expect(operation).rejects.toMatchObject({ code: "missing" });
const issue = (target: Target, supplier = app.first, actor = app.operator) =>
  issueHostedToursOpportunity(actor.headers, { ...target, ...supplier });
const read = (id: string, supplier = app.first, actor = app.recipient) =>
  readHostedToursSupplierOpportunity(actor.headers, supplier.organizationId, id);
const list = (supplier = app.first, actor = app.recipient) => readSupplierActivity(actor.headers, supplier.organizationId, "opportunities");
const withdraw = ({ requestId, revision }: Target) => changeOpportunityConsent(app.traveller.headers,
  { id: requestId, revision, policy: packageOpportunityPolicy, decision: "withdraw" });

async function blocking(pid: number) {
  return (await app.admin.query<{ pid: number }>(
    "SELECT pid FROM pg_stat_activity WHERE datname=current_database() AND $1=ANY(pg_blocking_pids(pid))", [pid],
  )).rows[0]?.pid;
}

async function overlap<A, B>(first: () => Promise<A>, second: () => Promise<B>) {
  const barrier = await app.admin.connect();
  let firstWork: Promise<PromiseSettledResult<A>> | undefined;
  let secondWork: Promise<PromiseSettledResult<B>> | undefined;
  const outcome = <T>(promise: Promise<T>) => promise.then(value => ({ status: "fulfilled" as const, value }),
    reason => ({ status: "rejected" as const, reason }));
  try {
    await barrier.query("BEGIN; LOCK TABLE audit_event IN SHARE MODE");
    const {rows:[{pid}]} = await barrier.query("SELECT pg_backend_pid() AS pid");
    firstWork = outcome(first());
    let firstPid: number | undefined;
    await expect.poll(async () => { firstPid = await blocking(pid); return firstPid; }, { timeout: 3000 }).toBeTypeOf("number");
    secondWork = outcome(second());
    await expect.poll(() => blocking(firstPid!), { timeout: 3000 }).toBeTypeOf("number");
    await barrier.query("COMMIT");
    return [await firstWork, await secondWork] as const;
  } finally {
    await barrier.query("ROLLBACK");
    barrier.release();
    await Promise.allSettled([firstWork, secondWork]);
  }
}

const forbiddenTables = [
  "supplier_quotation", "consumer_package_quotation", "anonymous_offer", "marketplace_notice", "marketplace_notice_delivery",
  "supplier_notification_intent", "supplier_notification_job", "supplier_opportunity_sms_reservation", "supplier_notification_attempt",
  "supplier_notification_sim_ledger",
];
async function counts() {
  return Promise.all(forbiddenTables.map(async table =>
    (await app.admin.query<{ count: number }>(`SELECT count(*)::int AS count FROM ${table}`)).rows[0]!.count));
}
let startingCounts: number[];
beforeAll(async () => {
  app = await prepareHostedToursIssuance();
  startingCounts = await counts();
  admitted = await app.prepare();
});
afterAll(async () => {
  if (!app) return;
  try {
    expect(await counts()).toEqual(startingCounts);
  } finally {
    await app.admin.query("SELECT public.revoke_hosted_tours_pilot_authority($1,$2)", [app.pilot.id,app.pilot.generation]);
    await app.close();
  }
});

test("matching and scope grants alone confer neither issuance nor supplier access", async () => {
  expect((await app.admin.query("SELECT id FROM supplier_opportunity WHERE request_id=$1", [admitted.requestId])).rows).toEqual([]);
  expect((await list()).rows).toEqual([]);
  await deny(read(admitted.jobId));
  await deny(issue(admitted));
  await deny(issue(admitted, app.first, app.recipient));
  await expect(app.runtime.query("SELECT * FROM hosted_tours_issuance_grant")).rejects.toMatchObject({ code: "42501" });
  await expect(app.runtime.query("SELECT public.provision_hosted_tours_issuance_grant($1,$2)", [app.pilot.generation,app.operator.id]))
    .rejects.toMatchObject({ code: "42501" });
  await app.grant();
  await app.assurance(360);
  try { await expect(issue(admitted)).rejects.toMatchObject({ code: "operator_mfa" }); }
  finally { await app.assurance(); }
});

test("disabled capability, wrong binding, and an incomplete job deny before a grant exists", async () => {
  app.env.GHUMIOO_HOSTED_TOURS_OPPORTUNITY_ISSUANCE_ENABLED = "false";
  try { await deny(issue(admitted)); expect(await read(admitted.jobId)).toBeUndefined(); }
  finally { app.env.GHUMIOO_HOSTED_TOURS_OPPORTUNITY_ISSUANCE_ENABLED = "true"; }
  await deny(issue({ ...admitted, requestId: randomUUID() }));
  await deny(issue({ ...admitted, revision: admitted.revision - 1 }));
  await deny(issue({ ...admitted, jobId: randomUUID() }));
  await deny(issue(admitted, { ...app.first, locationId: app.second.locationId }));
  const unscheduled = await app.submitted();
  await deny(issue({ ...unscheduled, jobId: admitted.jobId }));
  const {jobId} = await admitHostedToursMatch(app.operator.headers,unscheduled);
  await deny(issue({ ...unscheduled, jobId }));
  expect(await runGeographicMatch("hosted-tours-candidates")).toBe(true);
  const profile = app.env.GHUMIOO_HOSTED_TOURS_PILOT_PROFILE!;
  app.env.GHUMIOO_HOSTED_TOURS_PILOT_PROFILE = JSON.stringify({...JSON.parse(profile),generation:app.pilot.generation+1});
  try { await deny(issue(admitted)); }
  finally { app.env.GHUMIOO_HOSTED_TOURS_PILOT_PROFILE = profile; }
  expect((await app.admin.query("SELECT id FROM supplier_opportunity WHERE request_id=$1", [admitted.requestId])).rows).toEqual([]);
});

test("overlapping exact retries create one audited grant, and properly scoped recipients see safe package requirements", async () => {
  const matchingCounts = () => app.admin.query(`SELECT count(DISTINCT j.id)::int AS jobs,count(c.job_id)::int AS candidates
    FROM geographic_match_job j LEFT JOIN geographic_match_candidate c ON c.job_id=j.id WHERE j.request_id=$1`,
  [admitted.requestId]).then(result => result.rows);
  const beforeIssuance = await matchingCounts();
  const [one, two] = await overlap(() => issue(admitted), () => issue(admitted));
  expect(one).toEqual(two);
  if (one.status !== "fulfilled") throw one.reason;
  firstId = one.value.opportunityId;
  const { opportunityId: secondId } = await issue(admitted,app.second);
  expect(await matchingCounts()).toEqual(beforeIssuance);
  expect(secondId).not.toBe(firstId);
  expect(await issue(admitted)).toEqual({ opportunityId: firstId });
  const audits = await app.admin.query(`SELECT resource_id FROM audit_event WHERE action='supplier_opportunity.hosted_tours_issued'
    AND resource_id=ANY($1::text[])`, [[firstId,secondId]]);
  expect(audits.rows).toHaveLength(2);
  expect((await app.runtime.query("SELECT id FROM supplier_opportunity WHERE id=$1",[firstId])).rows).toEqual([]);
  expect((await app.runtime.query("UPDATE supplier_opportunity SET revoked_at=clock_timestamp() WHERE id=$1",[firstId])).rowCount).toBe(0);
  const {rows:[grant]} = await app.admin.query("SELECT application_id,application_revision FROM supplier_opportunity WHERE id=$1",[firstId]);
  await expect(app.runtime.query(`INSERT INTO supplier_opportunity(organization_id,request_id,revision,category_id,
    application_id,application_revision,policy_version,projection,created_by,issuer,match_job_id,operating_location_id,match_anchor,
    hosted_issuance_generation,expires_at) VALUES ($1,$2,$3,'tours-experiences',$4,$5,'travel-opportunity-package-v1',
    '{"kind":"package"}',$6,'hosted_tours_operator',$7,$8,'service',$9,clock_timestamp()+interval '5 minutes')`,
  [app.first.organizationId,admitted.requestId,admitted.revision,grant.application_id,grant.application_revision,
    app.operator.id,admitted.jobId,app.first.locationId,app.pilot.generation])).rejects.toMatchObject({ code: "42501" });
  await expect(app.runtime.query(`INSERT INTO audit_event(actor_id,action,resource_type,resource_id)
    VALUES($1,'supplier_opportunity.hosted_tours_issued','supplier_opportunity',$2)`, [app.operator.id,firstId]))
    .rejects.toMatchObject({ code: "42501" });
  expect((await list()).rows.map(row => row.id)).toEqual([firstId]);
  expect((await list(app.second,app.other)).rows.map(row => row.id)).toEqual([secondId]);
  await deny(read(secondId));
  await deny(read(firstId,app.second,app.other));
  await deny(read(firstId,app.first,app.other));
  await deny(read(randomUUID()));
  await deny(list(app.first,app.outsider));
  const result = await read(firstId);
  expect(result).toMatchObject({ id: firstId, package: { start: "kathmandu", destinations: ["pokhara","kathmandu"],
    services: [{ category: "tours-experiences",travellers: 2 }, { category: "transport" }] } });
  const rendered = JSON.stringify(result);
  for (const secret of [app.traveller.name,app.traveller.email,app.traveller.phone,app.traveller.id,admitted.requestId,admitted.jobId,
    app.first.locationId, app.second.organizationId, privateNote, privatePickup, "689531", secondId]) expect(rendered).not.toContain(secret);

  await app.admin.query("UPDATE organization_membership SET role='member' WHERE (organization_id,user_id)=($1,$2)", [app.first.organizationId,app.recipient.id]);
  await deny(read(firstId));
  await deny(list());
  await app.admin.query("UPDATE organization_membership SET role='owner' WHERE (organization_id,user_id)=($1,$2)", [app.first.organizationId,app.recipient.id]);
  await app.admin.query(`UPDATE user_contact SET phone_verified_at=NULL,phone_verification_generation=phone_verification_generation+1
    WHERE user_id=$1`, [app.recipient.id]);
  try { await deny(read(firstId)); await deny(list()); }
  finally {
    await app.admin.query(`UPDATE user_contact SET phone_verified_at=clock_timestamp(),phone_verification_generation=phone_verification_generation+1
      WHERE user_id=$1`, [app.recipient.id]);
  }
});

test("quotes, comparison, notifications and automatic matching stay independently closed", async () => {
  expect(await readPackageQuotation(app.recipient.headers,app.first.organizationId,firstId)).toBeNull();
  await deny(writePackageQuotation(app.recipient.headers,{organizationId:app.first.organizationId,opportunityId:firstId,intent:"start"}));
  await deny(readPackageComparison(app.traveller.headers,admitted.requestId));
  await expect(app.runtime.query(`INSERT INTO consumer_package_quotation(opportunity_id,organization_id,request_id,request_revision,created_by)
    VALUES($1,$2,$3,$4,$5)`, [firstId,app.first.organizationId,admitted.requestId,admitted.revision,app.recipient.id]))
    .rejects.toMatchObject({ code: "42501" });
  const adapters = { email: new SimulatedResendEmailAdapter(), sms: new SimulatedSparrowSmsAdapter() };
  const dispatch = [vi.spyOn(adapters.email,"dispatch"),vi.spyOn(adapters.sms,"dispatch")];
  await expect(runNotificationWorkerPass({ adapters, env: {
    ...process.env, GHUMIOO_NOTIFICATION_WORKER_LOCAL_SIMULATION:"true", GHUMIOO_NOTIFICATION_PROVIDER:"simulated",
  } })).rejects.toThrow("tours_pilot_in_app_only");
  for (const call of dispatch) expect(call).not.toHaveBeenCalled();
  expect(await runGeographicMatch()).toBe(false);
  expect(await counts()).toEqual(startingCounts);
});

test("a rejected issuance audit rolls back the opportunity and a clean retry can succeed", async () => {
  const target = await app.prepare();
  await app.admin.query(`ALTER TABLE audit_event ADD CONSTRAINT l511_reject_issuance
    CHECK (action<>'supplier_opportunity.hosted_tours_issued') NOT VALID`);
  try {
    await expect(issue(target)).rejects.toMatchObject({ code: "23514" });
    expect((await app.admin.query("SELECT id FROM supplier_opportunity WHERE request_id=$1",[target.requestId])).rows).toEqual([]);
  } finally { await app.admin.query("ALTER TABLE audit_event DROP CONSTRAINT l511_reject_issuance"); }
  expect(await issue(target)).toMatchObject({ opportunityId: expect.any(String) });
});

test("withdrawal and issuance serialize in both orders and old grants remain closed", async () => {
  const withdrawalFirst = await app.prepare();
  const [withdrawn, denied] = await overlap(() => withdraw(withdrawalFirst), () => issue(withdrawalFirst));
  expect(withdrawn.status).toBe("fulfilled");
  expect(denied).toMatchObject({ status: "rejected", reason: { code: "missing" } });
  expect((await app.admin.query("SELECT id FROM supplier_opportunity WHERE request_id=$1",[withdrawalFirst.requestId])).rows).toEqual([]);

  const issuanceFirst = await app.prepare();
  const [issued, later] = await overlap(() => issue(issuanceFirst), () => withdraw(issuanceFirst));
  expect(later.status).toBe("fulfilled");
  if (issued.status !== "fulfilled") throw issued.reason;
  await deny(read(issued.value.opportunityId));
  await deny(issue(issuanceFirst));
  expect((await app.admin.query("SELECT id FROM supplier_opportunity WHERE request_id=$1",[issuanceFirst.requestId])).rowCount).toBe(1);
});

test("replacement winning an overlapping retry closes the old opportunity and leaves the new revision unissued", async () => {
  const target = await app.prepare();
  const { opportunityId } = await issue(target);
  await changeReplacementDraft(app.traveller.headers,target.requestId,{intent:"start",base:target.revision});
  const replacement = await readReplacementDraft(app.traveller.headers,target.requestId);
  const updated = await saveTravelRequest(app.traveller.headers,target.requestId,draft,replacement.revision,target.revision);
  const [replaced, stale] = await overlap(() => changeReplacementDraft(app.traveller.headers,target.requestId,
    {intent:"submit",base:target.revision,draft:updated.revision},hostedToursSharingConsent), () => issue(target));
  expect(replaced.status).toBe("fulfilled");
  expect(stale).toMatchObject({status:"rejected",reason:{code:"missing"}});
  await deny(issue(target));
  await deny(read(opportunityId));
  expect((await app.admin.query("SELECT revision FROM supplier_opportunity WHERE request_id=$1",[target.requestId])).rows).toEqual([{revision:target.revision}]);
});

test("a supplier suspended after matching is ineligible for issuance", async () => {
  const target = await app.prepare();
  await app.admin.query("UPDATE organization SET status='suspended' WHERE id=$1", [app.first.organizationId]);
  try {
    await deny(issue(target));
    await deny(read(firstId));
    expect((await app.admin.query("SELECT id FROM supplier_opportunity WHERE request_id=$1",[target.requestId])).rows).toEqual([]);
  } finally {
    await app.admin.query("UPDATE organization SET status='active' WHERE id=$1", [app.first.organizationId]);
  }
});

test("withdrawn geographic admission evidence denies issuance even for a stored candidate", async () => {
  const target = await app.prepare();
  await app.admin.query(`INSERT INTO audit_event(actor_id,action,resource_type,resource_id,metadata)
    SELECT actor_id,action,resource_type,resource_id,metadata || jsonb_build_object('anchorKey','unapproved-synthetic-start')
    FROM audit_event WHERE resource_id=$1 AND action='opportunity_consent.granted'`, [target.requestId]);
  await deny(issue(target));
  expect((await app.admin.query("SELECT id FROM supplier_opportunity WHERE request_id=$1",[target.requestId])).rows).toEqual([]);
});

test("a branch invalidation that commits before issuance prevents reuse of the stored candidate", async () => {
  const target = await app.prepare();
  const barrier = await app.admin.connect();
  let pending: Promise<unknown> | undefined;
  try {
    await barrier.query("BEGIN");
    await barrier.query("UPDATE supplier_operating_location SET status='revoked',revoked_at=clock_timestamp() WHERE id=$1",[app.first.locationId]);
    const {rows:[{pid}]} = await barrier.query("SELECT pg_backend_pid() AS pid");
    pending = deny(issue(target));
    await expect.poll(() => blocking(pid),{timeout:3000}).toBeTypeOf("number");
    await barrier.query("COMMIT");
    await pending;
  } finally {
    await barrier.query("ROLLBACK"); barrier.release();
    await Promise.allSettled([pending]);
  }
  await deny(read(firstId));
  expect((await app.admin.query("SELECT id FROM supplier_opportunity WHERE request_id=$1",[target.requestId])).rows).toEqual([]);
  expect(await issue(target,app.second)).toMatchObject({ opportunityId: expect.any(String) });
});

test("revoking upstream matching authority closes a grant even while issuance authority stays active", async () => {
  const target = await app.prepare();
  const { opportunityId } = await issue(target,app.second);
  expect(await read(opportunityId,app.second,app.other)).toMatchObject({ id: opportunityId });
  await app.admin.query("SELECT public.revoke_hosted_tours_matching_grant($1,$2)",[app.pilot.generation,app.operator.id]);
  await deny(issue(target,app.second));
  await deny(read(opportunityId,app.second,app.other));
  expect((await list(app.second,app.other)).rows).toEqual([]);
});

test("an overlapping issuance-grant revocation wins, closes existing access and cannot be replayed", async () => {
  const earlier = await app.prepare(app.secondOperator);
  const { opportunityId } = await issue(earlier,app.second);
  const target = await app.prepare(app.secondOperator);
  const barrier = await app.admin.connect();
  let pending: Promise<unknown> | undefined;
  try {
    await barrier.query("BEGIN");
    await barrier.query("SELECT public.revoke_hosted_tours_issuance_grant($1,$2)",[app.pilot.generation,app.operator.id]);
    const {rows:[{pid}]} = await barrier.query("SELECT pg_backend_pid() AS pid");
    pending = deny(issue(target,app.second));
    await expect.poll(() => blocking(pid),{timeout:3000}).toBeTypeOf("number");
    await barrier.query("COMMIT");
    await pending;
  } finally {
    await barrier.query("ROLLBACK"); barrier.release();
    await Promise.allSettled([pending]);
  }
  await deny(issue(earlier,app.second));
  await deny(read(opportunityId,app.second,app.other));
  expect((await app.admin.query("SELECT id FROM supplier_opportunity WHERE request_id=$1",[target.requestId])).rows).toEqual([]);
});

test("pilot revocation wins an overlapping issuance and closes an earlier opportunity", async () => {
  await app.grant(app.secondOperator);
  const target = await app.prepare(app.secondOperator);
  const { opportunityId } = await issue(target,app.second,app.secondOperator);
  expect(await read(opportunityId,app.second,app.other)).toMatchObject({id:opportunityId});
  const pendingTarget = await app.prepare(app.secondOperator);
  const barrier = await app.admin.connect();
  let pending: Promise<unknown> | undefined;
  try {
    await barrier.query("BEGIN");
    await barrier.query("SELECT public.revoke_hosted_tours_pilot_authority($1,$2)",[app.pilot.id,app.pilot.generation]);
    const {rows:[{pid}]} = await barrier.query("SELECT pg_backend_pid() AS pid");
    pending = deny(issue(pendingTarget,app.second,app.secondOperator));
    await expect.poll(() => blocking(pid),{timeout:3000}).toBeTypeOf("number");
    await barrier.query("COMMIT");
    await pending;
  } finally {
    await barrier.query("ROLLBACK"); barrier.release();
    await Promise.allSettled([pending]);
  }
  await deny(issue(target,app.second,app.secondOperator));
  await deny(read(opportunityId,app.second,app.other));
});
