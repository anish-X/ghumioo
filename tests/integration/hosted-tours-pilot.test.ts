import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { hostedToursSharingConsent, packageOpportunityPolicy } from "@/features/opportunities/contract";
import { blankDraft, blankService, type RequestDraft } from "@/features/travel-requests/draft";
import { authentication } from "@/server/auth/provider";
import { database } from "@/server/database/connection";
import { readFoundationConfig } from "@/server/database/environment-config";
import { readHostedToursPilot } from "@/server/travel-requests/hosted-tours-pilot";
import { runGeographicMatch } from "@/server/geographic-matching/matcher";
import { changeOpportunityConsent, readOpportunityConsent } from "@/server/opportunities/consent";
import { readPackageOpportunity } from "@/server/opportunities/packages";
import { readPackageComparison } from "@/server/quotations/package-quotations";
import {
  changeReplacementDraft, createTravelRequest, readReplacementDraft, readTravelRequest,
  saveTravelRequest, transitionTravelRequest,
} from "@/server/travel-requests/requests";
import { startFoundation } from "../support/foundation";
import { syntheticHostedToursEnv, syntheticPilotProfile } from "../support/hosted-tours-pilot";
import { fixtureUserId } from "../support/opportunities";

let app: Awaited<ReturnType<typeof startFoundation>>;
let pool: ReturnType<typeof database>;
let anchorRevision: number;
let generation: number;

beforeAll(async () => {
  app = await startFoundation(3292, true);
  for (const [key, value] of Object.entries(app.env)) if (value) vi.stubEnv(key, value);
  // Initialize the real session provider and transaction pool on loopback before evaluating
  // the hosted configuration in-process. The production-shaped URL is never used for I/O.
  pool = database();
  authentication();
  const { rows: [authority] } = await app.admin.query<{ latest: number }>(
    "SELECT COALESCE(max(generation), 0) AS latest FROM public.hosted_tours_pilot_authority",
  );
  generation = authority!.latest;

  for (const key of ["kathmandu", "pokhara"]) {
    await app.admin.query(`UPDATE geographic_place SET retired_at=clock_timestamp(), verification_status='retired'
      WHERE place_key=$1 AND verified_at IS NOT NULL AND retired_at IS NULL`, [key]);
    const { rows: [anchor] } = await app.admin.query<{ revision: number }>(
      `INSERT INTO geographic_place (place_key,revision,locality,latitude,longitude,precision_metres,provenance,
        verification_status,accuracy_basis,verified_at)
       SELECT $1, COALESCE(max(revision),0)+1, 'Synthetic L5.1 locality', 27.5, 85.2, 100,
              'geonames-cc-by-4', 'verified', 'operator_field_verification', clock_timestamp()
        FROM geographic_place WHERE place_key=$1 RETURNING revision`, [key]);
    if (key === "kathmandu") anchorRevision = anchor!.revision;
  }
});

afterAll(async () => {
  await app?.close();
  await pool?.end();
  vi.unstubAllEnvs();
});

async function traveller(verifyPhone = true) {
  const { email, session } = await app.provision(undefined, "Synthetic pilot traveller", {}, { verifyPhone });
  const headers = new Headers(session);
  headers.set("Origin", syntheticHostedToursEnv.BETTER_AUTH_URL);
  headers.set("Host", new URL(syntheticHostedToursEnv.BETTER_AUTH_URL).host);
  return { id: await fixtureUserId(app.admin, email), headers };
}

function pilotEnvironment(ids: string[], overrides: Record<string, string> = {}) {
  return {
    ...syntheticHostedToursEnv,
    GHUMIOO_HOSTED_TOURS_PILOT_ENABLED: "true",
    GHUMIOO_HOSTED_TOURS_PILOT_PROFILE: JSON.stringify(syntheticPilotProfile(ids, Date.now(), anchorRevision, ++generation)),
    ...overrides,
  };
}

async function withEnvironment<T>(env: NodeJS.ProcessEnv, work: () => Promise<T>) {
  const local = process.env;
  try {
    process.env = env;
    expect(database()).toBe(pool);
    return await work();
  } finally {
    process.env = local;
  }
}

async function withApprovedAuthority(
  env: NodeJS.ProcessEnv,
  work: (pilotGeneration: number) => Promise<void>,
) {
  const profile = readHostedToursPilot(env, readFoundationConfig(env));
  if (!profile) throw new Error("Expected an eligible synthetic pilot profile.");
  await app.admin.query("SELECT public.provision_hosted_tours_pilot_authority($1, $2, $3)",
    [profile.id, profile.generation, profile.fingerprint]);
  try {
    await withEnvironment(env, () => work(profile.generation));
  } finally {
    await app.admin.query("SELECT public.revoke_hosted_tours_pilot_authority($1, $2)", [profile.id, profile.generation]);
  }
}

const tourDraft = {
  ...blankDraft(), destination: { known: "pokhara", custom: "" }, startingLocation: { known: "kathmandu", custom: "" },
  duration: 2, adults: 2, budgetMinor: 600_000, notes: "Synthetic private notes",
  services: [{ ...blankService("tours-experiences"), quantity: 2, matchingLocation: { known: "pokhara", custom: "" } }],
  step: 3,
} satisfies RequestDraft;

async function draftFor(headers: Headers, draft: RequestDraft = tourDraft) {
  const id = await createTravelRequest(headers, randomUUID(), {});
  const { revision } = await saveTravelRequest(headers, id, draft, 1);
  return { id, revision };
}

async function consentRows(id: string) {
  return (await app.admin.query(
    "SELECT revision, policy_version, granted_by, granted_at, expires_at FROM travel_opportunity_consent WHERE request_id=$1 ORDER BY revision", [id],
  )).rows;
}

test("hosted submission defaults closed and denies malformed approval or travellers outside the cohort", async () => {
  const owner = await traveller();
  const { id, revision } = await draftFor(owner.headers);
  for (const env of [
    syntheticHostedToursEnv,
    pilotEnvironment([owner.id], { GHUMIOO_HOSTED_TOURS_PILOT_PROFILE: "bad-json" }),
    pilotEnvironment(["synthetic-other-account"]),
    pilotEnvironment([owner.id], { GHUMIOO_REAL_WORLD_MATCHING_TEST: "automatic" }),
  ]) {
    await withEnvironment(env, async () => {
      await expect(transitionTravelRequest(owner.headers, id, "submit", revision, hostedToursSharingConsent))
        .rejects.toMatchObject({ code: "forbidden" });
      expect(await readTravelRequest(owner.headers, id)).toMatchObject({ status: "draft", revision });
    });
  }
  expect(await consentRows(id)).toEqual([]);
});

test("hosted admission enforces live contacts, exact ownership and origin", async () => {
  const [owner, outsider, noMobile] = await Promise.all([traveller(), traveller(), traveller(false)]);
  const owned = await draftFor(owner.headers);
  const mobileDraft = await draftFor(noMobile.headers);
  await withEnvironment(pilotEnvironment([owner.id, outsider.id, noMobile.id]), async () => {
    await expect(transitionTravelRequest(outsider.headers, owned.id, "submit", owned.revision, hostedToursSharingConsent))
      .rejects.toMatchObject({ code: "missing" });
    const wrongOrigin = new Headers(owner.headers);
    wrongOrigin.set("Origin", "https://synthetic.invalid");
    await expect(transitionTravelRequest(wrongOrigin, owned.id, "submit", owned.revision, hostedToursSharingConsent))
      .rejects.toMatchObject({ code: "forbidden" });
    await expect(transitionTravelRequest(noMobile.headers, mobileDraft.id, "submit", mobileDraft.revision, hostedToursSharingConsent))
      .rejects.toMatchObject({ code: "contact_verification_required" });
    await app.admin.query('UPDATE "user" SET "emailVerified"=false WHERE id=$1', [owner.id]);
    await expect(transitionTravelRequest(owner.headers, owned.id, "submit", owned.revision, hostedToursSharingConsent))
      .rejects.toMatchObject({ code: "unauthenticated" });
  });
  expect(await consentRows(owned.id)).toEqual([]);
  expect(await consentRows(mobileDraft.id)).toEqual([]);
});

test("hosted admission denies independent services, unknown or out-of-scope starts, wrong anchor revisions and stale consent", async () => {
  const owner = await traveller();
  const independent = await draftFor(owner.headers, { ...tourDraft, services: [blankService("hotels-stays")] });
  const custom = await draftFor(owner.headers, { ...tourDraft, startingLocation: { known: "", custom: "Synthetic roadside" } });
  const outside = await draftFor(owner.headers, { ...tourDraft, startingLocation: { known: "pokhara", custom: "" } });
  const inScope = await draftFor(owner.headers);
  await withEnvironment(pilotEnvironment([owner.id]), async () => {
    for (const { id, revision } of [independent, custom, outside]) {
      await expect(transitionTravelRequest(owner.headers, id, "submit", revision, hostedToursSharingConsent))
        .rejects.toMatchObject({ code: "invalid" });
      expect(await consentRows(id)).toEqual([]);
    }
    await expect(transitionTravelRequest(owner.headers, inScope.id, "submit", inScope.revision - 1, hostedToursSharingConsent))
      .rejects.toMatchObject({ code: "conflict" });
    await expect(transitionTravelRequest(owner.headers, inScope.id, "submit", inScope.revision))
      .rejects.toMatchObject({ code: "invalid" });
  });
  await withEnvironment(pilotEnvironment([owner.id], {
    GHUMIOO_HOSTED_TOURS_PILOT_PROFILE: JSON.stringify(syntheticPilotProfile([owner.id], Date.now(), anchorRevision + 1)),
  }), async () => {
    await expect(transitionTravelRequest(owner.headers, inScope.id, "submit", inScope.revision, hostedToursSharingConsent))
      .rejects.toMatchObject({ code: "invalid", message: expect.stringContaining("outside the pilot area") });
  });
  expect(await consentRows(inScope.id)).toEqual([]);
});

test("an admitted package and its replacement bind fresh consent atomically and create no downstream work", async () => {
  const [owner, other] = await Promise.all([traveller(), traveller()]);
  const draft = { ...tourDraft, services: [...tourDraft.services, {
    ...blankService("hotels-stays"), matchingLocation: { known: "pokhara", custom: "" },
  }] };
  const { id, revision } = await draftFor(owner.headers, draft);
  await withApprovedAuthority(pilotEnvironment([owner.id, other.id]), async pilotGeneration => {
    const submit = () => transitionTravelRequest(owner.headers, id, "submit", revision, hostedToursSharingConsent);
    expect(await Promise.all([submit(), submit()])).toEqual([id, id]);
    expect(await readTravelRequest(owner.headers, id)).toMatchObject({ status: "submitted", revision, canReplace: true });
    const initialConsent = await consentRows(id);
    expect(initialConsent).toEqual([expect.objectContaining({ revision, policy_version: packageOpportunityPolicy, granted_by: owner.id })]);

    await expect(changeReplacementDraft(other.headers, id, { intent: "start", base: revision }))
      .rejects.toMatchObject({ code: "missing" });
    await changeReplacementDraft(owner.headers, id, { intent: "start", base: revision });
    const replacement = await readReplacementDraft(owner.headers, id);
    const newer = await saveTravelRequest(owner.headers, id, { ...draft, notes: "Updated private note" }, replacement.revision, revision);
    expect(await readTravelRequest(owner.headers, id)).toMatchObject({ status: "submitted", revision, replacementRevision: newer.revision });
    expect(await consentRows(id)).toEqual(initialConsent);

    const command = { intent: "submit", base: revision, draft: newer.revision };
    await expect(changeReplacementDraft(other.headers, id, command, hostedToursSharingConsent))
      .rejects.toMatchObject({ code: "missing" });
    await expect(changeReplacementDraft(owner.headers, id, { ...command, draft: replacement.revision }, hostedToursSharingConsent))
      .rejects.toMatchObject({ code: "conflict" });
    await expect(changeReplacementDraft(owner.headers, id, command))
      .rejects.toMatchObject({ code: "invalid" });
    expect(await consentRows(id)).toEqual(initialConsent);

    await changeReplacementDraft(owner.headers, id, command, hostedToursSharingConsent);
    const current = await readTravelRequest(owner.headers, id);
    expect(current).toMatchObject({ status: "submitted", revision: newer.revision, replacementRevision: null });
    expect(current.draft.services.map(line => line.category)).toEqual(["tours-experiences", "hotels-stays"]);
    const consents = await consentRows(id);
    expect(consents).toEqual([...initialConsent,
      expect.objectContaining({ revision: newer.revision, policy_version: packageOpportunityPolicy, granted_by: owner.id }),
    ]);
    expect(+consents[1].granted_at).toBeGreaterThan(+consents[0].granted_at);
    await expect(submit()).rejects.toMatchObject({ code: "conflict" });

    const { rows } = await app.admin.query(
      "SELECT metadata FROM audit_event WHERE resource_id=$1 AND action='opportunity_consent.granted' ORDER BY id", [id],
    );
    expect(rows.map(row => row.metadata)).toEqual([revision, newer.revision].map(revision => ({
      revision, policy: packageOpportunityPolicy, pilotProfileId: "synthetic-l51", pilotGeneration,
      anchorKey: "kathmandu", anchorRevision, sharingConsent: hostedToursSharingConsent,
    })));
    await expect(readOpportunityConsent(owner.headers, id))
      .resolves.toMatchObject({ revision: newer.revision, status: "granted", policy: packageOpportunityPolicy });
    await expect(readPackageOpportunity(other.headers, randomUUID(), randomUUID())).rejects.toMatchObject({ code: "missing" });
    await expect(readPackageComparison(owner.headers, id)).rejects.toMatchObject({ code: "missing" });
    expect(await runGeographicMatch()).toBe(false);
  });

  for (const table of ["consumer_package_scope", "geographic_match_job", "supplier_opportunity", "consumer_package_quotation"]) {
    const result = await app.admin.query(`SELECT 1 FROM ${table} WHERE request_id=$1`, [id]);
    expect(result.rowCount).toBe(0);
  }
});

test("a failed hosted audit rolls back the submitted revision and its consent", async () => {
  const owner = await traveller();
  const { id, revision } = await draftFor(owner.headers);
  // Restrict the fault to this synthetic request.
  await app.admin.query(`ALTER TABLE audit_event ADD CONSTRAINT l51_reject_pilot_audit
    CHECK (resource_id <> '${id}' OR action <> 'opportunity_consent.granted') NOT VALID`);
  try {
    await withApprovedAuthority(pilotEnvironment([owner.id]), async () => {
      await expect(transitionTravelRequest(owner.headers, id, "submit", revision, hostedToursSharingConsent))
        .rejects.toMatchObject({ code: "23514" });
      expect(await readTravelRequest(owner.headers, id)).toMatchObject({ status: "draft", revision });
      expect(await consentRows(id)).toEqual([]);
    });
  } finally {
    await app.admin.query("ALTER TABLE audit_event DROP CONSTRAINT l51_reject_pilot_audit");
  }
});

test("L5.4 withdrawal stays available under revoked admission and fresh replacement requires renewed authority", async () => {
  const [owner, other] = await Promise.all([traveller(), traveller()]);
  const { id, revision } = await draftFor(owner.headers);
  const withdraw = { id, revision, policy: packageOpportunityPolicy, decision: "withdraw" };
  const approved = pilotEnvironment([owner.id]);
  let replacementRevision: number | undefined;
  await withApprovedAuthority(approved, async pilotGeneration => {
    await transitionTravelRequest(owner.headers, id, "submit", revision, hostedToursSharingConsent);
    await changeReplacementDraft(owner.headers, id, { intent: "start", base: revision });
    replacementRevision = (await readReplacementDraft(owner.headers, id)).revision;

    await app.admin.query("SELECT public.revoke_hosted_tours_pilot_authority($1,$2)", ["synthetic-l51", pilotGeneration]);
    await app.admin.query(`UPDATE user_contact SET phone_verified_at=NULL,
      phone_verification_generation=phone_verification_generation+1 WHERE user_id=$1`, [owner.id]);
    await expect(changeOpportunityConsent(other.headers, withdraw)).rejects.toMatchObject({ code: "missing" });
    await expect(changeOpportunityConsent(owner.headers, { ...withdraw, policy: "travel-opportunity-test-v1" }))
      .rejects.toMatchObject({ code: "conflict" });
    await app.admin.query(`ALTER TABLE audit_event ADD CONSTRAINT l54_reject_withdraw_audit
      CHECK (resource_id <> '${id}' OR action <> 'opportunity_consent.withdrawn') NOT VALID`);
    try {
      await expect(changeOpportunityConsent(owner.headers, withdraw)).rejects.toMatchObject({ code: "23514" });
      expect(await readOpportunityConsent(owner.headers, id)).toMatchObject({ status: "granted" });
    } finally {
      await app.admin.query("ALTER TABLE audit_event DROP CONSTRAINT l54_reject_withdraw_audit");
    }

    await Promise.all([changeOpportunityConsent(owner.headers, withdraw), changeOpportunityConsent(owner.headers, withdraw)]);
    expect(await readOpportunityConsent(owner.headers, id)).toMatchObject({ revision, status: "withdrawn" });
    expect(await readTravelRequest(owner.headers, id)).toMatchObject({ status: "submitted", revision, replacementRevision });
    expect(await readReplacementDraft(owner.headers, id)).toMatchObject({ baseSharingWithdrawn: true, revision: replacementRevision });
    await expect(changeOpportunityConsent(owner.headers, { ...withdraw, decision: "agree" }))
      .rejects.toMatchObject({ code: "forbidden" });
    await app.admin.query(`UPDATE user_contact SET phone_verified_at=clock_timestamp(),
      phone_verification_generation=phone_verification_generation+1 WHERE user_id=$1`, [owner.id]);
    await expect(changeReplacementDraft(owner.headers, id, {
      intent: "submit", base: revision, draft: replacementRevision, baseSharingWithdrawn: true,
    }, hostedToursSharingConsent)).rejects.toMatchObject({ code: "forbidden" });
  });
  const { rows: audits } = await app.admin.query(
    `SELECT a.actor_id,a.metadata,(a.metadata->>'withdrawnAt')::timestamptz=c.withdrawn_at AS "sameInstant"
      FROM audit_event a JOIN travel_opportunity_consent c ON c.request_id::text=a.resource_id
      WHERE a.resource_id=$1 AND a.action='opportunity_consent.withdrawn'`, [id],
  );
  expect(audits).toEqual([expect.objectContaining({
    actor_id: owner.id, sameInstant: true,
    metadata: { revision, policy: packageOpportunityPolicy, withdrawnAt: expect.any(String) },
  })]);

  await withApprovedAuthority(pilotEnvironment([owner.id]), async () => {
    const staleForm = { intent: "submit", base: revision, draft: replacementRevision };
    await expect(changeReplacementDraft(owner.headers, id, staleForm, hostedToursSharingConsent))
      .rejects.toMatchObject({ code: "conflict" });
    await expect(changeReplacementDraft(owner.headers, id, { ...staleForm, baseSharingWithdrawn: true }))
      .rejects.toMatchObject({ code: "invalid" });
    await changeReplacementDraft(owner.headers, id, { ...staleForm, baseSharingWithdrawn: true }, hostedToursSharingConsent);
    await expect(changeOpportunityConsent(owner.headers, withdraw)).rejects.toMatchObject({ code: "conflict" });
    expect(await readOpportunityConsent(owner.headers, id)).toMatchObject({ revision: replacementRevision, status: "granted" });
  });
  expect((await app.admin.query("SELECT revision, withdrawn_at IS NOT NULL AS withdrawn FROM travel_opportunity_consent WHERE request_id=$1 ORDER BY revision", [id])).rows)
    .toEqual([{ revision, withdrawn: true }, { revision: replacementRevision, withdrawn: false }]);
});

test.each(["withdrawal", "replacement"] as const)(
  "L5.4 a stale competing action is rejected when %s acquires the request lock first",
  async (first) => {
    const owner = await traveller();
    const { id, revision } = await draftFor(owner.headers);
    await withApprovedAuthority(pilotEnvironment([owner.id]), async () => {
      await transitionTravelRequest(owner.headers, id, "submit", revision, hostedToursSharingConsent);
      await changeReplacementDraft(owner.headers, id, { intent: "start", base: revision });
      const replacement = await readReplacementDraft(owner.headers, id);
      const withdraw = () => changeOpportunityConsent(owner.headers, {
        id, revision, policy: packageOpportunityPolicy, decision: "withdraw",
      });
      const submitReplacement = () => changeReplacementDraft(owner.headers, id, {
        intent: "submit", base: revision, draft: replacement.revision,
      }, hostedToursSharingConsent);
      const [earlier, later] = first === "withdrawal" ? [withdraw, submitReplacement] : [submitReplacement, withdraw];
      const outcome = (work: () => Promise<void>) => work().then(() => "committed", error => error);

      const barrier = await app.admin.connect();
      let firstOutcome: Promise<unknown> | undefined;
      let secondOutcome: Promise<unknown> | undefined;
      try {
        await barrier.query("BEGIN; LOCK TABLE audit_event IN SHARE MODE");
        const { rows: [backend] } = await barrier.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");
        firstOutcome = outcome(earlier);
        let firstPid: number | undefined;
        await expect.poll(async () => {
          const { rows: [blocked] } = await app.admin.query<{ pid: number }>(
            "SELECT pid FROM pg_stat_activity WHERE datname=current_database() AND $1=ANY(pg_blocking_pids(pid))", [backend!.pid],
          );
          firstPid = blocked?.pid;
          return firstPid;
        }, { timeout: 3_000 }).toBeTypeOf("number");
        secondOutcome = outcome(later);
        await expect.poll(async () => (await app.admin.query(
          "SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND $1=ANY(pg_blocking_pids(pid))", [firstPid],
        )).rowCount, { timeout: 3_000 }).toBeGreaterThan(0);
        await barrier.query("COMMIT");
      } finally {
        await barrier.query("ROLLBACK");
        barrier.release();
      }
      expect(await firstOutcome).toBe("committed");
      expect(await secondOutcome).toMatchObject({ code: "conflict" });
      if (first === "withdrawal") {
        expect(await readTravelRequest(owner.headers, id))
          .toMatchObject({ status: "submitted", revision, replacementRevision: replacement.revision });
        expect(await readOpportunityConsent(owner.headers, id)).toMatchObject({ revision, status: "withdrawn" });
      } else {
        expect(await readTravelRequest(owner.headers, id))
          .toMatchObject({ status: "submitted", revision: replacement.revision, replacementRevision: null });
        expect(await readOpportunityConsent(owner.headers, id)).toMatchObject({ revision: replacement.revision, status: "granted" });
        expect((await app.admin.query(
          "SELECT 1 FROM travel_opportunity_consent WHERE request_id=$1 AND withdrawn_at IS NOT NULL", [id],
        )).rowCount).toBe(0);
      }
    });
  },
);
