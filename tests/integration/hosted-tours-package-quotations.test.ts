import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { hostedToursSharingConsent, packageOpportunityPolicy } from "@/features/opportunities/contract";
import { SimulatedResendEmailAdapter } from "@/server/notifications/adapters/simulated-resend";
import { SimulatedSparrowSmsAdapter } from "@/server/notifications/adapters/simulated-sparrow-sms";
import { runNotificationWorkerPass } from "@/server/notifications/worker";
import { changeOpportunityConsent } from "@/server/opportunities/consent";
import { issueHostedToursOpportunity } from "@/server/opportunities/hosted-tours-issuance";
import { readSupplierActivity } from "@/server/opportunities/supplier";
import { hostedToursPackageExceptions, readHostedToursPackageOffer } from "@/server/quotations/hosted-tours-package";
import { writeCustomerPackageDecision, respondToPackageAvailability } from "@/server/quotations/package-acceptance";
import { readPackageComparison, readPackageQuotation, writePackageQuotation } from "@/server/quotations/package-quotations";
import { changeReplacementDraft, readReplacementDraft, saveTravelRequest } from "@/server/travel-requests/requests";
import { draft, prepareHostedToursIssuance, privateNote, privatePickup } from "../support/hosted-tours-issuance";

let app: Awaited<ReturnType<typeof prepareHostedToursIssuance>>;
let baseline: Record<string, number>;
const closed = [
  "supplier_quotation","anonymous_offer","marketplace_notice","marketplace_notice_delivery",
  "supplier_notification_intent","supplier_notification_job","supplier_opportunity_sms_reservation","supplier_notification_attempt",
  "supplier_notification_sim_ledger","consumer_package_selection","consumer_package_reconfirmation",
  "consumer_package_reconfirmation_response","consumer_package_acceptance",
] as const;

async function closedCounts() {
  return Object.fromEntries(await Promise.all(closed.map(async table =>
    [table,Number((await app.admin.query(`SELECT count(*) FROM ${table}`)).rows[0]?.count)] as const)));
}

beforeAll(async () => {
  app = await prepareHostedToursIssuance({ quotation:true });
  baseline = await closedCounts();
  expect(Object.values(baseline)).toEqual(closed.map(() => 0));
  await app.grant();
  await app.admin.query(`INSERT INTO hosted_tours_quotation_capability(generation,capability)
    VALUES($1,'authoring'),($1,'publication')`,[app.pilot.generation]);
  await app.admin.query(`INSERT INTO hosted_tours_quote_exception_grant(generation,operator_id,grant_id,auth_generation)
    SELECT $1,u.id,p.grant_id,u.decision_auth_generation FROM "user" u JOIN platform_administrator p ON p.user_id=u.id
    WHERE u.id=$2`,[app.pilot.generation,app.operator.id]);
  app.env.GHUMIOO_HOSTED_TOURS_QUOTATION_ENABLED = "true";
  app.env.GHUMIOO_HOSTED_TOURS_QUOTATION_PUBLICATION_ENABLED = "true";
});
beforeEach(async () => {
  await app.admin.query("DELETE FROM account_operation_limit WHERE user_id=$1 AND operation='supplier_quotation_write'",[app.recipient.id]);
});
afterAll(async () => {
  if (!app) return;
  try {
    expect(await closedCounts()).toEqual(baseline);
    const adapters = { email:new SimulatedResendEmailAdapter(),sms:new SimulatedSparrowSmsAdapter() };
    const calls = [vi.spyOn(adapters.email,"dispatch"),vi.spyOn(adapters.sms,"dispatch")];
    await expect(runNotificationWorkerPass({ adapters,env:{
      ...app.env,GHUMIOO_NOTIFICATION_WORKER_LOCAL_SIMULATION:"true",GHUMIOO_NOTIFICATION_PROVIDER:"simulated",
    } })).rejects.toThrow("tours_pilot_in_app_only");
    for (const call of calls) expect(call).not.toHaveBeenCalled();
    console.log("Observed zero notification rows, adapter calls and downstream decision records.");
  } finally {
    await app.admin.query("SELECT public.revoke_hosted_tours_pilot_authority($1,$2)",[app.pilot.id,app.pilot.generation]);
    await app.close();
  }
});

const deny = (operation: Promise<unknown>) => expect(operation).rejects.toMatchObject({ code:"missing" });
async function issue(requestDraft = draft) {
  const request = await app.prepare(app.operator,requestDraft);
  const { opportunityId } = await issueHostedToursOpportunity(app.operator.headers,{ ...request,...app.first });
  return { ...request,opportunityId,organizationId:app.first.organizationId };
}
type Issued = Awaited<ReturnType<typeof issue>>;
const change = ({ organizationId,opportunityId }: Issued,command: object, actor = app.recipient) =>
  writePackageQuotation(actor.headers,{ organizationId,opportunityId,...command });
const read = ({ organizationId,opportunityId }: Issued,actor = app.recipient) =>
  Promise.resolve(readPackageQuotation(actor.headers,organizationId,opportunityId));
const reference = async ({ opportunityId }: Issued) =>
  (await app.admin.query<{ public_reference:string }>("SELECT public_reference FROM consumer_package_quotation WHERE opportunity_id=$1",[opportunityId])).rows[0]!.public_reference;
const offer = ({ requestId }: Issued,ref:string,version = 1,actor = app.traveller) =>
  Promise.resolve(readHostedToursPackageOffer(actor.headers,requestId,ref,String(version)));
const submit = (grant: Issued,editVersion:number) => change(grant,{ intent:"submit",editVersion,complete:true });
async function prepareDraft(grant: Issued,availability: "confirmed" | "conditional" = "conditional") {
  await change(grant,{ intent:"start" });
  const state = (await read(grant))!;
  const terms = { ...state.draft!,total:"1200.01",priceMode:"itemized" as const,
    services:state.draft!.services.map((line,index) => ({ ...line,availability,allocation:index === 0 ? "1200.01" : "0" })) };
  return { state,terms,ref:await reference(grant) };
}
async function review(grant: Issued,availability?: "confirmed" | "conditional") {
  const { state,terms,ref } = await prepareDraft(grant,availability);
  await change(grant,{ intent:"review",editVersion:state.editVersion,draft:terms });
  return { editVersion:(await read(grant))!.editVersion!,terms,ref };
}

const withdrawConsent = (grant: Issued) => changeOpportunityConsent(app.traveller.headers,
  { id:grant.requestId,revision:grant.revision,policy:packageOpportunityPolicy,decision:"withdraw" });

test("a private complete-package draft and one exact safe immutable publication are available only to their authorized actors", async () => {
  const grant = await issue();
  const { state,terms,ref } = await prepareDraft(grant);
  await deny(offer(grant,ref));
  await deny(read(grant,app.other));
  await deny(change(grant,{ intent:"start" },app.other));
  await deny(change({ ...grant,organizationId:app.second.organizationId },{ intent:"start" },app.other));
  await deny(change({ ...grant,opportunityId:grant.jobId },{ intent:"start" }));
  const ineligible = JSON.stringify(state);
  for (const privateField of [app.traveller.name,app.traveller.email,app.traveller.phone,privateNote,privatePickup,"689531"]) {
    expect(ineligible).not.toContain(privateField);
  }
  for (const invalid of [
    { ...terms,currency:"USD" },{ ...terms,total:"1.001" },{ ...terms,total:"1200.02" },
    { ...terms,validityHours:"99" },{ ...terms,services:terms.services.slice(1) },
    { ...terms,contact:"supplier@example.test" },
    { ...terms,services:terms.services.map(line => ({ ...line,availability:"confirmed" })) },
    { ...terms,services:terms.services.map(line => ({ ...line,availability:"supplier@example.test" })) },
  ]) await expect(change(grant,{ intent:"review",editVersion:state.editVersion,draft:invalid })).rejects.toMatchObject({ code:"invalid" });
  await change(grant,{ intent:"save",editVersion:state.editVersion,draft:terms });
  const saved = (await read(grant))!;
  await change(grant,{ intent:"review",editVersion:saved.editVersion,draft:terms });
  const reviewed = (await read(grant))!;
  await submit(grant,reviewed.editVersion!);
  await submit(grant,reviewed.editVersion!);
  const exact = await offer(grant,ref);
  expect(exact).toMatchObject({ reference:ref,version:1,currency:"NPR",totalMinor:120001,services:[
    { category:"tours-experiences",availability:"conditional",allocation:120001 },
    { category:"transport",availability:"conditional",allocation:0 },
  ] });
  expect(Object.keys(exact!).sort()).toEqual(["currency","reference","services","totalMinor","validUntil","version"]);
  for (const privateField of [app.recipient.name,app.recipient.email,app.recipient.phone,app.recipient.id,grant.organizationId,
    grant.opportunityId,"Synthetic qualified provider A"]) expect(JSON.stringify(exact)).not.toContain(privateField);
  await deny(offer(grant,ref,1,app.outsider));
  await deny(offer(grant,ref,1,app.recipient));
  await deny(offer(grant,randomUUID()));
  await deny(offer(grant,ref,2));
  await deny(readPackageComparison(app.traveller.headers,grant.requestId));
  await deny(writeCustomerPackageDecision(app.traveller.headers,{ requestId:grant.requestId,revision:grant.revision,reference:ref,version:1,intent:"select" }));
  await deny(respondToPackageAvailability(app.recipient.headers,{ ...grant,version:1,outcome:"confirmed",schedules:{} }));
  expect((await readSupplierActivity(app.recipient.headers,grant.organizationId)).rows[0]?.quotation?.latest?.version).toBe(1);
  expect((await app.admin.query("SELECT state FROM consumer_package_publication_event WHERE opportunity_id=$1",[grant.opportunityId])).rows)
    .toEqual([{ state:"published" }]);
  expect((await app.runtime.query("SELECT * FROM consumer_package_quotation WHERE opportunity_id=$1",[grant.opportunityId])).rows).toEqual([]);
  await expect(app.runtime.query("INSERT INTO consumer_package_publication_event DEFAULT VALUES")).rejects.toMatchObject({ code:"42501" });
  await expect(app.runtime.query("UPDATE hosted_tours_quotation_capability SET revoked_at=clock_timestamp()")).rejects.toMatchObject({ code:"42501" });
  await expect(app.runtime.query("SELECT public.write_hosted_tours_package_quotation($1,$2,$3,$4,$5,$6,'withdraw',3,1,NULL,true)",
    [grant.organizationId,grant.opportunityId,app.other.sessionId,app.pilot.id,app.pilot.generation,app.pilot.fingerprint]))
    .resolves.toMatchObject({ rows:[{ write_hosted_tours_package_quotation:"missing" }] });
});

test("known dates, revision, and withdrawal preserve the exact lineage and close stale offers", async () => {
  const departure = new Date(Date.now()+8*86_400_000).toISOString().slice(0,10);
  const grant = await issue({ ...draft,dateMode:"exact",departure });
  const { editVersion,ref,terms } = await review(grant,"confirmed");
  await submit(grant,editVersion);
  expect((await offer(grant,ref))?.services.every(service => service.availability==="confirmed")).toBe(true);
  const submitted = (await read(grant))!;
  await change(grant,{ intent:"revise",editVersion:submitted.editVersion,version:1 });
  expect((await offer(grant,ref))?.version).toBe(1);
  const revision = (await read(grant))!;
  await change(grant,{ intent:"review",editVersion:revision.editVersion,draft:{ ...terms,total:"1250.50",
    services:terms.services.map((line,index) => ({ ...line,allocation:index ? "0" : "1250.50" })) } });
  await submit(grant,(await read(grant))!.editVersion!);
  await deny(offer(grant,ref));
  expect((await offer(grant,ref,2))?.totalMinor).toBe(125050);
  const changed = (await read(grant))!;
  expect(changed.versions.map(({ status }) => status)).toEqual(["Submitted","Superseded"]);
  await change(grant,{ intent:"withdraw",editVersion:changed.editVersion,version:2 });
  await deny(offer(grant,ref,2));
  expect((await read(grant))!.versions[0]?.status).toBe("Withdrawn");
});

test("publication disabled leaves an exact held version; only the independent designated recent-TOTP operator can release it", async () => {
  const grant = await issue();
  const { editVersion,ref } = await review(grant);
  const release = { command:"release",reference:ref,version:1 };
  app.env.GHUMIOO_HOSTED_TOURS_QUOTATION_PUBLICATION_ENABLED = "false";
  try {
    await submit(grant,editVersion);
    expect(await offer(grant,ref)).toBeNull();
    await deny(hostedToursPackageExceptions(app.operator.headers,release));
  } finally { app.env.GHUMIOO_HOSTED_TOURS_QUOTATION_PUBLICATION_ENABLED = "true"; }
  await deny(offer(grant,ref));
  await deny(hostedToursPackageExceptions(app.secondOperator.headers,release));
  await expect(hostedToursPackageExceptions(app.recipient.headers,release)).rejects.toMatchObject({ code:"forbidden" });
  await app.assurance(360);
  try { await expect(hostedToursPackageExceptions(app.operator.headers,release)).rejects.toMatchObject({ code:"operator_mfa" }); }
  finally { await app.assurance(); }
  expect(await hostedToursPackageExceptions(app.operator.headers)).toContainEqual(expect.objectContaining({ reference:ref,state:"held" }));
  await hostedToursPackageExceptions(app.operator.headers,release);
  expect((await offer(grant,ref))?.version).toBe(1);
  await withdrawConsent(grant);
  await deny(offer(grant,ref));
  await deny(hostedToursPackageExceptions(app.operator.headers,release));
  await deny(submit(grant,editVersion));
});

test("account proof and independent runtime and authoring controls are checked before private draft writes", async () => {
  const grant = await issue();
  app.env.GHUMIOO_HOSTED_TOURS_QUOTATION_ENABLED = "false";
  try { await deny(change(grant,{ intent:"start" })); }
  finally { app.env.GHUMIOO_HOSTED_TOURS_QUOTATION_ENABLED = "true"; }
  app.env.VERCEL_TARGET_ENV = "preview";
  try { await deny(change(grant,{ intent:"start" })); }
  finally { app.env.VERCEL_TARGET_ENV = "production"; }
  const { rows:[contact] } = await app.admin.query("SELECT phone_verified_at FROM user_contact WHERE user_id=$1",[app.recipient.id]);
  await app.admin.query("UPDATE user_contact SET phone_verified_at=NULL,phone_verification_generation=phone_verification_generation+1 WHERE user_id=$1",[app.recipient.id]);
  try { await deny(change(grant,{ intent:"start" })); }
  finally { await app.admin.query("UPDATE user_contact SET phone_verified_at=$2,phone_verification_generation=phone_verification_generation+1 WHERE user_id=$1",[app.recipient.id,contact.phone_verified_at]); }
  await change(grant,{ intent:"start" });
});

test("audit failure rolls back source and publication together, preserving a reviewed draft for retry", async () => {
  const grant = await issue();
  const { editVersion,ref } = await review(grant);
  await app.admin.query(`CREATE FUNCTION l512_fail_audit() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.action='hosted_tours_package_quotation.submitted' THEN
      RAISE EXCEPTION 'synthetic audit failure' USING ERRCODE='23514'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER l512_fail_audit BEFORE INSERT ON audit_event FOR EACH ROW EXECUTE FUNCTION l512_fail_audit();`);
  try { await expect(submit(grant,editVersion)).rejects.toMatchObject({ code:"23514" }); }
  finally { await app.admin.query("DROP TRIGGER l512_fail_audit ON audit_event; DROP FUNCTION l512_fail_audit()"); }
  await deny(offer(grant,ref));
  expect((await read(grant))?.versions).toEqual([]);
  expect((await read(grant))?.editVersion).toBe(editVersion);
  await submit(grant,editVersion);
  expect((await offer(grant,ref))?.version).toBe(1);
});

async function blockedBy(pid: number) {
  return (await app.admin.query<{ pid:number }>(
    "SELECT pid FROM pg_stat_activity WHERE datname=current_database() AND $1=ANY(pg_blocking_pids(pid))",[pid],
  )).rows[0]?.pid;
}

async function overlap(first: () => Promise<unknown>,second: () => Promise<unknown>) {
  const barrier = await app.admin.connect();
  const outcome = (operation: Promise<unknown>) => operation.then(
    value => ({ status:"fulfilled" as const,value }),
    reason => ({ status:"rejected" as const,reason }),
  );
  let left: ReturnType<typeof outcome> | undefined;
  let right: ReturnType<typeof outcome> | undefined;
  try {
    await barrier.query("BEGIN; LOCK TABLE audit_event IN SHARE MODE");
    const pid = (await barrier.query<{ pid:number }>("SELECT pg_backend_pid() AS pid")).rows[0]!.pid;
    left = outcome(first());
    let primary: number | undefined;
    await expect.poll(async () => { primary = await blockedBy(pid); return primary; },{ timeout:2500 }).toBeTypeOf("number");
    right = outcome(second());
    await expect.poll(() => blockedBy(primary!),{ timeout:2500 }).toBeTypeOf("number");
    await barrier.query("COMMIT");
    return Promise.all([left,right]);
  } finally {
    await barrier.query("ROLLBACK");
    barrier.release();
    await Promise.allSettled([left,right]);
  }
}

test("overlapping identical submissions commit one source and one publication", async () => {
  const grant = await issue();
  const { editVersion,ref } = await review(grant);
  const results = await overlap(() => submit(grant,editVersion),() => submit(grant,editVersion));
  expect(results.map(result => result.status)).toEqual(["fulfilled","fulfilled"]);
  expect((await read(grant))?.versions).toHaveLength(1);
  expect((await offer(grant,ref))?.version).toBe(1);
  expect((await app.admin.query("SELECT version FROM consumer_package_publication_event WHERE opportunity_id=$1",[grant.opportunityId])).rows)
    .toEqual([{ version:1 }]);
});

test("publication and withdrawal order correctly in both PostgreSQL lock orders", async () => {
  const before = await issue();
  const one = await review(before);
  const withdrawalFirst = await overlap(() => withdrawConsent(before),() => submit(before,one.editVersion));
  expect(withdrawalFirst).toMatchObject([{ status:"fulfilled" },{ status:"rejected",reason:{ code:"missing" } }]);
  expect((await app.admin.query("SELECT version FROM consumer_package_publication_event WHERE opportunity_id=$1",[before.opportunityId])).rows)
    .toEqual([]);
  await deny(offer(before,one.ref));

  const after = await issue();
  const two = await review(after);
  const publicationFirst = await overlap(() => submit(after,two.editVersion),() => withdrawConsent(after));
  expect(publicationFirst.map(result => result.status)).toEqual(["fulfilled","fulfilled"]);
  expect((await app.admin.query("SELECT version FROM consumer_package_publication_event WHERE opportunity_id=$1",[after.opportunityId])).rows)
    .toEqual([{ version:1 }]);
  await deny(offer(after,two.ref));
});

test("a replacement winning the request lock prevents old-version publication", async () => {
  const grant = await issue();
  const { editVersion,ref } = await review(grant);
  await changeReplacementDraft(app.traveller.headers,grant.requestId,{ intent:"start",base:grant.revision });
  const replacement = await readReplacementDraft(app.traveller.headers,grant.requestId);
  const updated = await saveTravelRequest(app.traveller.headers,grant.requestId,draft,replacement.revision,grant.revision);
  const result = await overlap(() => changeReplacementDraft(app.traveller.headers,grant.requestId,
    { intent:"submit",base:grant.revision,draft:updated.revision },hostedToursSharingConsent),() => submit(grant,editVersion));
  expect(result).toMatchObject([{ status:"fulfilled" },{ status:"rejected",reason:{ code:"missing" } }]);
  await deny(offer(grant,ref));
  expect((await app.admin.query("SELECT version FROM consumer_package_publication_event WHERE opportunity_id=$1",[grant.opportunityId])).rows)
    .toEqual([]);
});

test("re-establishing a verified phone proof cannot revive an older submission", async () => {
  const grant = await issue();
  const { editVersion,ref } = await review(grant);
  await submit(grant,editVersion);
  expect((await offer(grant,ref))?.version).toBe(1);
  const { rows:[contact] } = await app.admin.query("SELECT phone_verified_at FROM user_contact WHERE user_id=$1",[app.recipient.id]);
  await app.admin.query("UPDATE user_contact SET phone_verified_at=NULL,phone_verification_generation=phone_verification_generation+1 WHERE user_id=$1",
    [app.recipient.id]);
  try { await deny(offer(grant,ref)); }
  finally {
    await app.admin.query("UPDATE user_contact SET phone_verified_at=$2,phone_verification_generation=phone_verification_generation+1 WHERE user_id=$1",
      [app.recipient.id,contact.phone_verified_at]);
  }
  await deny(offer(grant,ref));
  await submit(grant,editVersion);
  await deny(offer(grant,ref));
});

test("branch invalidation committed first denies pending publication and closes the current offer", async () => {
  const current = await issue();
  const old = await review(current);
  await submit(current,old.editVersion);
  const pending = await issue();
  const staged = await review(pending);
  const barrier = await app.admin.connect();
  let submitting: Promise<unknown> | undefined;
  try {
    await barrier.query("BEGIN");
    await barrier.query("UPDATE supplier_operating_location SET status='revoked',revoked_at=clock_timestamp() WHERE id=$1",[app.first.locationId]);
    const pid = (await barrier.query<{pid:number}>("SELECT pg_backend_pid() AS pid")).rows[0]!.pid;
    submitting = deny(submit(pending,staged.editVersion));
    await expect.poll(() => blockedBy(pid),{ timeout:2500 }).toBeTypeOf("number");
    await barrier.query("COMMIT");
    await submitting;
  } finally {
    await barrier.query("ROLLBACK");
    barrier.release();
    await Promise.allSettled([submitting]);
  }
  await deny(offer(current,old.ref));
  await deny(offer(pending,staged.ref));
});
