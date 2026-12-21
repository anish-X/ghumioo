import { randomUUID } from "node:crypto";
import { escapeIdentifier } from "pg";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { hostedToursSharingConsent, packageOpportunityPolicy } from "@/features/opportunities/contract";
import { blankDraft, blankService, type RequestDraft } from "@/features/travel-requests/draft";
import { authentication } from "@/server/auth/provider";
import { database } from "@/server/database/connection";
import { readFoundationConfig } from "@/server/database/environment-config";
import { qualifyHostedToursGeography } from "@/server/geographic-matching/hosted-tours";
import { reviewReferencePlace, reviewSupplierBranch } from "@/server/geographic-matching/locations";
import { runGeographicMatch } from "@/server/geographic-matching/matcher";
import { leaseMarketplaceDelivery } from "@/server/geographic-matching/notices";
import { createStage1SimulatedAdapters } from "@/server/notifications/adapters";
import { SimulatedResendEmailAdapter } from "@/server/notifications/adapters/simulated-resend";
import { SimulatedSparrowSmsAdapter } from "@/server/notifications/adapters/simulated-sparrow-sms";
import { runNotificationWorkerPass } from "@/server/notifications/worker";
import { changeOpportunityConsent } from "@/server/opportunities/consent";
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
    (await app.admin.query<{ count: number }>(`SELECT count(*)::int AS count FROM ${table}`)).rows[0]!.count));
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
    GHUMIOO_HOSTED_TOURS_GEOGRAPHY_ENABLED: "true", GHUMIOO_HOSTED_OPERATOR_TOTP: "true", OPERATOR_TOTP_KEYS: app.env.OPERATOR_TOTP_KEYS };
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
});

test("unverification, same-revision re-verification, reference replacement and pilot revocation deny", async () => {
  await hosted(async () => { expect(await qualify()).toMatchObject({ eligible: true }); });
  await app.admin.query("SELECT public.revoke_hosted_tours_pilot_authority($1,$2)", [profile.id, profile.generation]);
  await hosted(async () => { await expect(qualify()).rejects.toMatchObject({ code: "forbidden" }); });
  env.GHUMIOO_HOSTED_TOURS_PILOT_PROFILE = JSON.stringify(syntheticPilotProfile([owner.id], Date.now(), anchorRevision, profile.generation + 1));
  profile = readHostedToursPilot(env, readFoundationConfig(env))!;
  await app.admin.query("SELECT public.provision_hosted_tours_pilot_authority($1,$2,$3)", [profile.id, profile.generation, profile.fingerprint]);
  // Advance the synthetic account's elapsed submission window between generation rehearsals.
  await app.admin.query("UPDATE account_operation_limit SET window_start=clock_timestamp()-interval '1 minute' WHERE (user_id,operation)=($1,'travel_request_submit')", [owner.id]);
  await hosted(async () => {
    // A newly active generation with the same location cannot reauthorize an older admission.
    await expect(qualify()).rejects.toMatchObject({ code: "missing" });
    submitted = await makeDraft(owner);
    await transitionTravelRequest(headers(owner), submitted.requestId, "submit", submitted.revision, hostedToursSharingConsent);
    expect(await qualify()).toMatchObject({ eligible: true });
  });
  await app.admin.query("UPDATE geographic_place SET reviewed_by=NULL WHERE (place_key,revision)=('kathmandu',$1)", [anchorRevision]);
  await hosted(async () => { await expect(qualify()).rejects.toMatchObject({ code: "missing" }); });
  await app.admin.query("UPDATE geographic_place SET reviewed_by=$2 WHERE (place_key,revision)=('kathmandu',$1)", [anchorRevision, reviewer.id]);
  await reviewReferencePlace(headers(reviewer, app.baseURL), { placeKey: "kathmandu", revision: anchorRevision, decision: "reject", notes: "Synthetic verification lapsed" });
  await hosted(async () => { await expect(qualify()).rejects.toMatchObject({ code: "missing" }); });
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

  for (const table of ["geographic_match_job", "supplier_opportunity", "supplier_quotation", "consumer_package_quotation", "anonymous_offer"]) {
    expect((await app.admin.query(`SELECT 1 FROM ${table} WHERE request_id=ANY($1::uuid[])`, [requests])).rowCount).toBe(0);
  }
  expect((await app.admin.query(`SELECT 1 FROM supplier_notification_intent i JOIN supplier_opportunity o ON o.id=i.opportunity_id
    WHERE o.request_id=ANY($1::uuid[])`, [requests])).rowCount).toBe(0);
  expect(await downstreamCounts()).toEqual(initialDownstream);
});
