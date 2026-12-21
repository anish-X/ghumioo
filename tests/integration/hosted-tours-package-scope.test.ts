import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { hostedToursSharingConsent, packageOpportunityPolicy } from "@/features/opportunities/contract";
import { blankDraft, blankService, type RequestDraft } from "@/features/travel-requests/draft";
import { authentication } from "@/server/auth/provider";
import { database } from "@/server/database/connection";
import { readFoundationConfig } from "@/server/database/environment-config";
import { runGeographicMatch } from "@/server/geographic-matching/matcher";
import { leaseMarketplaceDelivery } from "@/server/geographic-matching/notices";
import { SimulatedResendEmailAdapter } from "@/server/notifications/adapters/simulated-resend";
import { SimulatedSparrowSmsAdapter } from "@/server/notifications/adapters/simulated-sparrow-sms";
import { runNotificationWorkerPass } from "@/server/notifications/worker";
import { changeOpportunityConsent } from "@/server/opportunities/consent";
import { materializeHostedToursPackageScope } from "@/server/opportunities/hosted-tours-package-scope";
import { readPackageComparison } from "@/server/quotations/package-quotations";
import { readHostedToursPilot } from "@/server/travel-requests/hosted-tours-pilot";
import { changeReplacementDraft, createTravelRequest, readReplacementDraft, readTravelRequest, saveTravelRequest, transitionTravelRequest } from "@/server/travel-requests/requests";
import { startFoundation } from "../support/foundation";
import { originPoint } from "../support/geographic-fixtures";
import { syntheticHostedToursEnv, syntheticPilotProfile } from "../support/hosted-tours-pilot";
import { seedOperatorTotpAssurance } from "../support/operator-totp-fixture";
import { fixtureUserId } from "../support/opportunities";

const hostedOrigin = "https://ghumioo.com";
const draft = {
  ...blankDraft(), destination: { known: "pokhara", custom: "" }, startingLocation: { known: "kathmandu", custom: "" },
  duration: 3, adults: 2, budgetMinor: 600_000, notes: "Synthetic itinerary only",
  services: [
    { ...blankService("tours-experiences"), quantity: 2, matchingLocation: { known: "pokhara", custom: "" } },
    { ...blankService("transport"), matchingLocation: { known: "kathmandu", custom: "" }, locations: [{ known: "pokhara", custom: "" }] },
  ], step: 3,
} satisfies RequestDraft;

let app: Awaited<ReturnType<typeof startFoundation>>;
let runtime: ReturnType<typeof database>;
let owner: Awaited<ReturnType<typeof identity>>;
let operator: typeof owner;
let geoOperator: typeof owner;
let profile: NonNullable<ReturnType<typeof readHostedToursPilot>>;
let env: NodeJS.ProcessEnv;
let anchorRevision: number;
let before: Record<string, number>;

const downstream = ["geographic_match_job", "geographic_match_candidate", "supplier_opportunity", "supplier_quotation",
  "consumer_package_quotation", "anonymous_offer", "marketplace_notice", "marketplace_notice_delivery",
  "supplier_notification_intent", "supplier_notification_job", "supplier_notification_attempt", "supplier_notification_sim_ledger"];

async function counts() {
  return Object.fromEntries(await Promise.all(downstream.map(async table => [
    table, (await app.admin.query<{ count: number }>(`SELECT count(*)::int AS count FROM ${table}`)).rows[0]!.count,
  ])));
}

async function identity(name: string) {
  const actor = await app.provision(undefined, `Synthetic L5.9 ${name}`);
  const id = await fixtureUserId(app.admin, actor.email);
  const headers = new Headers(actor.session);
  headers.set("Origin", hostedOrigin);
  headers.set("Host", new URL(hostedOrigin).host);
  const { rows: [session] } = await app.admin.query<{ id: string }>(`SELECT id FROM "session" WHERE "userId"=$1 ORDER BY "createdAt" DESC LIMIT 1`, [id]);
  return { id, headers, session: session!.id };
}

async function hosted<T>(work: () => Promise<T>, changes: Record<string, string> = {}) {
  const local = process.env;
  try {
    process.env = { ...env, ...changes };
    // Synthetic canonical configuration is evaluated over the real loopback pool.
    expect(database()).toBe(runtime);
    return await work();
  } finally { process.env = local; }
}

async function prepare(value: RequestDraft = draft) {
  const requestId = await createTravelRequest(owner.headers, randomUUID(), {});
  const { revision } = await saveTravelRequest(owner.headers, requestId, value, 1);
  return { requestId, revision };
}

async function admit() {
  // Cases run independently within one short fixture window.
  await app.admin.query(`UPDATE account_operation_limit SET window_start=clock_timestamp()-interval '1 minute'
    WHERE user_id=$1 AND operation IN ('travel_request_create','travel_request_save','travel_request_submit')`, [owner.id]);
  const target = await prepare();
  await transitionTravelRequest(owner.headers, target.requestId, "submit", target.revision, hostedToursSharingConsent);
  return target;
}

type Target = Awaited<ReturnType<typeof prepare>>;
const create = (target: Target, actor = operator) => materializeHostedToursPackageScope(actor.headers, target);
const withdraw = (target: Target) => changeOpportunityConsent(owner.headers, {
  id: target.requestId, revision: target.revision, policy: packageOpportunityPolicy, decision: "withdraw",
});

async function scopeRows(target: Target) {
  return (await app.admin.query(`SELECT revision,tour_line_id FROM consumer_package_scope WHERE request_id=$1 ORDER BY revision`, [target.requestId])).rows;
}

const direct = (target: Target, session = operator.session, generation = profile.generation, reference = anchorRevision) =>
  runtime.query<{ allowed: boolean }>(`SELECT public.materialize_hosted_tours_package_scope($1,$2,$3,$4,$5,$6,$7,$8) AS allowed`,
    [target.requestId, target.revision, session, profile.id, generation, profile.fingerprint, "kathmandu", reference])
    .then(result => result.rows[0]?.allowed);

const blockBy = async (pid: number) => (await app.admin.query<{ pid: number }>(
  "SELECT pid FROM pg_stat_activity WHERE datname=current_database() AND $1=ANY(pg_blocking_pids(pid))", [pid],
)).rows[0]?.pid;

const outcome = <T>(work: () => Promise<T>) => work().then(value => ({ value }), error => ({ error }));

async function overlap<A, B>(first: () => Promise<A>, second: () => Promise<B>) {
  const barrier = await app.admin.connect();
  let firstWork: ReturnType<typeof outcome<A>> | undefined;
  let secondWork: ReturnType<typeof outcome<B>> | undefined;
  try {
    await barrier.query("BEGIN; LOCK TABLE audit_event IN SHARE MODE");
    const { rows: [backend] } = await barrier.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");
    firstWork = outcome(first);
    let firstPid: number | undefined;
    await expect.poll(async () => { firstPid = await blockBy(backend!.pid); return firstPid; }, { timeout: 3000 }).toBeTypeOf("number");
    secondWork = outcome(second);
    await expect.poll(() => blockBy(firstPid!), { timeout: 3000 }).toBeTypeOf("number");
    await barrier.query("COMMIT");
    return [await firstWork, await secondWork] as const;
  } finally {
    await barrier.query("ROLLBACK"); barrier.release();
    await Promise.all([firstWork, secondWork]);
  }
}

beforeAll(async () => {
  app = await startFoundation(3296, true, false, false, false, false, { hostname: "localhost", platformFixtures: false, operatorTotp: true });
  for (const [key, value] of Object.entries(app.env)) if (value !== undefined) vi.stubEnv(key, value);
  runtime = database(); authentication();
  [owner, operator, geoOperator] = await Promise.all([identity("traveller"), identity("operator"), identity("geographic reviewer")]);
  for (const actor of [operator, geoOperator]) {
    await app.admin.query("INSERT INTO platform_administrator(user_id) VALUES ($1)", [actor.id]);
    await seedOperatorTotpAssurance(app, actor.id, 10, hostedOrigin);
  }
  await app.admin.query(`INSERT INTO geographic_location_operator(user_id,auth_generation)
    SELECT id,decision_auth_generation FROM "user" WHERE id=$1`, [geoOperator.id]);
  await app.admin.query(`UPDATE geographic_place SET retired_at=clock_timestamp(),verification_status='retired'
    WHERE place_key='kathmandu' AND verified_at IS NOT NULL AND retired_at IS NULL`);
  const { rows: [anchor] } = await app.admin.query<{ revision: number }>(
    `INSERT INTO geographic_place(place_key,revision,locality,latitude,longitude,precision_metres,provenance,verification_status,
      accuracy_basis,verified_at,reviewed_by)
     SELECT 'kathmandu',coalesce(max(revision),0)+1,'Synthetic L5.9 anchor',$1,$2,15,
      'operator-verified-nepal-reference','verified','operator_field_verification',clock_timestamp(),$3
     FROM geographic_place WHERE place_key='kathmandu' RETURNING revision`, [originPoint.latitude, originPoint.longitude, geoOperator.id],
  );
  anchorRevision = anchor!.revision;
  const { rows: [next] } = await app.admin.query<{ generation: number }>("SELECT COALESCE(max(generation),0)+1 AS generation FROM hosted_tours_pilot_authority");
  env = { ...syntheticHostedToursEnv, GHUMIOO_HOSTED_TOURS_PILOT_ENABLED: "true",
    GHUMIOO_HOSTED_TOURS_PILOT_PROFILE: JSON.stringify(syntheticPilotProfile([owner.id], Date.now(), anchorRevision, next!.generation)),
    GHUMIOO_HOSTED_TOURS_PACKAGE_SCOPE_ENABLED: "true", GHUMIOO_HOSTED_OPERATOR_TOTP: "true", OPERATOR_TOTP_KEYS: app.env.OPERATOR_TOTP_KEYS };
  profile = readHostedToursPilot(env, readFoundationConfig(env))!;
  await app.admin.query("SELECT public.provision_hosted_tours_pilot_authority($1,$2,$3)", [profile.id, profile.generation, profile.fingerprint]);
  await app.admin.query("SELECT public.provision_hosted_tours_package_scope_grant($1,$2)", [profile.generation, operator.id]);
  before = await counts();
}, 90_000);

afterAll(async () => {
  try {
    if (profile) {
      await app.admin.query("SELECT public.revoke_hosted_tours_package_scope_grant($1,$2)", [profile.generation, operator.id]);
      await app.admin.query("SELECT public.revoke_hosted_tours_pilot_authority($1,$2)", [profile.id, profile.generation]);
    }
  } finally { await runtime?.end(); await app?.close(); vi.unstubAllEnvs(); }
});

test("admission preserves a complete itinerary and explicit scope creation is atomic, idempotent and downstream closed", async () => {
  const adapters = { email: new SimulatedResendEmailAdapter(), sms: new SimulatedSparrowSmsAdapter() };
  const calls = [vi.spyOn(adapters.email, "dispatch"), vi.spyOn(adapters.sms, "dispatch")];
  const staleWorkerEnv = { ...process.env, GHUMIOO_NOTIFICATION_WORKER_LOCAL_SIMULATION: "true" };
  await hosted(async () => {
    const target = await admit();
    expect(await scopeRows(target)).toEqual([]);
    const { rows: [binding] } = await app.admin.query(
      "SELECT hosted_tours_generation,hosted_anchor_key,hosted_anchor_revision FROM travel_opportunity_consent WHERE request_id=$1",
      [target.requestId],
    );
    expect(binding).toEqual({ hosted_tours_generation: profile.generation, hosted_anchor_key: "kathmandu", hosted_anchor_revision: anchorRevision });
    await expect(runtime.query(`INSERT INTO travel_request_service(request_id,revision,category_id,position,quantity)
      VALUES ($1,$2,'hotels-stays',3,1)`, [target.requestId, target.revision])).rejects.toMatchObject({ code: "23514" });

    const [first, second] = await overlap(() => create(target), () => create(target));
    expect(first).toEqual({ value: target }); expect(second).toEqual({ value: target });
    expect(await create(target)).toEqual(target);
    const { rows: members } = await app.admin.query(`SELECT l.category_id, l.line_id=s.tour_line_id AS tour
      FROM consumer_package_scope s JOIN travel_request_service l USING(request_id,revision)
      WHERE s.request_id=$1 ORDER BY l.position`, [target.requestId]);
    expect(members).toEqual([{ category_id: "tours-experiences", tour: true }, { category_id: "transport", tour: false }]);
    const { rows: audit } = await app.admin.query(`SELECT actor_id,metadata FROM audit_event
      WHERE resource_id=$1 AND action='consumer_package_scope.materialized'`, [target.requestId]);
    expect(audit).toEqual([{ actor_id: operator.id, metadata: { revision: target.revision, pilotGeneration: profile.generation,
      anchorKey: "kathmandu", anchorRevision } }]);
    await expect(runtime.query(`INSERT INTO geographic_match_job(request_id,request_revision,category_id)
      VALUES($1,$2,'tours-experiences')`, [target.requestId,target.revision]))
      .rejects.toMatchObject({ code: "42501", message: "Hosted Tours downstream processing is closed" });
    await expect(runtime.query(`INSERT INTO supplier_opportunity(request_id,revision,category_id)
      VALUES($1,$2,'tours-experiences')`, [target.requestId,target.revision]))
      .rejects.toMatchObject({ code: "42501", message: "Hosted Tours downstream processing is closed" });
    expect(await runGeographicMatch()).toBe(false);
    expect(await leaseMarketplaceDelivery()).toBeUndefined();
    await expect(runNotificationWorkerPass({ env: staleWorkerEnv, adapters })).rejects.toThrow("tours_pilot_in_app_only");
    for (const call of calls) expect(call).not.toHaveBeenCalled();
    await expect(readPackageComparison(owner.headers, target.requestId)).rejects.toMatchObject({ code: "missing" });
    expect(await counts()).toEqual(before);
  });
  for (const call of calls) call.mockRestore();
});

test("the exact operator designation, active session, TOTP and independent switch are required", async () => {
  const target = await hosted(admit);
  await expect(create(target)).rejects.toMatchObject({ code: "missing" });
  await hosted(async () => { await expect(create(target)).rejects.toMatchObject({ code: "missing" }); }, {
    GHUMIOO_HOSTED_TOURS_PACKAGE_SCOPE_ENABLED: "false", GHUMIOO_HOSTED_TOURS_GEOGRAPHY_ENABLED: "true",
  });
  await hosted(async () => {
    await expect(create(target, owner)).rejects.toMatchObject({ code: "missing" });
    await expect(create(target, geoOperator)).rejects.toMatchObject({ code: "missing" });
    expect(await direct(target, geoOperator.session)).toBe(false);
    expect(await direct(target, "invalid-session")).toBe(false);
    try {
      await app.admin.query("DELETE FROM operator_assurance WHERE user_id=$1", [operator.id]);
      await expect(create(target)).rejects.toMatchObject({ code: "operator_mfa" });
      await seedOperatorTotpAssurance(app, operator.id, 360, hostedOrigin);
      await expect(create(target)).rejects.toMatchObject({ code: "operator_mfa", reason: "recent" });
      expect(await direct(target)).toBe(false);
      await seedOperatorTotpAssurance(app, operator.id, 10, hostedOrigin);
      await app.admin.query("UPDATE operator_assurance SET recovery=true WHERE user_id=$1", [operator.id]);
      await expect(create(target)).rejects.toMatchObject({ code: "operator_mfa" });
      expect(await direct(target)).toBe(false);
    } finally { await seedOperatorTotpAssurance(app, operator.id, 10, hostedOrigin); }
    expect(await scopeRows(target)).toEqual([]);
  });
});

test("invalid revision, provenance, authority or evidence and unauthorized SQL fail closed", async () => {
  await hosted(async () => {
    const target = await admit();
    expect(await direct(target, operator.session, profile.generation + 1)).toBe(false);
    expect(await direct(target, operator.session, profile.generation, anchorRevision + 1)).toBe(false);
    const draftOnly = await prepare();
    await expect(create(draftOnly)).rejects.toMatchObject({ code: "missing" });
    await app.admin.query("UPDATE travel_request SET status='submitted' WHERE id=$1", [draftOnly.requestId]);
    // The maintenance fixture creates a consent with the correct binding and no original audit.
    await app.admin.query(`INSERT INTO travel_opportunity_consent(request_id,revision,policy_version,granted_by,expires_at,
      hosted_tours_generation,hosted_anchor_key,hosted_anchor_revision)
      VALUES($1,$2,$3,$4,clock_timestamp()+interval '5 minutes',$5,'kathmandu',$6)`,
    [draftOnly.requestId,draftOnly.revision,packageOpportunityPolicy,owner.id,profile.generation,anchorRevision]);
    await expect(create(draftOnly)).rejects.toMatchObject({ code: "missing" });
    expect(await direct(draftOnly)).toBe(false);
    const nonTours = await prepare({ ...draft, services: [draft.services[1]!] });
    await expect(transitionTravelRequest(owner.headers, nonTours.requestId, "submit", nonTours.revision, hostedToursSharingConsent))
      .rejects.toMatchObject({ code: "invalid" });
    await expect(create(nonTours)).rejects.toMatchObject({ code: "missing" });
    for (const command of [
      "SELECT * FROM hosted_tours_package_scope_grant",
      "INSERT INTO consumer_package_scope(request_id,revision,tour_line_id) VALUES(gen_random_uuid(),1,gen_random_uuid())",
      "INSERT INTO travel_opportunity_consent(hosted_tours_generation) VALUES(1)",
      "SELECT public.provision_hosted_tours_package_scope_grant(1,'unauthorized')",
      "SELECT public.revoke_hosted_tours_package_scope_grant(1,'unauthorized')",
    ]) await expect(runtime.query(command)).rejects.toMatchObject({ code: "42501" });
    expect(await scopeRows(target)).toEqual([]);
    expect(await scopeRows(draftOnly)).toEqual([]);
  });
});

test("a rejected audit insert rolls back scope and supports a clean retry", async () => {
  await hosted(async () => {
    const target = await admit();
    await app.admin.query(`ALTER TABLE audit_event ADD CONSTRAINT l59_reject_scope_audit
       CHECK (resource_id <> '${target.requestId}' OR action <> 'consumer_package_scope.materialized') NOT VALID`);
    try {
      await expect(create(target)).rejects.toMatchObject({ code: "23514" });
      expect(await scopeRows(target)).toEqual([]);
    } finally { await app.admin.query("ALTER TABLE audit_event DROP CONSTRAINT l59_reject_scope_audit"); }
    expect(await create(target)).toEqual(target);
    expect(await scopeRows(target)).toHaveLength(1);
  });
});

test("withdrawal or replacement winning the request lock prevents stale materialization", async () => {
  await hosted(async () => {
    const withdrawn = await admit();
    const [withdrawal, blocked] = await overlap(() => withdraw(withdrawn), () => create(withdrawn));
    expect(withdrawal).toEqual({ value: undefined });
    expect(blocked).toMatchObject({ error: { code: "missing" } });
    expect(await scopeRows(withdrawn)).toEqual([]);

    const base = await admit();
    await changeReplacementDraft(owner.headers, base.requestId, { intent: "start", base: base.revision });
    const replacement = await readReplacementDraft(owner.headers, base.requestId);
    const [replaced, stale] = await overlap(
      () => changeReplacementDraft(owner.headers, base.requestId, { intent: "submit", base: base.revision, draft: replacement.revision }, hostedToursSharingConsent),
      () => create(base),
    );
    expect(replaced).toHaveProperty("value");
    expect(stale).toMatchObject({ error: { code: "missing" } });
    expect(await scopeRows(base)).toEqual([]);
    await expect(create({ ...base, revision: replacement.revision })).resolves.toMatchObject({ revision: replacement.revision });
  });
});

test("a scope committed before withdrawal remains history and cannot be reused", async () => {
  await hosted(async () => {
    const target = await admit();
    const [created, withdrawn] = await overlap(() => create(target), () => withdraw(target));
    expect(created).toEqual({ value: target });
    expect(withdrawn).toEqual({ value: undefined });
    expect(await scopeRows(target)).toHaveLength(1);
    await expect(create(target)).rejects.toMatchObject({ code: "missing" });
    expect(await direct(target)).toBe(false);
    await expect(runtime.query("UPDATE travel_opportunity_consent SET withdrawn_at=NULL WHERE request_id=$1", [target.requestId]))
      .rejects.toMatchObject({ code: "23514" });
    await expect(readTravelRequest(owner.headers, target.requestId)).resolves.toMatchObject({ status: "submitted", revision: target.revision });
  });
});

test("maintenance revocation of the action grant waits for an in-flight audited decision and fences later decisions", async () => {
  await app.admin.query("SELECT public.provision_hosted_tours_package_scope_grant($1,$2)", [profile.generation, geoOperator.id]);
  await hosted(async () => {
    const target = await admit();
    const [created, revoked] = await overlap(() => create(target, geoOperator), () =>
      app.admin.query("SELECT public.revoke_hosted_tours_package_scope_grant($1,$2)", [profile.generation, geoOperator.id]));
    expect(created).toEqual({ value: target });
    expect(revoked).toHaveProperty("value");
    await expect(create(await admit(), geoOperator)).rejects.toMatchObject({ code: "missing" });
    expect(await scopeRows(target)).toHaveLength(1);
  });
});

test("an obsolete reference is denied and a concurrent pilot revocation prevents scope creation", async () => {
  await hosted(async () => {
    const target = await admit();
    // Re-verifying the same key and revision after admission is obsolete evidence.
    await app.admin.query(`UPDATE geographic_place SET verified_at=clock_timestamp() WHERE (place_key,revision)=('kathmandu',$1)`, [anchorRevision]);
    await expect(create(target)).rejects.toMatchObject({ code: "missing" });
    expect(await direct(target)).toBe(false);
    expect(await scopeRows(target)).toEqual([]);

    const refreshed = await admit();
    const revocation = await app.admin.connect();
    let pending: ReturnType<typeof outcome<Awaited<ReturnType<typeof create>>>> | undefined;
    try {
      await revocation.query("BEGIN");
      const { rows: [backend] } = await revocation.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");
      await revocation.query("SELECT public.revoke_hosted_tours_pilot_authority($1,$2)", [profile.id, profile.generation]);
      pending = outcome(() => create(refreshed));
      await expect.poll(() => blockBy(backend!.pid), { timeout: 3000 }).toBeTypeOf("number");
      await revocation.query("COMMIT");
      expect(await pending).toMatchObject({ error: { code: "missing" } });
    } finally { await revocation.query("ROLLBACK"); revocation.release(); await pending; }
    expect(await scopeRows(refreshed)).toEqual([]);
    expect(await counts()).toEqual(before);
  });
});
