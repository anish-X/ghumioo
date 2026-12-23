import { randomUUID } from "node:crypto";
import { escapeIdentifier } from "pg";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { hostedToursSharingConsent, packageOpportunityPolicy } from "@/features/opportunities/contract";
import { blankDraft, blankService, type RequestDraft } from "@/features/travel-requests/draft";
import { authentication } from "@/server/auth/provider";
import { database } from "@/server/database/connection";
import { readFoundationConfig } from "@/server/database/environment-config";
import { qualifyHostedToursGeography } from "@/server/geographic-matching/hosted-tours";
import { admitHostedToursMatch } from "@/server/geographic-matching/hosted-tours-matching";
import { reviewReferencePlace, reviewSupplierBranch } from "@/server/geographic-matching/locations";
import { runGeographicMatch } from "@/server/geographic-matching/matcher";
import { leaseMarketplaceDelivery } from "@/server/geographic-matching/notices";
import { createStage1SimulatedAdapters } from "@/server/notifications/adapters";
import { SimulatedResendEmailAdapter } from "@/server/notifications/adapters/simulated-resend";
import { SimulatedSparrowSmsAdapter } from "@/server/notifications/adapters/simulated-sparrow-sms";
import { runNotificationWorkerPass } from "@/server/notifications/worker";
import { changeOpportunityConsent } from "@/server/opportunities/consent";
import { materializeHostedToursPackageScope } from "@/server/opportunities/hosted-tours-package-scope";
import { readPackageOpportunity } from "@/server/opportunities/packages";
import { readPackageComparison } from "@/server/quotations/package-quotations";
import { readHostedToursPilot } from "@/server/travel-requests/hosted-tours-pilot";
import { changeReplacementDraft, createTravelRequest, readReplacementDraft, readTravelRequest, saveTravelRequest, transitionTravelRequest } from "@/server/travel-requests/requests";
import { distanceFixtures, originPoint } from "../support/geographic-fixtures";
import { startFoundation } from "../support/foundation";
import { syntheticHostedToursEnv, syntheticPilotProfile } from "../support/hosted-tours-pilot";
import { seedOperatorTotpAssurance } from "../support/operator-totp-fixture";
import { approveFixtureSupplier, fixtureUserId } from "../support/opportunities";

const hostedOrigin = syntheticHostedToursEnv.BETTER_AUTH_URL as "https://ghumioo.com";
let app: Awaited<ReturnType<typeof startFoundation>>;
let pool: ReturnType<typeof database>;
type Identity = Awaited<ReturnType<typeof identity>>;
let owner: Identity, outsider: Identity, reviewer: Identity, operator: Identity, supplier: Identity;
let orgId: string, unqualifiedOrgId: string;
let anchorRevision: number, branchReferenceRevision: number;
let env: NodeJS.ProcessEnv;
let profile: NonNullable<ReturnType<typeof readHostedToursPilot>>;
let submitted: { requestId: string; revision: number };
let eligibleBranches: string[];
let outsideBranch: string;
let missingEvidenceBranch: string;
let pendingBranch: string;
const requests: string[] = [];
const downstreamTables = ["geographic_match_job", "geographic_match_candidate", "supplier_opportunity", "supplier_quotation",
  "consumer_package_quotation", "anonymous_offer", "marketplace_notice", "marketplace_notice_delivery", "supplier_notification_intent",
  "supplier_notification_job", "supplier_notification_attempt", "supplier_notification_sim_ledger"];
let initialDownstream: number[];

async function downstreamCounts() {
  return Promise.all(downstreamTables.map(async table =>
    (await app.admin.query<{ count: number }>(`SELECT count(*)::int AS count FROM ${table}
      ${table === "geographic_match_job" ? "WHERE policy<>'hosted-tours-candidates-v1'" : ""}
      ${table === "geographic_match_candidate" ? "WHERE job_id IN (SELECT id FROM geographic_match_job WHERE policy<>'hosted-tours-candidates-v1')" : ""}`)).rows[0]!.count));
}

const draft = {
  ...blankDraft(), destination: { known: "pokhara", custom: "" }, startingLocation: { known: "kathmandu", custom: "" },
  duration: 3, adults: 2, budgetMinor: 600_000, notes: "Synthetic private package requirement",
  services: [
    { ...blankService("tours-experiences"), quantity: 2, matchingLocation: { known: "pokhara", custom: "" } },
    { ...blankService("transport"), matchingLocation: { known: "kathmandu", custom: "" }, locations: [{ known: "pokhara", custom: "" }] },
  ], step: 3,
} satisfies RequestDraft;

async function identity(name: string) {
  const actor = await app.provision(undefined, `Synthetic L5.8 ${name}`);
  return { id: await fixtureUserId(app.admin, actor.email), session: actor.session };
}

function headers(actor: Identity, origin = hostedOrigin as string) {
  const result = new Headers(actor.session);
  result.set("Origin", origin);
  result.set("Host", new URL(origin).host);
  return result;
}

async function hosted<T>(work: () => Promise<T>, overrides: Record<string, string | undefined> = {}) {
  const local = process.env;
  try {
    process.env = { ...env, ...overrides };
    // The real provider and pool were initialized with the isolated loopback
    // environment above. The synthetic hosted URL is never contacted.
    expect(database()).toBe(pool);
    return await work();
  } finally { process.env = local; }
}

async function addOperator(actor: Identity, geographic = true) {
  await app.admin.query("INSERT INTO platform_administrator(user_id) VALUES ($1)", [actor.id]);
  if (geographic) await app.admin.query(`INSERT INTO geographic_location_operator(user_id,auth_generation)
    SELECT id,decision_auth_generation FROM "user" WHERE id=$1`, [actor.id]);
}

async function verifiedReference(key: string, point: typeof originPoint) {
  await app.admin.query(`UPDATE geographic_place SET retired_at=clock_timestamp(),verification_status='retired'
    WHERE place_key=$1 AND verified_at IS NOT NULL AND retired_at IS NULL`, [key]);
  const { rows: [reference] } = await app.admin.query<{ revision: number }>(
    `INSERT INTO geographic_place(place_key,revision,locality,latitude,longitude,provenance,verification_status,accuracy_basis)
     SELECT $1,COALESCE(max(revision),0)+1,'Synthetic L5.8 reviewed locality',$2,$3,
       'operator-verified-nepal-reference','imported','unknown' FROM geographic_place WHERE place_key=$1 RETURNING revision`,
    [key, point.latitude, point.longitude],
  );
  await reviewReferencePlace(headers(reviewer, app.baseURL), {
    placeKey: key, revision: reference!.revision, decision: "verify", precisionMetres: 15, accuracyBasis: "operator_field_verification",
    notes: "Synthetic local geographic review only",
  });
  return reference!.revision;
}

async function branch(org: string, point: typeof originPoint, options: { coverage?: string[]; approve?: boolean; branchId?: string; revision?: number } = {}) {
  const { rows: [row] } = await app.admin.query<{ id: string; branch_id: string }>(
    `INSERT INTO supplier_operating_location(organization_id,branch_id,revision,place_key,place_revision,branch_name,business_address,
       latitude,longitude,coordinate_precision_metres,coordinate_source,location_provenance,status,submitted_by,submitted_at,created_by)
     VALUES ($1,$2,$3,'l58-branch-reference',$4,'Synthetic branch','Synthetic office',$5,$6,15,'map_selection',
       'supplier-submitted-reviewed','submitted',$7,clock_timestamp(),$7) RETURNING id,branch_id`,
    [org, options.branchId ?? randomUUID(), options.revision ?? 1, branchReferenceRevision, point.latitude, point.longitude, supplier.id],
  );
  for (const category of ["tours-experiences", "transport"]) await app.admin.query(
    `INSERT INTO supplier_operating_scope(location_id,category_id,locality_keys,unit_capacity,party_capacity)
     VALUES($1,$2,$3,10,12)`, [row!.id, category, options.coverage ?? ["kathmandu", "pokhara"]],
  );
  if (options.approve !== false) await reviewSupplierBranch(headers(reviewer, app.baseURL), { locationId: row!.id, decision: "approve" });
  return row!;
}

async function makeDraft(actor: Identity, value: RequestDraft = draft) {
  const requestId = await createTravelRequest(headers(actor), randomUUID(), {});
  requests.push(requestId);
  const { revision } = await saveTravelRequest(headers(actor), requestId, value, 1);
  return { requestId, revision };
}

async function qualify(target = submitted, organizationId = orgId, actor = operator) {
  return qualifyHostedToursGeography(headers(actor), { ...target, organizationId });
}

beforeAll(async () => {
  app = await startFoundation(3293, true, false, false, false, false, { hostname: "localhost", platformFixtures: false, operatorTotp: true });
  for (const [key, value] of Object.entries(app.env)) if (value !== undefined) vi.stubEnv(key, value);
  pool = database(); authentication();
  [owner, outsider, reviewer, operator, supplier] = await Promise.all([
    identity("traveller"), identity("outsider"), identity("local reviewer"), identity("hosted operator"), identity("supplier"),
  ]);
  await addOperator(reviewer); await addOperator(operator); await addOperator(supplier);
  await seedOperatorTotpAssurance(app, reviewer.id);
  await seedOperatorTotpAssurance(app, operator.id, 10, hostedOrigin);
  await seedOperatorTotpAssurance(app, supplier.id, 10, hostedOrigin);
  anchorRevision = await verifiedReference("kathmandu", originPoint);
  branchReferenceRevision = await verifiedReference("l58-branch-reference", originPoint);

  const profiles: Parameters<typeof approveFixtureSupplier>[3] = [
    { category: "tours-experiences", destinations: ["kathmandu", "pokhara"] },
    { category: "transport", destinations: ["kathmandu", "pokhara"] },
  ];
  orgId = await approveFixtureSupplier(app.admin, supplier.id, "Synthetic L5.8 complete package", profiles, { reviewerId: reviewer.id });
  unqualifiedOrgId = await approveFixtureSupplier(app.admin, supplier.id, "Synthetic L5.8 no package approval", profiles, { reviewerId: reviewer.id });
  await app.admin.query(`INSERT INTO consumer_package_provider(organization_id,application_id,application_revision,categories,approved_by)
    SELECT organization_id,id,revision,ARRAY['tours-experiences','transport'],$2 FROM supplier_application WHERE organization_id=$1`, [orgId, reviewer.id]);
  await branch(unqualifiedOrgId, originPoint);
  await branch(orgId, originPoint, { coverage: ["kathmandu"] });
  pendingBranch = (await branch(orgId, originPoint, { approve: false })).id;
  missingEvidenceBranch = (await branch(orgId, originPoint, { approve: false })).id;
  // A malformed stored approval without independent review evidence must fail.
  await app.admin.query(`UPDATE supplier_operating_location SET status='approved',approved_at=clock_timestamp(),
    reviewed_by=$2,reviewed_at=clock_timestamp() WHERE id=$1`, [missingEvidenceBranch, supplier.id]);
  outsideBranch = (await branch(orgId, distanceFixtures.find(point => point.key === "outside-limit")!)).id;
  const onLimit = distanceFixtures.find(point => point.key === "on-limit")!;
  eligibleBranches = [(await branch(orgId, onLimit)).id, (await branch(orgId, onLimit)).id].sort((a,b) => a.localeCompare(b));

  const { rows: [generation] } = await app.admin.query<{ next: number }>("SELECT COALESCE(max(generation),0)+1 AS next FROM hosted_tours_pilot_authority");
  env = { ...syntheticHostedToursEnv, GHUMIOO_HOSTED_TOURS_PILOT_ENABLED: "true",
    GHUMIOO_HOSTED_TOURS_PILOT_PROFILE: JSON.stringify(syntheticPilotProfile([owner.id], Date.now(), anchorRevision, generation!.next)),
    GHUMIOO_HOSTED_TOURS_GEOGRAPHY_ENABLED: "true", GHUMIOO_HOSTED_TOURS_PACKAGE_SCOPE_ENABLED: "true",
    GHUMIOO_HOSTED_TOURS_CANDIDATE_MATCHING_ENABLED: "true",
    GHUMIOO_HOSTED_OPERATOR_TOTP: "true", OPERATOR_TOTP_KEYS: app.env.OPERATOR_TOTP_KEYS };
  profile = readHostedToursPilot(env, readFoundationConfig(env))!;
  await app.admin.query("SELECT public.provision_hosted_tours_pilot_authority($1,$2,$3)", [profile.id, profile.generation, profile.fingerprint]);
  initialDownstream = await downstreamCounts();
  await hosted(async () => {
    submitted = await makeDraft(owner);
    await transitionTravelRequest(headers(owner), submitted.requestId, "submit", submitted.revision, hostedToursSharingConsent);
  });
}, 90_000);

afterAll(async () => {
  try {
    if (profile) await app.admin.query("SELECT public.revoke_hosted_tours_pilot_authority($1,$2)", [profile.id, profile.generation]);
  } finally {
    await pool?.end(); await app?.close(); vi.unstubAllEnvs();
  }
});

test("the complete itinerary uses the admitted anchor and the nearest independently qualified branch at the inclusive boundary", async () => {
  const staleWorkerEnv = { ...process.env, GHUMIOO_NOTIFICATION_WORKER_LOCAL_SIMULATION: "true", GHUMIOO_NOTIFICATION_PROVIDER: "simulated" };
  const adapters = { email: new SimulatedResendEmailAdapter(), sms: new SimulatedSparrowSmsAdapter() };
  const calls = [vi.spyOn(adapters.email, "dispatch"), vi.spyOn(adapters.sms, "dispatch")];
  await hosted(async () => {
    const expected = {
      eligible: true, ...submitted, organizationId: orgId, branchRevision: 1, locationId: eligibleBranches[0],
      anchor: { key: "kathmandu", revision: anchorRevision }, distance: 50_000, policy: "package-50000-wgs84-real-v1",
    };
    const result = await qualify();
    expect(result).toMatchObject(expected);
    expect(await qualify()).toEqual(result);
    expect(Object.keys(result).sort()).toEqual([...Object.keys(expected), "applicationId", "applicationRevision"].sort());
    expect(await qualify(submitted, unqualifiedOrgId)).toEqual({ eligible: false });
    expect(await runGeographicMatch()).toBe(false);
    expect(await leaseMarketplaceDelivery()).toBeUndefined();
    expect(() => createStage1SimulatedAdapters()).toThrow("tours_pilot_in_app_only");
    await expect(runNotificationWorkerPass({ env: staleWorkerEnv, adapters })).rejects.toThrow("tours_pilot_in_app_only");
    for (const call of calls) expect(call).not.toHaveBeenCalled();
    await expect(readPackageOpportunity(headers(supplier), orgId, randomUUID())).rejects.toMatchObject({ code: "missing" });
    await expect(readPackageComparison(headers(owner), submitted.requestId)).rejects.toMatchObject({ code: "missing" });
  });
  for (const call of calls) call.mockRestore();
});

test("current supplier business, organization and traveller contact eligibility are required", async () => {
  await hosted(async () => {
    await app.admin.query("UPDATE supplier_profile SET eligibility_status='ineligible' WHERE organization_id=$1", [orgId]);
    try { expect(await qualify()).toEqual({ eligible: false }); }
    finally { await app.admin.query("UPDATE supplier_profile SET eligibility_status='eligible' WHERE organization_id=$1", [orgId]); }
    await app.admin.query("UPDATE organization SET status='suspended' WHERE id=$1", [orgId]);
    try { expect(await qualify()).toEqual({ eligible: false }); }
    finally { await app.admin.query("UPDATE organization SET status='active' WHERE id=$1", [orgId]); }
    await app.admin.query(`UPDATE user_contact SET phone_verified_at=NULL,phone_verification_generation=phone_verification_generation+1 WHERE user_id=$1`, [owner.id]);
    try { await expect(qualify()).rejects.toMatchObject({ code: "contact_verification_required" }); }
    finally { await app.admin.query(`UPDATE user_contact SET phone_verified_at=clock_timestamp(),phone_verification_generation=phone_verification_generation+1 WHERE user_id=$1`, [owner.id]); }
    expect(await qualify()).toMatchObject({ eligible: true });
  });
});

test("closed capability, wrong origin, supplier self-verification, missing operator grant and stale assurance deny", async () => {
  await hosted(async () => {
    await expect(qualify(submitted, orgId, outsider)).rejects.toMatchObject({ code: "forbidden" });
    await expect(qualify(submitted, orgId, supplier)).rejects.toMatchObject({ code: "forbidden" });
    await expect(reviewSupplierBranch(headers(supplier), { locationId: pendingBranch, decision: "approve" })).rejects.toMatchObject({ code: "missing" });
    await expect(reviewReferencePlace(headers(operator), { placeKey: "kathmandu", revision: anchorRevision, decision: "retire" })).rejects.toMatchObject({ code: "missing" });
    await expect(qualifyHostedToursGeography(headers(operator, app.baseURL), { ...submitted, organizationId: orgId })).rejects.toMatchObject({ code: "forbidden" });
    await app.admin.query("DELETE FROM operator_assurance WHERE user_id=$1", [operator.id]);
    await expect(qualify()).rejects.toMatchObject({ code: "operator_mfa" });
    await seedOperatorTotpAssurance(app, operator.id, 360, hostedOrigin);
    await expect(qualify()).rejects.toMatchObject({ code: "operator_mfa", reason: "recent" });
    await seedOperatorTotpAssurance(app, operator.id, 10, hostedOrigin);
    await app.admin.query("DELETE FROM geographic_location_operator WHERE user_id=$1", [operator.id]);
    try { await expect(qualify()).rejects.toMatchObject({ code: "forbidden" }); }
    finally { await app.admin.query(`INSERT INTO geographic_location_operator(user_id,auth_generation) SELECT id,decision_auth_generation FROM "user" WHERE id=$1`, [operator.id]); }
  });
  await hosted(async () => { await expect(qualify()).rejects.toMatchObject({ code: "missing" }); }, { GHUMIOO_HOSTED_TOURS_GEOGRAPHY_ENABLED: "false" });
});

test("authority, owner scope, exact consent evidence and database failures fail closed", async () => {
  const changed = JSON.parse(env.GHUMIOO_HOSTED_TOURS_PILOT_PROFILE!);
  await hosted(async () => { await expect(qualify()).rejects.toMatchObject({ code: "missing" }); }, {
    GHUMIOO_HOSTED_TOURS_PILOT_PROFILE: JSON.stringify({ ...changed, tripStarts: [{ key: "pokhara", revision: 1 }] }),
  });
  await hosted(async () => { await expect(qualify()).rejects.toMatchObject({ code: "forbidden" }); }, {
    GHUMIOO_HOSTED_TOURS_PILOT_PROFILE: JSON.stringify({ ...changed, expiresAt: new Date(profile.expiresAt + 60_000).toISOString() }),
  });
  await hosted(async () => { await expect(qualify()).rejects.toMatchObject({ code: "missing" }); }, {
    GHUMIOO_HOSTED_TOURS_PILOT_PROFILE: JSON.stringify({ ...changed, travellerIds: [outsider.id] }),
  });
  await hosted(async () => {
    const noEvidence = await makeDraft(owner);
    await app.admin.query("UPDATE travel_request SET status='submitted' WHERE id=$1", [noEvidence.requestId]);
    await app.admin.query(`INSERT INTO travel_opportunity_consent(request_id,revision,policy_version,granted_by,expires_at)
      VALUES ($1,$2,$3,$4,clock_timestamp()+interval '5 minutes')`, [noEvidence.requestId, noEvidence.revision, packageOpportunityPolicy, owner.id]);
    await expect(qualify(noEvidence)).rejects.toMatchObject({ code: "missing" });
    await expect(pool.query("SELECT metadata FROM audit_event LIMIT 1")).rejects.toMatchObject({ code: "42501" });
    await expect(pool.query("SELECT public.provision_hosted_tours_pilot_authority('denied',2147483647,repeat('a',64))")).rejects.toMatchObject({ code: "42501" });
    const runtimeRole = escapeIdentifier(new URL(app.env.DATABASE_URL).username);
    const signature = "public.hosted_tours_geographic_evidence(uuid,integer,text,integer,text,text,integer)";
    await app.admin.query(`REVOKE EXECUTE ON FUNCTION ${signature} FROM ${runtimeRole}`);
    try { await expect(qualify()).rejects.toMatchObject({ code: "42501" }); }
    finally { await app.admin.query(`GRANT EXECUTE ON FUNCTION ${signature} TO ${runtimeRole}`); }
    expect(await qualify()).toMatchObject({ eligible: true });
  });
});

test("supersession and withdrawal deny operational qualification and preserve owner history", async () => {
  await hosted(async () => {
    await changeReplacementDraft(headers(owner), submitted.requestId, { intent: "start", base: submitted.revision });
    const replacement = await readReplacementDraft(headers(owner), submitted.requestId);
    const updated = await saveTravelRequest(headers(owner), submitted.requestId, draft, replacement.revision, submitted.revision);
    await changeReplacementDraft(headers(owner), submitted.requestId, { intent: "submit", base: submitted.revision, draft: updated.revision }, hostedToursSharingConsent);
    await expect(qualify()).rejects.toMatchObject({ code: "missing" });
    submitted = { ...submitted, revision: updated.revision };
    expect(await qualify()).toMatchObject({ eligible: true, revision: updated.revision });
    const withdrawn = await makeDraft(owner);
    await transitionTravelRequest(headers(owner), withdrawn.requestId, "submit", withdrawn.revision, hostedToursSharingConsent);
    await changeOpportunityConsent(headers(owner), { id: withdrawn.requestId, revision: withdrawn.revision, policy: packageOpportunityPolicy, decision: "withdraw" });
    await expect(qualify(withdrawn)).rejects.toMatchObject({ code: "missing" });
    await expect(readTravelRequest(headers(owner), withdrawn.requestId)).resolves.toMatchObject({ status: "submitted", revision: withdrawn.revision });
    await expect(readTravelRequest(headers(outsider), withdrawn.requestId)).rejects.toMatchObject({ code: "missing" });
  });
});

test("qualification waits for a concurrent owner withdrawal and reads the committed consent", async () => {
  await hosted(async () => {
    const pending = await makeDraft(owner);
    await transitionTravelRequest(headers(owner), pending.requestId, "submit", pending.revision, hostedToursSharingConsent);
    const barrier = await app.admin.connect();
    let withdrawal: Promise<unknown> | undefined;
    let qualification: Promise<unknown> | undefined;
    try {
      await barrier.query("BEGIN");
      const { rows: [backend] } = await barrier.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");
      await barrier.query("LOCK TABLE audit_event IN SHARE ROW EXCLUSIVE MODE");
      withdrawal = changeOpportunityConsent(headers(owner), { id: pending.requestId, revision: pending.revision, policy: packageOpportunityPolicy, decision: "withdraw" });
      const blockedBy = async (pid: number) => (await app.admin.query<{ pid: number }>(
        "SELECT pid FROM pg_stat_activity WHERE datname=current_database() AND $1=ANY(pg_blocking_pids(pid))", [pid],
      )).rows[0]?.pid;
      let withdrawingPid: number | undefined;
      await expect.poll(async () => { withdrawingPid = await blockedBy(backend!.pid); return Boolean(withdrawingPid); }).toBe(true);
      // Attach the rejection assertion immediately to avoid an unhandled promise.
      qualification = expect(qualify(pending)).rejects.toMatchObject({ code: "missing" });
      await expect.poll(async () => Boolean(await blockedBy(withdrawingPid!))).toBe(true);
      await barrier.query("COMMIT");
      await withdrawal;
      await qualification;
    } finally {
      await barrier.query("ROLLBACK"); barrier.release();
      await Promise.allSettled([withdrawal, qualification]);
    }
  });
});

const admitMatch = (target = submitted, actor = operator) => admitHostedToursMatch(headers(actor), target);
const workerPass = () => runGeographicMatch("hosted-tours-candidates");
const binding = () => [profile.id, profile.generation, profile.fingerprint];

async function matchRequest() {
  await app.admin.query(`UPDATE account_operation_limit SET window_start=clock_timestamp()-interval '1 minute'
    WHERE user_id=$1 AND operation IN ('travel_request_create','travel_request_submit')`, [owner.id]);
  const target = await makeDraft(owner);
  await transitionTravelRequest(headers(owner), target.requestId, "submit", target.revision, hostedToursSharingConsent);
  expect((await app.admin.query("SELECT id FROM geographic_match_job WHERE request_id=$1", [target.requestId])).rows).toEqual([]);
  await materializeHostedToursPackageScope(headers(operator), target);
  expect((await app.admin.query("SELECT id FROM geographic_match_job WHERE request_id=$1", [target.requestId])).rows).toEqual([]);
  return target;
}

async function jobResult(jobId: string) {
  return (await app.admin.query("SELECT status,reason,attempts FROM geographic_match_job WHERE id=$1", [jobId])).rows[0];
}

async function candidateResult(jobId: string) {
  return (await app.admin.query(`SELECT organization_id,location_id,distance_metres,status
    FROM geographic_match_candidate WHERE job_id=$1 ORDER BY organization_id`, [jobId])).rows;
}

const withdrawMatch = ({ requestId, revision }: typeof submitted) => changeOpportunityConsent(headers(owner),
  { id: requestId, revision, policy: packageOpportunityPolicy, decision: "withdraw" });

async function blockedBy(pid: number) {
  return (await app.admin.query<{ pid: number }>(
    "SELECT pid FROM pg_stat_activity WHERE datname=current_database() AND $1=ANY(pg_blocking_pids(pid))", [pid],
  )).rows[0]?.pid;
}

test("candidate matching requires a separate verified grant, exact scope and executable runtime", async () => {
  await app.admin.query("SELECT public.provision_hosted_tours_package_scope_grant($1,$2)", [profile.generation, operator.id]);
  await hosted(async () => {
    await expect(admitMatch()).rejects.toMatchObject({ code: "missing" });
    await materializeHostedToursPackageScope(headers(operator), submitted);
    expect(await qualify()).toMatchObject({ eligible: true });
    expect(await workerPass()).toBe(false);
    await expect(admitMatch()).rejects.toMatchObject({ code: "missing" });
    await expect(pool.query("SELECT public.provision_hosted_tours_matching_grant($1,$2)", [profile.generation, operator.id]))
      .rejects.toMatchObject({ code: "42501" });
    await expect(pool.query("SELECT * FROM hosted_tours_matching_grant")).rejects.toMatchObject({ code: "42501" });
    await app.admin.query("SELECT public.provision_hosted_tours_matching_grant($1,$2)", [profile.generation, operator.id]);
    await expect(admitMatch(submitted, reviewer)).rejects.toMatchObject({ code: "operator_mfa" });
    await seedOperatorTotpAssurance(app, operator.id, 360, hostedOrigin);
    try {
      await expect(admitMatch()).rejects.toMatchObject({ code: "operator_mfa" });
    } finally {
      await seedOperatorTotpAssurance(app, operator.id, 10, hostedOrigin);
    }
    await expect(admitMatch(submitted, owner)).rejects.toMatchObject({ code: "missing" });
    await expect(admitMatch({ ...submitted, revision: submitted.revision - 1 })).rejects.toMatchObject({ code: "missing" });
    await app.admin.query(`UPDATE account_operation_limit SET window_start=clock_timestamp()-interval '1 minute'
      WHERE (user_id,operation)=($1,'travel_request_create')`, [owner.id]);
    const nonTours = await makeDraft(owner, { ...draft, services: [draft.services[1]!] });
    await expect(admitMatch(nonTours)).rejects.toMatchObject({ code: "missing" });
    const noEvidence = await makeDraft(owner);
    await app.admin.query("UPDATE travel_request SET status='submitted' WHERE id=$1", [noEvidence.requestId]);
    await expect(admitMatch(noEvidence)).rejects.toMatchObject({ code: "missing" });
    const wrong = JSON.parse(env.GHUMIOO_HOSTED_TOURS_PILOT_PROFILE!);
    await hosted(async () => { await expect(admitMatch()).rejects.toMatchObject({ code: "missing" }); }, {
      GHUMIOO_HOSTED_TOURS_PILOT_PROFILE: JSON.stringify({ ...wrong, expiresAt: new Date(profile.expiresAt + 60_000).toISOString() }),
    });
  });
  await hosted(async () => {
    await expect(admitMatch()).rejects.toMatchObject({ code: "missing" });
    expect(await workerPass()).toBe(false);
  }, { GHUMIOO_HOSTED_TOURS_CANDIDATE_MATCHING_ENABLED: "false" });
  await hosted(async () => {
    await expect(admitMatch()).rejects.toMatchObject({ code: "missing" });
    expect(await workerPass()).toBe(false);
  }, { GHUMIOO_GEO_FIXTURES: "automatic" });
});

test("concurrent admission is idempotent and the actual worker persists only the nearest complete-package candidates", async () => {
  const profiles: Parameters<typeof approveFixtureSupplier>[3] = [
    { category: "tours-experiences", destinations: ["kathmandu", "pokhara"] },
    { category: "transport", destinations: ["kathmandu", "pokhara"] },
  ];
  const insideOrg = await approveFixtureSupplier(app.admin, supplier.id, "Synthetic L5.10 inside", profiles, { reviewerId: reviewer.id });
  const outsideOrg = await approveFixtureSupplier(app.admin, supplier.id, "Synthetic L5.10 outside", profiles, { reviewerId: reviewer.id });
  await app.admin.query(`INSERT INTO consumer_package_provider(organization_id,application_id,application_revision,categories,approved_by)
    SELECT organization_id,id,revision,ARRAY['tours-experiences','transport'],$2 FROM supplier_application WHERE organization_id=ANY($1)`,
  [[insideOrg,outsideOrg], reviewer.id]);
  // Independent integration along the WGS84 meridian from the fixture origin.
  const inside = await branch(insideOrg, { latitude: 28.16837904997879, longitude: originPoint.longitude });
  await branch(outsideOrg, { latitude: 28.16839709690906, longitude: originPoint.longitude });
  const adapters = { email: new SimulatedResendEmailAdapter(), sms: new SimulatedSparrowSmsAdapter() };
  const calls = [vi.spyOn(adapters.email, "dispatch"), vi.spyOn(adapters.sms, "dispatch")];
  await hosted(async () => {
    const barrier = await app.admin.connect();
    const attempts: Promise<PromiseSettledResult<Awaited<ReturnType<typeof admitMatch>>>>[] = [];
    const startAdmission = () => admitMatch().then(value => ({ status: "fulfilled" as const, value }),
      reason => ({ status: "rejected" as const, reason }));
    let jobId: string;
    try {
      await barrier.query("BEGIN; LOCK TABLE audit_event IN SHARE MODE");
      const { rows: [{ pid }] } = await barrier.query("SELECT pg_backend_pid() AS pid");
      attempts.push(startAdmission());
      let firstPid: number | undefined;
      await expect.poll(async () => { firstPid = await blockedBy(pid); return firstPid; }).toBeTypeOf("number");
      attempts.push(startAdmission());
      await expect.poll(() => blockedBy(firstPid!)).toBeTypeOf("number");
      await barrier.query("COMMIT");
      const [first, second] = await Promise.all(attempts);
      expect(first).toEqual(second);
      if (first?.status !== "fulfilled") throw first?.reason;
      jobId = first.value.jobId;
    } finally {
      await barrier.query("ROLLBACK"); barrier.release();
      await Promise.allSettled(attempts);
    }
    expect(await admitMatch()).toEqual({ jobId });
    expect(await runGeographicMatch()).toBe(false);
    expect((await pool.query("SELECT id FROM geographic_match_job WHERE id=$1", [jobId])).rows).toEqual([]);
    expect((await pool.query("UPDATE geographic_match_job SET status='failed' WHERE id=$1", [jobId])).rowCount).toBe(0);
    const claimBarrier = await app.admin.connect();
    let pass: Promise<boolean> | undefined;
    try {
      await claimBarrier.query("BEGIN; LOCK TABLE audit_event IN SHARE MODE");
      const { rows: [{ pid }] } = await claimBarrier.query("SELECT pg_backend_pid() AS pid");
      pass = workerPass();
      await expect.poll(() => blockedBy(pid)).toBeTypeOf("number");
      expect(await workerPass()).toBe(false);
      await claimBarrier.query("COMMIT");
      expect(await pass).toBe(true);
    } finally {
      await claimBarrier.query("ROLLBACK"); claimBarrier.release();
      await Promise.allSettled([pass]);
    }
    expect(await jobResult(jobId)).toEqual({ status: "shadow_complete", reason: null, attempts: 0 });
    const candidates = await candidateResult(jobId);
    expect(candidates).toHaveLength(2);
    expect(candidates).toContainEqual({ organization_id: orgId, location_id: eligibleBranches[0], distance_metres: 50_000, status: "shadow" });
    expect(candidates.find(candidate => candidate.organization_id === insideOrg)).toMatchObject({ location_id: inside.id, status: "shadow" });
    expect(candidates.find(candidate => candidate.organization_id === insideOrg)?.distance_metres).toBeCloseTo(49_999, 4);
    expect((await pool.query("SELECT job_id FROM geographic_match_candidate WHERE job_id=$1", [jobId])).rows).toEqual([]);
    await expect(pool.query(`INSERT INTO audit_event(actor_id,action,resource_type,resource_id)
      VALUES ($1,'geographic_match.completed','geographic_match',$2)`, [operator.id, jobId]))
      .rejects.toMatchObject({ code: "42501" });
    await expect(pool.query(`INSERT INTO geographic_match_candidate(job_id,organization_id,location_id,anchor,distance_metres,status)
      VALUES($1,$2,$3,'service',0,'shadow')`, [jobId,orgId,eligibleBranches[0]]))
      .rejects.toMatchObject({ code: "23514" });
    expect((await app.admin.query(`SELECT g.id FROM live_geographic_grant g JOIN supplier_opportunity o ON g.id=o.id
      WHERE o.request_id=$1`, [submitted.requestId])).rows).toEqual([]);
    expect((await app.admin.query("SELECT action FROM audit_event WHERE resource_id=$1 ORDER BY id", [jobId])).rows.map(row => row.action))
      .toEqual(["geographic_match.admitted", "geographic_match.claimed", "geographic_match.completed"]);
    await expect(runNotificationWorkerPass({ env: {
      ...process.env, GHUMIOO_NOTIFICATION_WORKER_LOCAL_SIMULATION: "true", GHUMIOO_NOTIFICATION_PROVIDER: "simulated",
    }, adapters })).rejects.toThrow("tours_pilot_in_app_only");
    for (const call of calls) expect(call).not.toHaveBeenCalled();
    expect(await downstreamCounts()).toEqual(initialDownstream);
  });
});

test("an abandoned lease is reclaimed, a stale token is fenced and a failed candidate write rolls back", async () => {
  await hosted(async () => {
    const target = await matchRequest();
    const { jobId } = await admitMatch(target);
    const { rows: [abandoned] } = await pool.query("SELECT * FROM public.claim_hosted_tours_match($1,$2,$3)", binding());
    expect(abandoned?.id).toBe(jobId);
    await app.admin.query("UPDATE geographic_match_job SET lease_until=clock_timestamp()-interval '1 second' WHERE id=$1", [jobId]);
    expect((await pool.query("SELECT public.finish_hosted_tours_match($1,$2,$3,$4,$5,'[]') AS allowed",
      [jobId, abandoned!.lease_token, ...binding()])).rows).toEqual([{ allowed: false }]);
    await app.admin.query("ALTER TABLE geographic_match_candidate ADD CONSTRAINT l510_test_reject_candidates CHECK (false) NOT VALID");
    try {
      expect(await workerPass()).toBe(true);
      expect(await jobResult(jobId)).toEqual({ status: "queued", reason: "worker_failure", attempts: 1 });
      expect(await candidateResult(jobId)).toEqual([]);
      expect(await workerPass()).toBe(false);
    } finally {
      await app.admin.query("ALTER TABLE geographic_match_candidate DROP CONSTRAINT l510_test_reject_candidates");
    }
    await app.admin.query("UPDATE geographic_match_job SET next_attempt_at=clock_timestamp() WHERE id=$1", [jobId]);
    expect(await workerPass()).toBe(true);
    expect(await jobResult(jobId)).toMatchObject({ status: "shadow_complete", attempts: 1 });
    expect(await candidateResult(jobId)).toHaveLength(2);
    expect(await downstreamCounts()).toEqual(initialDownstream);
  });
});

test("worker finalization and owner withdrawal serialize across an actual candidate write", async () => {
  await hosted(async () => {
    const target = await matchRequest();
    const { jobId } = await admitMatch(target);
    const barrier = await app.admin.connect();
    let worker: Promise<boolean> | undefined;
    let withdrawal: ReturnType<typeof withdrawMatch> | undefined;
    try {
      await barrier.query("BEGIN; LOCK TABLE geographic_match_candidate IN SHARE MODE");
      const { rows: [{ pid }] } = await barrier.query("SELECT pg_backend_pid() AS pid");
      worker = workerPass();
      let workerPid: number | undefined;
      await expect.poll(async () => { workerPid = await blockedBy(pid); return workerPid; }).toBeTypeOf("number");
      withdrawal = withdrawMatch(target);
      await expect.poll(() => blockedBy(workerPid!)).toBeTypeOf("number");
      await barrier.query("COMMIT");
      expect(await worker).toBe(true);
      await withdrawal;
    } finally {
      await barrier.query("ROLLBACK"); barrier.release();
      await Promise.allSettled([worker, withdrawal]);
    }
    expect(await jobResult(jobId)).toMatchObject({ status: "shadow_complete" });
    expect(await candidateResult(jobId)).toHaveLength(2);
    await expect(admitMatch(target)).rejects.toMatchObject({ code: "missing" });
    expect((await pool.query("SELECT id FROM geographic_match_job WHERE id=$1", [jobId])).rows).toEqual([]);
    expect(await downstreamCounts()).toEqual(initialDownstream);
  });
});

test("withdrawn consent closes queued work and no qualifying supplier completes without candidate rows", async () => {
  await hosted(async () => {
    const withdrawn = await matchRequest();
    const { jobId } = await admitMatch(withdrawn);
    await withdrawMatch(withdrawn);
    expect(await workerPass()).toBe(false);
    expect(await jobResult(jobId)).toMatchObject({ status: "suppressed", reason: "scope_closed", attempts: 0 });
    expect(await candidateResult(jobId)).toEqual([]);
    const target = await matchRequest();
    const attempt = await admitMatch(target);
    await app.admin.query(`UPDATE "user" SET status='suspended' WHERE id=$1`, [supplier.id]);
    try {
      expect(await workerPass()).toBe(true);
      expect(await jobResult(attempt.jobId)).toMatchObject({ status: "no_match", reason: "no_eligible_supplier" });
      expect(await candidateResult(attempt.jobId)).toEqual([]);
    } finally {
      await app.admin.query(`UPDATE "user" SET status='active' WHERE id=$1`, [supplier.id]);
    }
    expect(await downstreamCounts()).toEqual(initialDownstream);
  });
});

test("replacement closes work for the old revision without enqueuing a new job", async () => {
  await hosted(async () => {
    const target = await matchRequest();
    const { jobId } = await admitMatch(target);
    await changeReplacementDraft(headers(owner), target.requestId, { intent: "start", base: target.revision });
    const replacement = await readReplacementDraft(headers(owner), target.requestId);
    const updated = await saveTravelRequest(headers(owner), target.requestId, draft, replacement.revision, target.revision);
    await changeReplacementDraft(headers(owner), target.requestId,
      { intent: "submit", base: target.revision, draft: updated.revision }, hostedToursSharingConsent);
    expect((await app.admin.query("SELECT request_revision FROM geographic_match_job WHERE request_id=$1", [target.requestId])).rows)
      .toEqual([{ request_revision: target.revision }]);
    expect(await workerPass()).toBe(false);
    expect(await jobResult(jobId)).toMatchObject({ status: "suppressed", attempts: 0 });
    await expect(admitMatch({ requestId: target.requestId, revision: updated.revision })).rejects.toMatchObject({ code: "missing" });
  });
});

test("ambiguous admission evidence prevents new admission and closes an earlier job", async () => {
  await hosted(async () => {
    const target = await matchRequest();
    const { jobId } = await admitMatch(target);
    // An extra event with a different reference revision makes the protected
    // admission evidence invalid, even though consent and scope still exist.
    await app.admin.query(`INSERT INTO audit_event(actor_id,action,resource_type,resource_id,metadata)
      SELECT actor_id,action,resource_type,resource_id,metadata || jsonb_build_object('anchorRevision',$2::integer)
      FROM audit_event WHERE resource_id=$1 AND action='opportunity_consent.granted'`,
    [target.requestId, anchorRevision+1]);
    await expect(admitMatch(target)).rejects.toMatchObject({ code: "missing" });
    expect(await workerPass()).toBe(false);
    expect(await jobResult(jobId)).toMatchObject({ status: "suppressed", attempts: 0 });
    expect(await candidateResult(jobId)).toEqual([]);
  });
});

test("revoked branch revisions, unverified replacements and 1 cm outside the radius remain ineligible", async () => {
  await hosted(async () => {
    await app.admin.query(`UPDATE "user" SET status='suspended' WHERE id=$1`, [supplier.id]);
    try { expect(await qualify()).toEqual({ eligible: false }); }
    finally { await app.admin.query(`UPDATE "user" SET status='active' WHERE id=$1`, [supplier.id]); }
  });
  const revoke = (locationId: string) => reviewSupplierBranch(headers(reviewer, app.baseURL), { locationId, decision: "revoke", notes: "Synthetic relocation closure" });
  await revoke(eligibleBranches[0]!);
  await hosted(async () => { expect(await qualify()).toMatchObject({ eligible: true, locationId: eligibleBranches[1] }); });
  const { rows: [old] } = await app.admin.query<{ branch_id: string }>("SELECT branch_id FROM supplier_operating_location WHERE id=$1", [eligibleBranches[1]]);
  await revoke(eligibleBranches[1]!);
  const replacement = await branch(orgId, originPoint, { branchId: old!.branch_id, revision: 2, approve: false });
  await hosted(async () => { expect(await qualify()).toEqual({ eligible: false }); });
  expect(outsideBranch).toBeDefined();
  await reviewSupplierBranch(headers(reviewer, app.baseURL), { locationId: replacement.id, decision: "approve" });
  await hosted(async () => { expect(await qualify()).toMatchObject({ eligible: true, locationId: replacement.id, branchRevision: 2, distance: 0 }); });
  await reviewReferencePlace(headers(reviewer, app.baseURL), { placeKey: "l58-branch-reference", revision: branchReferenceRevision,
    decision: "verify", precisionMetres: 15, accuracyBasis: "operator_field_verification", notes: "Synthetic renewed reference review" });
  await hosted(async () => { expect(await qualify()).toEqual({ eligible: false }); });
  const renewedBranch = await branch(orgId, originPoint);
  await hosted(async () => { expect(await qualify()).toMatchObject({ eligible: true, locationId: renewedBranch.id, distance: 0 }); });
  await hosted(async () => {
    const target = await matchRequest();
    const { jobId } = await admitMatch(target);
    const barrier = await app.admin.connect();
    let pass: Promise<boolean> | undefined;
    try {
      await barrier.query("BEGIN");
      await barrier.query("UPDATE supplier_operating_location SET status='revoked',revoked_at=clock_timestamp() WHERE id=$1", [renewedBranch.id]);
      const { rows: [{ pid }] } = await barrier.query("SELECT pg_backend_pid() AS pid");
      pass = workerPass();
      await expect.poll(() => blockedBy(pid)).toBeTypeOf("number");
      await barrier.query("COMMIT");
      expect(await pass).toBe(true);
    } finally {
      await barrier.query("ROLLBACK"); barrier.release();
      await Promise.allSettled([pass]);
    }
    expect(await jobResult(jobId)).toMatchObject({ status: "no_match" });
    expect(await candidateResult(jobId)).toEqual([]);
  });
});

test("a grant revocation before final revalidation closes the lease with no candidate writes", async () => {
  await hosted(async () => {
    const target = await matchRequest();
    const { jobId } = await admitMatch(target);
    const barrier = await app.admin.connect();
    let pass: Promise<boolean> | undefined;
    try {
      // The claim does not read supplier coverage. Pause the real worker
      // after its first commit and before its final revalidation begins.
      await barrier.query("BEGIN; LOCK TABLE supplier_operating_scope IN ACCESS EXCLUSIVE MODE");
      const { rows: [{ pid }] } = await barrier.query("SELECT pg_backend_pid() AS pid");
      pass = workerPass();
      await expect.poll(() => blockedBy(pid)).toBeTypeOf("number");
      expect(await jobResult(jobId)).toMatchObject({ status: "matching" });
      await app.admin.query("SELECT public.revoke_hosted_tours_matching_grant($1,$2)", [profile.generation, operator.id]);
      await barrier.query("COMMIT");
      expect(await pass).toBe(true);
    } finally {
      await barrier.query("ROLLBACK"); barrier.release();
      await Promise.allSettled([pass]);
    }
    expect(await jobResult(jobId)).toMatchObject({ status: "suppressed", reason: "scope_closed", attempts: 0 });
    expect(await candidateResult(jobId)).toEqual([]);
    await expect(admitMatch(target)).rejects.toMatchObject({ code: "missing" });
    expect(await downstreamCounts()).toEqual(initialDownstream);
  });
});

test("unverification, same-revision re-verification, reference replacement and pilot revocation deny", async () => {
  await hosted(async () => { expect(await qualify()).toEqual({ eligible: false }); });
  await app.admin.query("SELECT public.revoke_hosted_tours_pilot_authority($1,$2)", [profile.id, profile.generation]);
  await hosted(async () => { await expect(qualify()).rejects.toMatchObject({ code: "forbidden" }); });
  env.GHUMIOO_HOSTED_TOURS_PILOT_PROFILE = JSON.stringify(syntheticPilotProfile([owner.id], Date.now(), anchorRevision, profile.generation + 1));
  profile = readHostedToursPilot(env, readFoundationConfig(env))!;
  await app.admin.query("SELECT public.provision_hosted_tours_pilot_authority($1,$2,$3)", [profile.id, profile.generation, profile.fingerprint]);
  await app.admin.query("SELECT public.provision_hosted_tours_package_scope_grant($1,$2)", [profile.generation, operator.id]);
  await app.admin.query("SELECT public.provision_hosted_tours_matching_grant($1,$2)", [profile.generation, operator.id]);
  await branch(orgId, originPoint);
  // Advance the synthetic account's elapsed submission window between generation rehearsals.
  await app.admin.query("UPDATE account_operation_limit SET window_start=clock_timestamp()-interval '1 minute' WHERE (user_id,operation)=($1,'travel_request_submit')", [owner.id]);
  let staleJob: string;
  await hosted(async () => {
    // A newly active generation with the same location cannot reauthorize an older admission.
    await expect(qualify()).rejects.toMatchObject({ code: "missing" });
    submitted = await matchRequest();
    expect(await qualify()).toMatchObject({ eligible: true });
    staleJob = (await admitMatch()).jobId;
  });
  await app.admin.query("UPDATE geographic_place SET reviewed_by=NULL WHERE (place_key,revision)=('kathmandu',$1)", [anchorRevision]);
  await hosted(async () => { await expect(qualify()).rejects.toMatchObject({ code: "missing" }); });
  await app.admin.query("UPDATE geographic_place SET reviewed_by=$2 WHERE (place_key,revision)=('kathmandu',$1)", [anchorRevision, reviewer.id]);
  await reviewReferencePlace(headers(reviewer, app.baseURL), { placeKey: "kathmandu", revision: anchorRevision, decision: "reject", notes: "Synthetic verification lapsed" });
  await hosted(async () => {
    await expect(qualify()).rejects.toMatchObject({ code: "missing" });
    expect(await workerPass()).toBe(false);
    expect(await jobResult(staleJob)).toMatchObject({ status: "suppressed", attempts: 0 });
    expect(await candidateResult(staleJob)).toEqual([]);
  });
  await reviewReferencePlace(headers(reviewer, app.baseURL), { placeKey: "kathmandu", revision: anchorRevision, decision: "verify", precisionMetres: 15,
    accuracyBasis: "operator_field_verification", notes: "Synthetic later review" });
  await hosted(async () => { await expect(qualify()).rejects.toMatchObject({ code: "missing" }); });
  const newer = await verifiedReference("kathmandu", originPoint);
  expect(newer).toBeGreaterThan(anchorRevision);
  await hosted(async () => { await expect(qualify()).rejects.toMatchObject({ code: "missing" }); });
  await app.admin.query("SELECT public.revoke_hosted_tours_pilot_authority($1,$2)", [profile.id, profile.generation]);
  // Verify the revoked authority directly as well, independently of anchor invalidity.
  expect((await pool.query("SELECT public.lock_hosted_tours_pilot_authority($1,$2,$3) AS active", [profile.id, profile.generation, profile.fingerprint])).rows).toEqual([{ active: false }]);
  await hosted(async () => { await expect(qualify()).rejects.toMatchObject({ code: "missing" }); });

  env.GHUMIOO_HOSTED_TOURS_PILOT_PROFILE = JSON.stringify(syntheticPilotProfile([owner.id], Date.now(), newer, profile.generation + 1));
  profile = readHostedToursPilot(env, readFoundationConfig(env))!;
  await app.admin.query("SELECT public.provision_hosted_tours_pilot_authority($1,$2,$3)", [profile.id, profile.generation, profile.fingerprint]);
  await app.admin.query("SELECT public.provision_hosted_tours_package_scope_grant($1,$2)", [profile.generation, operator.id]);
  await app.admin.query("SELECT public.provision_hosted_tours_matching_grant($1,$2)", [profile.generation, operator.id]);
  await hosted(async () => {
    const target = await matchRequest();
    const { jobId } = await admitMatch(target);
    await app.admin.query("SELECT public.revoke_hosted_tours_pilot_authority($1,$2)", [profile.id, profile.generation]);
    await expect(admitMatch(target)).rejects.toMatchObject({ code: "missing" });
    expect(await workerPass()).toBe(false);
    expect(await jobResult(jobId)).toMatchObject({ status: "suppressed", attempts: 0 });
    expect(await candidateResult(jobId)).toEqual([]);
  });

  for (const table of ["supplier_opportunity", "supplier_quotation", "consumer_package_quotation", "anonymous_offer"]) {
    expect((await app.admin.query(`SELECT 1 FROM ${table} WHERE request_id=ANY($1::uuid[])`, [requests])).rowCount).toBe(0);
  }
  expect((await app.admin.query(`SELECT 1 FROM supplier_notification_intent i JOIN supplier_opportunity o ON o.id=i.opportunity_id
    WHERE o.request_id=ANY($1::uuid[])`, [requests])).rowCount).toBe(0);
  expect(await downstreamCounts()).toEqual(initialDownstream);
});
