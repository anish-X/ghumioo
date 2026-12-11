import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import type { ConsumerQuotationCategory } from "@/config/category-capabilities";
import type { DestinationId } from "@/config/destinations";
import { geodesicMetres } from "@/features/geographic-matching/geodesic";
import {
  realWorldPackageMatchingPolicy,
  realWorldServiceMatchingPolicy,
} from "@/features/geographic-matching/policy";
import { packageOpportunityPolicy, serviceOpportunityPolicy, type OpportunityCategory } from "@/features/opportunities/contract";
import { comparisonTerms } from "@/features/quotations/customer-comparison";
import type { ServiceAttributes } from "@/features/service-scope/contract";
import { blankDraft, blankService, type RequestDraft } from "@/features/travel-requests/draft";
import * as dbConnection from "@/server/database/connection";
import {
  reviewSupplierBranch,
  saveSupplierBranchDraft,
  submitSupplierBranch,
} from "@/server/geographic-matching/locations";
import { runGeographicMatch } from "@/server/geographic-matching/matcher";
import { leaseMarketplaceDelivery } from "@/server/geographic-matching/notices";
import { realWorldMatchingMode } from "@/server/geographic-matching/policy";
import { retryGeographicMatch } from "@/server/geographic-matching/workspaces";
import { changeOpportunityConsent } from "@/server/opportunities/consent";
import { readPackageOpportunity } from "@/server/opportunities/packages";
import { readSupplierActivity, readSupplierOpportunity } from "@/server/opportunities/supplier";
import { changeConsumerOffer, chooseConsumerOffer } from "@/server/quotations/acceptance";
import { readCustomerComparison } from "@/server/quotations/customer-comparison";
import { writeCustomerPackageDecision, respondToPackageAvailability } from "@/server/quotations/package-acceptance";
import { readPackageComparison, readPackageQuotation, writePackageQuotation } from "@/server/quotations/package-quotations";
import { readQuotation, writeQuotation } from "@/server/quotations/quotations";
import { createTravelRequest, readTravelRequest, saveTravelRequest, transitionTravelRequest } from "@/server/travel-requests/requests";
import { startFoundation } from "../support/foundation";
import { approveFixtureSupplier, fixtureUserId } from "../support/opportunities";

type Actor = Awaited<ReturnType<typeof identity>>;
type RealSupplier = { actor: Actor; organizationId: string };

let app: Awaited<ReturnType<typeof startFoundation>>;
let operator: Actor;
let fixtureOnlyOperator: Actor;
let conflictedOperator: Actor;
let outsider: Actor;

const KATHMANDU = { lat: 27.70169, lon: 85.3206 };
const POKHARA = { lat: 28.26689, lon: 83.96851 };
const BHAKTAPUR = { lat: 27.67102, lon: 85.42982 };

const createdOrgs: string[] = [];

const independentCombinations: ConsumerQuotationCategory[][] = [
  ["hotels-stays"],
  ["transport"],
  ["bus-rentals"],
  ["hotels-stays", "transport"],
  ["hotels-stays", "bus-rentals"],
  ["transport", "bus-rentals"],
  ["hotels-stays", "transport", "bus-rentals"],
];

const packageCombinations: ConsumerQuotationCategory[][] = [
  ["tours-experiences"],
  ["tours-experiences", "hotels-stays"],
  ["tours-experiences", "transport"],
  ["tours-experiences", "bus-rentals"],
  ["tours-experiences", "hotels-stays", "transport"],
  ["tours-experiences", "hotels-stays", "bus-rentals"],
  ["tours-experiences", "transport", "bus-rentals"],
  ["tours-experiences", "hotels-stays", "transport", "bus-rentals"],
];

async function identity(name: string) {
  const actor = await app.provision(undefined, name);
  return { ...actor, id: await fixtureUserId(app.admin, actor.email) };
}

function mut(actor: Actor) {
  const headers = new Headers(actor.session);
  headers.set("Origin", app.baseURL);
  headers.set("Host", new URL(app.baseURL).host);
  return headers;
}

async function grantWebAuthnAssurance(userId: string, verifiedSecondsAgo: number) {
  const { rows: [session] } = await app.admin.query<{ id: string }>(
    `SELECT id FROM "session" WHERE "userId" = $1 ORDER BY "createdAt" DESC LIMIT 1`,
    [userId],
  );
  const { rows: [grant] } = await app.admin.query<{ grant_id: string; gen: number }>(
    `SELECT p.grant_id, u.decision_auth_generation AS gen
       FROM platform_administrator p JOIN "user" u ON u.id = p.user_id
      WHERE p.user_id = $1`,
    [userId],
  );
  const { rows: [cred] } = await app.admin.query<{ id: string }>(
    `INSERT INTO operator_credential (credential_id, user_id, grant_id, public_key, signature_counter, device_type, backed_up)
     VALUES ($1, $2, $3, $4, 1, 'singleDevice', false)
     ON CONFLICT (credential_id) DO UPDATE SET signature_counter = operator_credential.signature_counter + 1
     RETURNING id`,
    [`real-match-cred-${userId}-${randomUUID().slice(0, 8)}`, userId, grant!.grant_id, Buffer.from("test-key")],
  );
  await app.admin.query(`DELETE FROM operator_assurance WHERE session_id = $1`, [session!.id]);
  await app.admin.query(
    `INSERT INTO operator_assurance (session_id, user_id, grant_id, auth_generation, credential_id, verified_at, expires_at)
     SELECT $1, $2, $3, $4, $5, v, v + interval '25 minutes'
       FROM (SELECT clock_timestamp() - make_interval(secs => $6) AS v) t`,
    [session!.id, userId, grant!.grant_id, grant!.gen, cred!.id, verifiedSecondsAgo],
  );
}

async function upsertRealWorldPlace(input: {
  placeKey: string;
  revision: number;
  locality: string;
  district: string;
  province: string;
  lat: number;
  lon: number;
  verified?: boolean;
  retired?: boolean;
  isBroadCentroid?: boolean;
  verificationStatus?: string;
  provenance?: string;
}) {
  const verified = input.verified ?? true;
  const prov = input.provenance ?? "geonames-cc-by-4";
  const status = input.verificationStatus ?? (verified ? "verified" : "imported");
  const accuracyBasis = prov === "reviewed-synthetic-fixture"
    ? "synthetic_fixture"
    : verified
      ? "operator_field_verification"
      : "unknown";
  await app.admin.query(
    `INSERT INTO geographic_place
       (place_key, revision, locality, province, district, latitude, longitude, precision_metres,
        provenance, verification_status, is_broad_centroid, accuracy_basis, verified_at, retired_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
             CASE WHEN $13 THEN clock_timestamp() - interval '1 hour' ELSE NULL END,
             CASE WHEN $14 THEN clock_timestamp() - interval '30 minutes' ELSE NULL END)
     ON CONFLICT (place_key, revision) DO NOTHING`,
    [
      input.placeKey,
      input.revision,
      input.locality,
      input.province,
      input.district,
      input.lat,
      input.lon,
      verified ? 25 : null,
      prov,
      status,
      input.isBroadCentroid ?? false,
      accuracyBasis,
      verified,
      input.retired ?? false,
    ],
  );
}

async function createRealSupplier(
  name: string,
  profiles: Array<{ category: OpportunityCategory; destinations: DestinationId[]; attributes?: ServiceAttributes }>,
  options?: { organizationId?: string; packageCategories?: ConsumerQuotationCategory[]; actor?: Actor },
): Promise<RealSupplier> {
  const actor = options?.actor ?? (await identity(name));
  const organizationId = await approveFixtureSupplier(app.admin, actor.id, name, profiles, {
    organizationId: options?.organizationId,
  });
  createdOrgs.push(organizationId);
  if (options?.packageCategories?.length) {
    await app.admin.query(
      `INSERT INTO consumer_package_provider
         (organization_id, application_id, application_revision, categories, approved_by, approved_at)
       SELECT $1, id, revision, $2, $3, clock_timestamp() - interval '10 minutes'
         FROM supplier_application WHERE organization_id = $1`,
      [organizationId, options.packageCategories, operator.id],
    );
  }
  return { actor, organizationId };
}

async function addApprovedRealBranch(input: {
  supplier: RealSupplier;
  placeKey: string;
  placeRevision: number;
  lat: number;
  lon: number;
  branchName?: string;
  coverage: Array<{
    category: OpportunityCategory;
    localityKeys: string[];
    unitCapacity?: number | null;
    partyCapacity?: number | null;
    capabilities?: string[];
  }>;
}) {
  // Insert as submitted first so scope rows are attached BEFORE approval (enforced by protect_supplier_operating_scope_state).
  const { rows: [branch] } = await app.admin.query<{ id: string; branch_id: string }>(
    `INSERT INTO supplier_operating_location
       (organization_id, revision, place_key, place_revision, branch_name, business_address,
        latitude, longitude, coordinate_precision_metres, coordinate_source, location_provenance,
        status, submitted_by, submitted_at, created_by)
     VALUES ($1, 1, $2, $3, $4, 'Reviewed Nepal business office', $5, $6, 15, 'map_selection',
             'supplier-submitted-reviewed', 'submitted', $7, clock_timestamp() - interval '15 minutes', $7)
     RETURNING id, branch_id`,
    [
      input.supplier.organizationId,
      input.placeKey,
      input.placeRevision,
      input.branchName ?? "Main Branch",
      input.lat,
      input.lon,
      input.supplier.actor.id,
    ],
  );
  for (const scope of input.coverage) {
    await app.admin.query(
      `INSERT INTO supplier_operating_scope
         (location_id, category_id, locality_keys, unit_capacity, party_capacity, capabilities, approved_at)
       VALUES ($1, $2, $3, $4, $5, $6, clock_timestamp() - interval '10 minutes')`,
      [
        branch!.id,
        scope.category,
        scope.localityKeys,
        scope.unitCapacity ?? 10,
        scope.partyCapacity ?? 30,
        scope.capabilities ?? [],
      ],
    );
  }
  await app.admin.query(
    `UPDATE supplier_operating_location
        SET status = 'approved',
            approved_at = clock_timestamp() - interval '10 minutes',
            reviewed_by = $2,
            reviewed_at = clock_timestamp() - interval '10 minutes'
      WHERE id = $1`,
    [branch!.id, operator.id],
  );
  return branch!;
}

function buildDraft(
  categories: ConsumerQuotationCategory[],
  options?: {
    start?: { known: string; custom: string };
    destination?: { known: string; custom: string };
    serviceLocations?: Partial<Record<ConsumerQuotationCategory, { known: string; custom: string }>>;
    exact?: boolean;
    flexibleTour?: boolean;
    quantity?: number;
  },
): RequestDraft {
  const base = blankDraft();
  const exact = options?.exact ?? true;
  return {
    ...base,
    destination: options?.destination ?? { known: "pokhara", custom: "" },
    startingLocation: options?.start ?? { known: "kathmandu", custom: "" },
    dateMode: exact ? "exact" : "flexible",
    departure: exact ? "2099-08-10" : "",
    departureTime: exact ? "08:00" : "",
    returnDate: exact ? "2099-08-13" : "",
    duration: exact ? null : 4,
    adults: 2,
    children: 1,
    budgetMinor: 500_000,
    pickup: "Private Street 9800000001",
    dropoff: "Private Dropoff 9800000002",
    notes: "Call me at 9841000000 or private.customer@example.com",
    services: categories.map((category) => {
      const defaultLoc =
        category === "hotels-stays" || category === "tours-experiences"
          ? { known: "pokhara", custom: "" }
          : { known: "kathmandu", custom: "" };
      const loc = options?.serviceLocations?.[category] ?? defaultLoc;
      const service = blankService(category);
      const quantity = category === "tours-experiences" ? 3 : options?.quantity ?? 1;
      const schedule =
        category === "hotels-stays"
          ? { dates: { mode: "exact" as const, start: "2099-08-11", end: "2099-08-13", time: "" }, party: { adults: 2, children: 1 } }
          : category === "tours-experiences" && options?.flexibleTour
            ? { dates: { mode: "flexible" as const, durationDays: 2 } }
            : { dates: { mode: "exact" as const, start: "2099-08-10", end: "", time: "08:30" } };
      return {
        ...service,
        quantity,
        matchingLocation: loc,
        locations:
          category === "transport" || category === "bus-rentals"
            ? [{ known: "pokhara", custom: "" }]
            : undefined,
        schedule,
        attributes: category === "hotels-stays" ? { facilities: ["Breakfast"] } : ({} as ServiceAttributes),
      };
    }),
    step: 4,
  };
}

async function createAndSubmitRequest(customer: Actor, draft: RequestDraft) {
  const id = await createTravelRequest(mut(customer), randomUUID(), {});
  const saved = await saveTravelRequest(mut(customer), id, draft, 1);
  await transitionTravelRequest(mut(customer), id, "submit", saved.revision);
  return { id, revision: saved.revision };
}

async function drainRequestJobs(requestId: string) {
  await app.admin.query(
    `UPDATE geographic_match_job
        SET next_attempt_at = clock_timestamp() + interval '1 hour'
      WHERE status IN ('queued', 'matching') AND request_id <> $1`,
    [requestId],
  );
  await app.admin.query(
    `UPDATE geographic_match_job
        SET next_attempt_at = clock_timestamp() - interval '1 second'
      WHERE status IN ('queued', 'matching') AND request_id = $1`,
    [requestId],
  );
  for (let i = 0; i < 60; i++) {
    await runGeographicMatch();
    const { rows: [state] } = await app.admin.query<{ pending: number; total: number }>(
      `SELECT count(*) FILTER (WHERE status IN ('queued','matching'))::int AS pending,
              count(*)::int AS total
         FROM geographic_match_job WHERE request_id = $1`,
      [requestId],
    );
    if (state && state.total > 0 && state.pending === 0) return;
  }
  throw new Error(`Matching jobs for request ${requestId} did not finish.`);
}

async function waitForBlockedBy(blockerPid: number, timeoutMs = 4000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const { rowCount } = await app.admin.query(
      `SELECT 1 FROM pg_stat_activity
        WHERE datname = current_database()
          AND $1 = ANY(pg_blocking_pids(pid))`,
      [blockerPid],
    );
    if (rowCount) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error(`Timed out waiting for overlapping transaction blocked by PID ${blockerPid}`);
}

async function backendPid(client: { query: typeof app.admin.query }) {
  const { rows: [row] } = await client.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");
  return row!.pid;
}

let ktmRevision = 1;
let pkrRevision = 1;
const createdPlaces: Array<{ key: string; revision: number }> = [];
const temporarilyRetiredPlaces: Array<{ key: string; revision: number }> = [];

beforeAll(async () => {
  app = await startFoundation(3219, true, true, false, true, true, {
    hostname: "localhost",
    platformFixtures: false,
  });
  for (const [key, value] of Object.entries(app.env)) if (value) vi.stubEnv(key, value);
  vi.stubEnv("GHUMIOO_TEST_PLATFORM_FIXTURES", "false");
  vi.stubEnv("GHUMIOO_REAL_WORLD_MATCHING_TEST", "automatic");
  vi.stubEnv("GHUMIOO_GEO_BATCH_SIZE", "2");

  [operator, fixtureOnlyOperator, conflictedOperator, outsider] = await Promise.all([
    identity("Real World Geo Operator"),
    identity("Fixture Only Geo Operator"),
    identity("Conflicted Geo Operator"),
    identity("Outsider User"),
  ]);

  for (const op of [operator, fixtureOnlyOperator, conflictedOperator]) {
    await app.admin.query(`INSERT INTO platform_administrator (user_id) VALUES ($1) ON CONFLICT DO NOTHING`, [op.id]);
  }
  for (const op of [operator, conflictedOperator]) {
    await app.admin.query(
      `INSERT INTO geographic_location_operator (user_id, auth_generation)
       SELECT id, decision_auth_generation FROM "user" WHERE id = $1
       ON CONFLICT (user_id) DO UPDATE SET auth_generation = excluded.auth_generation`,
      [op.id],
    );
  }
  await app.admin.query(
    `INSERT INTO geographic_fixture_operator (user_id, auth_generation)
     SELECT id, decision_auth_generation FROM "user" WHERE id = $1
     ON CONFLICT (user_id) DO UPDATE SET auth_generation = excluded.auth_generation`,
    [fixtureOnlyOperator.id],
  );

  // Pick free real-world revisions cleanly even if shared test DB already has active synthetic rev 1.
  const nextRev = async (key: string) => {
    const { rows: prevActive } = await app.admin.query<{ place_key: string; revision: number }>(
      `UPDATE geographic_place
          SET retired_at = GREATEST(clock_timestamp(), coalesce(verified_at, clock_timestamp()))
        WHERE place_key = $1 AND verified_at IS NOT NULL AND retired_at IS NULL
        RETURNING place_key, revision`,
      [key],
    );
    for (const row of prevActive) {
      temporarilyRetiredPlaces.push({ key: row.place_key, revision: row.revision });
    }
    const { rows: [r] } = await app.admin.query<{ next: number }>(
      `SELECT GREATEST(coalesce(max(revision), 0) + 1, 2)::int AS next FROM geographic_place WHERE place_key = $1`,
      [key],
    );
    createdPlaces.push({ key, revision: r!.next });
    return r!.next;
  };
  ktmRevision = await nextRev("kathmandu");
  pkrRevision = await nextRev("pokhara");

  await upsertRealWorldPlace({
    placeKey: "kathmandu",
    revision: ktmRevision,
    locality: "Kathmandu",
    district: "Kathmandu",
    province: "Bagmati",
    lat: KATHMANDU.lat,
    lon: KATHMANDU.lon,
  });
  await upsertRealWorldPlace({
    placeKey: "pokhara",
    revision: pkrRevision,
    locality: "Pokhara",
    district: "Kaski",
    province: "Gandaki",
    lat: POKHARA.lat,
    lon: POKHARA.lon,
  });
  // Unverified, broad-centroid, uncertain, retired, and synthetic-only places for negative anchor tests.
  await upsertRealWorldPlace({
    placeKey: "bhaktapur",
    revision: await nextRev("bhaktapur"),
    locality: "Bhaktapur",
    district: "Bhaktapur",
    province: "Bagmati",
    lat: BHAKTAPUR.lat,
    lon: BHAKTAPUR.lon,
    verified: false,
    verificationStatus: "imported",
  });
  await upsertRealWorldPlace({
    placeKey: "chitwan",
    revision: await nextRev("chitwan"),
    locality: "Chitwan",
    district: "Chitwan",
    province: "Bagmati",
    lat: 27.61796,
    lon: 84.45318,
    verified: false,
    isBroadCentroid: true,
    verificationStatus: "imported",
  });
  await upsertRealWorldPlace({
    placeKey: "bardiya",
    revision: await nextRev("bardiya"),
    locality: "Bardiya",
    district: "Bardiya",
    province: "Lumbini",
    lat: 28.31,
    lon: 81.42,
    verified: false,
    verificationStatus: "uncertain",
  });
  await upsertRealWorldPlace({
    placeKey: "bandipur",
    revision: await nextRev("bandipur"),
    locality: "Bandipur",
    district: "Tanahu",
    province: "Gandaki",
    lat: 27.93884,
    lon: 84.40688,
    verified: true,
    retired: true,
    verificationStatus: "retired",
  });
  await upsertRealWorldPlace({
    placeKey: "lakeside",
    revision: await nextRev("lakeside"),
    locality: "Lakeside Synthetic",
    district: "Kaski",
    province: "Gandaki",
    lat: 28.21111,
    lon: 83.95898,
    verified: true,
    provenance: "reviewed-synthetic-fixture",
  });
});

afterAll(async () => {
  try {
    if (app && createdOrgs.length) {
      await app.admin.query(
        `UPDATE supplier_operating_location SET revoked_at = coalesce(revoked_at, clock_timestamp())
          WHERE organization_id = ANY($1::uuid[])`,
        [createdOrgs],
      );
    }
    if (app) {
      for (const place of createdPlaces) {
        await app.admin.query(
          `UPDATE geographic_place
              SET retired_at = GREATEST(clock_timestamp(), coalesce(verified_at, clock_timestamp()))
            WHERE place_key = $1 AND revision = $2 AND retired_at IS NULL`,
          [place.key, place.revision],
        );
      }
      for (const prev of temporarilyRetiredPlaces) {
        await app.admin.query(
          `UPDATE geographic_place SET retired_at = NULL WHERE place_key = $1 AND revision = $2`,
          [prev.key, prev.revision],
        );
      }
    }
  } finally {
    await app?.close();
    vi.unstubAllEnvs();
  }
});

test("all 15 approved combinations persist atomically with exact anchors, policies, and scope isolation", async () => {
  // Provision 4 customers in parallel (each can submit up to 4 requests/min -> 16 total capacity)
  const customers = await Promise.all([
    identity("Combo Customer A"),
    identity("Combo Customer B"),
    identity("Combo Customer C"),
    identity("Combo Customer D"),
  ]);
  let slot = 0;
  const nextCustomer = () => customers[Math.floor(slot++ / 4)]!;

  // 7 independent combinations -> N jobs with service-50000-wgs84-real-v1 bound to exact service anchors
  for (const categories of independentCombinations) {
    const customer = nextCustomer();
    const draft = buildDraft(categories);
    const { id, revision } = await createAndSubmitRequest(customer, draft);

    // Duplicate submission is idempotent and does not duplicate jobs
    await transitionTravelRequest(mut(customer), id, "submit", revision);

    const { rows: consentRows } = await app.admin.query<{ policy_version: string }>(
      `SELECT policy_version FROM travel_opportunity_consent WHERE request_id = $1 AND revision = $2`,
      [id, revision],
    );
    expect(consentRows).toEqual([{ policy_version: serviceOpportunityPolicy }]);

    const { rows: jobs } = await app.admin.query<{
      category_id: string;
      policy: string;
      consent_policy: string;
      anchor_key: string;
      anchor_revision: number;
    }>(
      `SELECT category_id, policy, consent_policy, anchor_key, anchor_revision
         FROM geographic_match_job WHERE request_id = $1 AND request_revision = $2 ORDER BY category_id`,
      [id, revision],
    );
    expect(jobs).toHaveLength(categories.length);
    for (const job of jobs) {
      expect(job.policy).toBe(realWorldServiceMatchingPolicy);
      expect(job.consent_policy).toBe(serviceOpportunityPolicy);
      if (job.category_id === "hotels-stays") {
        expect(job.anchor_key).toBe("pokhara");
        expect(job.anchor_revision).toBe(pkrRevision);
      } else {
        expect(job.anchor_key).toBe("kathmandu");
        expect(job.anchor_revision).toBe(ktmRevision);
      }
    }
  }

  // 8 package combinations -> 1 single package job with package-50000-wgs84-real-v1 anchored at trip start (kathmandu)
  for (const categories of packageCombinations) {
    const customer = nextCustomer();
    const draft = buildDraft(categories);
    const { id, revision } = await createAndSubmitRequest(customer, draft);

    const { rows: consentRows } = await app.admin.query<{ policy_version: string }>(
      `SELECT policy_version FROM travel_opportunity_consent WHERE request_id = $1 AND revision = $2`,
      [id, revision],
    );
    expect(consentRows).toEqual([{ policy_version: packageOpportunityPolicy }]);

    const { rows: jobs } = await app.admin.query<{
      category_id: string;
      policy: string;
      consent_policy: string;
      anchor_key: string;
      anchor_revision: number;
    }>(
      `SELECT category_id, policy, consent_policy, anchor_key, anchor_revision
         FROM geographic_match_job WHERE request_id = $1 AND request_revision = $2`,
      [id, revision],
    );
    expect(jobs).toEqual([
      {
        category_id: "tours-experiences",
        policy: realWorldPackageMatchingPolicy,
        consent_policy: packageOpportunityPolicy,
        anchor_key: "kathmandu",
        anchor_revision: ktmRevision,
      },
    ]);
  }
});

test("rejects unverified, broad-centroid, uncertain, retired, custom, and synthetic anchors while preserving customer drafts", async () => {
  const customer = await identity("Invalid Anchor Customer");
  const badAnchors: Array<{ name: string; loc: { known: string; custom: string } }> = [
    { name: "unverified", loc: { known: "bhaktapur", custom: "" } },
    { name: "broad-centroid", loc: { known: "chitwan", custom: "" } },
    { name: "uncertain", loc: { known: "bardiya", custom: "" } },
    { name: "retired", loc: { known: "bandipur", custom: "" } },
    { name: "synthetic", loc: { known: "lakeside", custom: "" } },
    { name: "custom", loc: { known: "", custom: "Unverified Mountain Hamlet" } },
  ];

  for (const scenario of badAnchors) {
    const id = await createTravelRequest(mut(customer), randomUUID(), {});
    const draft = buildDraft(["hotels-stays"], {
      serviceLocations: { "hotels-stays": scenario.loc },
    });
    const saved = await saveTravelRequest(mut(customer), id, draft, 1);

    await expect(transitionTravelRequest(mut(customer), id, "submit", saved.revision)).rejects.toMatchObject({
      code: "invalid",
    });

    // Draft is retained intact with zero consent rows and zero matching jobs (no partial submission)
    const persisted = await readTravelRequest(mut(customer), id);
    expect(persisted.status).toBe("draft");
    const consentCount = await app.admin.query(`SELECT 1 FROM travel_opportunity_consent WHERE request_id = $1`, [id]);
    const jobCount = await app.admin.query(`SELECT 1 FROM geographic_match_job WHERE request_id = $1`, [id]);
    expect(consentCount.rowCount).toBe(0);
    expect(jobCount.rowCount).toBe(0);
  }
});

test("independent Kathmandu bus + Pokhara hotel routing, 50.00 km vs 50.01 km boundary, nearest eligible branch, and independent quotation/acceptance journey", async () => {
  // Compute exact 50.00 km (<= 50,000 m) and 50.01 km (~50,010 m) offsets north of Kathmandu using Vincenty geodesic.
  const solveNorthLat = (targetMetres: number) => {
    let lo = KATHMANDU.lat;
    let hi = KATHMANDU.lat + 0.6;
    for (let iter = 0; iter < 50; iter++) {
      const mid = (lo + hi) / 2;
      const dist = geodesicMetres({ latitude: KATHMANDU.lat, longitude: KATHMANDU.lon }, { latitude: mid, longitude: KATHMANDU.lon });
      if (dist !== undefined && dist <= targetMetres) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    return Number(lo.toFixed(6));
  };
  const exact50Lat = solveNorthLat(49_999.9);
  const over50Lat = solveNorthLat(50_010);
  expect(geodesicMetres({ latitude: KATHMANDU.lat, longitude: KATHMANDU.lon }, { latitude: exact50Lat, longitude: KATHMANDU.lon })).toBeLessThanOrEqual(50_000);
  expect(geodesicMetres({ latitude: KATHMANDU.lat, longitude: KATHMANDU.lon }, { latitude: exact50Lat, longitude: KATHMANDU.lon })).toBeGreaterThan(49_995);
  expect(geodesicMetres({ latitude: KATHMANDU.lat, longitude: KATHMANDU.lon }, { latitude: over50Lat, longitude: KATHMANDU.lon })).toBeGreaterThan(50_000);
  expect(geodesicMetres({ latitude: KATHMANDU.lat, longitude: KATHMANDU.lon }, { latitude: over50Lat, longitude: KATHMANDU.lon })).toBeLessThan(50_020);

  const [busMultiActor, bus50Actor, busOverActor, hotelActor, customer] = await Promise.all([
    identity("KTM Bus Multi-Branch Pvt Ltd"),
    identity("KTM Boundary 50km Bus Pvt Ltd"),
    identity("KTM Outside 50.01km Bus Pvt Ltd"),
    identity("Pokhara Lakeside Hotel Pvt Ltd"),
    identity("Bus+Hotel Customer"),
  ]);

  const busMultiBranch = await createRealSupplier(
    "KTM Bus Multi-Branch Pvt Ltd",
    [{ category: "bus-rentals", destinations: ["kathmandu", "pokhara"] }],
    { actor: busMultiActor },
  );
  // Nearer branch at ~1 km is INELIGIBLE (unit_capacity = 1 < requested quantity 2)
  const nearIneligibleBus = await addApprovedRealBranch({
    supplier: busMultiBranch,
    placeKey: "kathmandu",
    placeRevision: ktmRevision,
    lat: KATHMANDU.lat + 0.009,
    lon: KATHMANDU.lon,
    branchName: "Near Small Desk",
    coverage: [{ category: "bus-rentals", localityKeys: ["kathmandu", "pokhara"], unitCapacity: 1, partyCapacity: 40 }],
  });
  // Farther branch at ~10 km IS ELIGIBLE (unit_capacity = 5 >= 2) -> must NOT be hidden by nearer ineligible branch!
  const farEligibleBus = await addApprovedRealBranch({
    supplier: busMultiBranch,
    placeKey: "kathmandu",
    placeRevision: ktmRevision,
    lat: KATHMANDU.lat + 0.09,
    lon: KATHMANDU.lon,
    branchName: "Main Coach Depot",
    coverage: [{ category: "bus-rentals", localityKeys: ["kathmandu", "pokhara"], unitCapacity: 5, partyCapacity: 40 }],
  });

  const busExact50 = await createRealSupplier(
    "KTM Boundary 50km Bus Pvt Ltd",
    [{ category: "bus-rentals", destinations: ["kathmandu", "pokhara"] }],
    { actor: bus50Actor },
  );
  await addApprovedRealBranch({
    supplier: busExact50,
    placeKey: "kathmandu",
    placeRevision: ktmRevision,
    lat: exact50Lat,
    lon: KATHMANDU.lon,
    branchName: "Exact 50km Yard",
    coverage: [{ category: "bus-rentals", localityKeys: ["kathmandu", "pokhara"], unitCapacity: 5, partyCapacity: 40 }],
  });

  const busOver50 = await createRealSupplier(
    "KTM Outside 50.01km Bus Pvt Ltd",
    [{ category: "bus-rentals", destinations: ["kathmandu", "pokhara"] }],
    { actor: busOverActor },
  );
  await addApprovedRealBranch({
    supplier: busOver50,
    placeKey: "kathmandu",
    placeRevision: ktmRevision,
    lat: over50Lat,
    lon: KATHMANDU.lon,
    branchName: "Outside 50.01km Yard",
    coverage: [{ category: "bus-rentals", localityKeys: ["kathmandu", "pokhara"], unitCapacity: 5, partyCapacity: 40 }],
  });

  const pokharaHotel = await createRealSupplier(
    "Pokhara Lakeside Hotel Pvt Ltd",
    [{ category: "hotels-stays", destinations: ["pokhara"] }],
    { actor: hotelActor },
  );
  const hotelBranch = await addApprovedRealBranch({
    supplier: pokharaHotel,
    placeKey: "pokhara",
    placeRevision: pkrRevision,
    lat: POKHARA.lat + 0.01,
    lon: POKHARA.lon + 0.01,
    branchName: "Lakeside Wing",
    coverage: [
      {
        category: "hotels-stays",
        localityKeys: ["pokhara"],
        unitCapacity: 10,
        partyCapacity: 30,
        capabilities: ["facilities:Breakfast"],
      },
    ],
  });

  const draft = buildDraft(["bus-rentals", "hotels-stays"], { quantity: 2 });
  const { id } = await createAndSubmitRequest(customer, draft);

  // Competing concurrent workers must safely process without duplicates
  await Promise.all([drainRequestJobs(id), runGeographicMatch(), runGeographicMatch()]);

  const { rows: grants } = await app.admin.query<{
    id: string;
    organization_id: string;
    category_id: string;
    operating_location_id: string;
  }>(
    `SELECT id, organization_id, category_id, operating_location_id
       FROM supplier_opportunity WHERE request_id = $1 ORDER BY category_id, created_at`,
    [id],
  );

  // Bus line matched busMultiBranch (using farEligibleBus, NOT nearIneligibleBus) + busExact50, excluded busOver50
  const busGrants = grants.filter((g) => g.category_id === "bus-rentals");
  expect(busGrants.map((g) => g.organization_id)).toEqual(
    expect.arrayContaining([busMultiBranch.organizationId, busExact50.organizationId]),
  );
  expect(busGrants.map((g) => g.organization_id)).not.toContain(busOver50.organizationId);
  expect(busGrants.find((g) => g.organization_id === busMultiBranch.organizationId)?.operating_location_id).toBe(
    farEligibleBus.id,
  );
  expect(busGrants.find((g) => g.organization_id === busMultiBranch.organizationId)?.operating_location_id).not.toBe(
    nearIneligibleBus.id,
  );

  // Hotel line matched pokharaHotel at Pokhara
  const hotelGrants = grants.filter((g) => g.category_id === "hotels-stays");
  expect(hotelGrants).toHaveLength(1);
  expect(hotelGrants[0]?.organization_id).toBe(pokharaHotel.organizationId);
  expect(hotelGrants[0]?.operating_location_id).toBe(hotelBranch.id);

  // Zero legacy notices created or dispatched for real-world policy!
  const notices = await app.admin.query(
    `SELECT 1 FROM marketplace_notice WHERE opportunity_id = ANY($1::uuid[])`,
    [grants.map((g) => g.id)],
  );
  expect(notices.rowCount).toBe(0);
  expect(await leaseMarketplaceDelivery()).toBeUndefined();

  // Privacy & Cross-tenant denial on supplier opportunity read
  const busOppId = busGrants.find((g) => g.organization_id === busMultiBranch.organizationId)!.id;
  await expect(readSupplierOpportunity(mut(outsider), busMultiBranch.organizationId, busOppId)).rejects.toMatchObject({
    code: "missing",
  });
  await expect(readSupplierOpportunity(mut(pokharaHotel.actor), pokharaHotel.organizationId, busOppId)).rejects.toMatchObject({
    code: "missing",
  });
  const supplierOpp = await readSupplierOpportunity(mut(busMultiBranch.actor), busMultiBranch.organizationId, busOppId);
  expect(JSON.stringify(supplierOpp)).not.toContain(customer.email);
  expect(JSON.stringify(supplierOpp)).not.toContain("9800000001");
  expect(JSON.stringify(supplierOpp)).not.toContain("9841000000");

  // Supplier submits routine valid quotation -> automatically published anonymously!
  const activity = await readSupplierActivity(mut(busMultiBranch.actor), busMultiBranch.organizationId);
  expect(activity.rows.some((r) => r.id === busOppId)).toBe(true);

  await writeQuotation(mut(busMultiBranch.actor), {
    organizationId: busMultiBranch.organizationId,
    opportunityId: busOppId,
    intent: "start",
  });
  const validDraft = {
    quantity: 2,
    details: { subtype: "Coach", seats: "32", route: "One way", driver: "Included", fuel: "Included" },
    serviceDate: "2099-08-10",
    availabilityConditions: "",
    confirmed: true,
    unitPrice: "15000",
    charge: "0",
    chargeLabel: "",
    inclusions: comparisonTerms.inclusions[0],
    exclusions: comparisonTerms.exclusions[0],
    terms: comparisonTerms.terms[0],
    validityHours: "24" as const,
  };
  await writeQuotation(mut(busMultiBranch.actor), {
    organizationId: busMultiBranch.organizationId,
    opportunityId: busOppId,
    intent: "review",
    editVersion: 1,
    draft: validDraft,
  });
  await writeQuotation(mut(busMultiBranch.actor), {
    organizationId: busMultiBranch.organizationId,
    opportunityId: busOppId,
    intent: "submit",
    editVersion: 2,
  });

  const busQuoteState = await readQuotation(mut(busMultiBranch.actor), busMultiBranch.organizationId, busOppId);
  expect(busQuoteState.revisions[0]?.publication).toBe("Submitted and available to customer");

  // Second supplier submits identifying content -> held under restricted policy!
  const boundaryOppId = busGrants.find((g) => g.organization_id === busExact50.organizationId)!.id;
  await writeQuotation(mut(busExact50.actor), {
    organizationId: busExact50.organizationId,
    opportunityId: boundaryOppId,
    intent: "start",
  });
  await writeQuotation(mut(busExact50.actor), {
    organizationId: busExact50.organizationId,
    opportunityId: boundaryOppId,
    intent: "review",
    editVersion: 1,
    draft: { ...validDraft, terms: "Call 9841999999 or visit https://direct-bus.example" },
  });
  await writeQuotation(mut(busExact50.actor), {
    organizationId: busExact50.organizationId,
    opportunityId: boundaryOppId,
    intent: "submit",
    editVersion: 2,
  });
  const heldState = await readQuotation(mut(busExact50.actor), busExact50.organizationId, boundaryOppId);
  expect(heldState.revisions[0]?.publication).toBe("Submitted and under review");

  // Customer sees anonymous offer (only valid published one, NO supplier name or branch coordinates!)
  const comparison = await readCustomerComparison(mut(customer), id);
  const busLine = comparison.lines.find((l) => l.category === "bus-rentals")!;
  expect(busLine.quotations).toHaveLength(1);
  expect(JSON.stringify(comparison)).not.toContain("KTM Bus Multi-Branch Pvt Ltd");
  expect(JSON.stringify(comparison)).not.toContain(String(KATHMANDU.lat + 0.09));

  // Customer chooses & accepts the independent offer
  const offer = busLine.quotations[0]!;
  await chooseConsumerOffer(mut(customer), {
    request: id,
    revision: comparison.revision,
    offer: offer.id,
    version: offer.version,
  });
  const { rows: [choiceRow] } = await app.admin.query<{ id: string }>(
    `SELECT id FROM consumer_offer_choice WHERE request_id = $1 AND offer_id = $2 AND offer_version = $3`,
    [id, offer.id, offer.version],
  );
  const choiceId = choiceRow!.id;
  await changeConsumerOffer(mut(customer), { intent: "accept", request: id, choice: choiceId });

  // Revoking the supplier branch AFTER acceptance preserves the accepted commercial record
  await app.admin.query(`UPDATE supplier_operating_location SET revoked_at = clock_timestamp() WHERE id = $1`, [
    farEligibleBus.id,
  ]);
  const { rows: [acceptedRow] } = await app.admin.query<{ accepted_at: Date }>(
    `SELECT accepted_at FROM consumer_offer_acceptance WHERE choice_id = $1`,
    [choiceId],
  );
  expect(acceptedRow?.accepted_at).toBeInstanceOf(Date);
});

test("complete agency-managed package anchored at trip start, partial-scope agency excluded, package quotation and atomic acceptance preserved after branch revocation", async () => {
  const fullAgency = await createRealSupplier(
    "Himalayan Complete Package Agency",
    [
      { category: "tours-experiences", destinations: ["kathmandu", "pokhara"] },
      { category: "hotels-stays", destinations: ["kathmandu", "pokhara"] },
    ],
    { packageCategories: ["tours-experiences", "hotels-stays"] },
  );
  const agencyBranch = await addApprovedRealBranch({
    supplier: fullAgency,
    placeKey: "kathmandu",
    placeRevision: ktmRevision,
    lat: KATHMANDU.lat + 0.015,
    lon: KATHMANDU.lon + 0.01,
    branchName: "Thamel Package HQ",
    coverage: [
      { category: "tours-experiences", localityKeys: ["kathmandu", "pokhara"], unitCapacity: 20, partyCapacity: 40 },
      {
        category: "hotels-stays",
        localityKeys: ["kathmandu", "pokhara"],
        unitCapacity: 20,
        partyCapacity: 40,
        capabilities: ["facilities:Breakfast"],
      },
    ],
  });

  // Partial-scope agency approved ONLY for tours-experiences (NOT hotels-stays) -> must be excluded from X+H!
  const partialAgency = await createRealSupplier(
    "Partial Tours Only Agency",
    [{ category: "tours-experiences", destinations: ["kathmandu", "pokhara"] }],
    { packageCategories: ["tours-experiences"] },
  );
  await addApprovedRealBranch({
    supplier: partialAgency,
    placeKey: "kathmandu",
    placeRevision: ktmRevision,
    lat: KATHMANDU.lat + 0.002,
    lon: KATHMANDU.lon,
    branchName: "Partial Desk",
    coverage: [{ category: "tours-experiences", localityKeys: ["kathmandu", "pokhara"], unitCapacity: 20, partyCapacity: 40 }],
  });

  const customer = await identity("Complete Package Customer");
  const draft = buildDraft(["tours-experiences", "hotels-stays"], { flexibleTour: true });
  const { id, revision } = await createAndSubmitRequest(customer, draft);
  await drainRequestJobs(id);

  // Exactly ONE complete package opportunity issued to fullAgency; ZERO independent constituent grants!
  const { rows: grants } = await app.admin.query<{
    id: string;
    organization_id: string;
    category_id: string;
    policy_version: string;
  }>(
    `SELECT id, organization_id, category_id, policy_version FROM supplier_opportunity WHERE request_id = $1`,
    [id],
  );
  expect(grants).toHaveLength(1);
  expect(grants[0]).toMatchObject({
    organization_id: fullAgency.organizationId,
    category_id: "tours-experiences",
    policy_version: packageOpportunityPolicy,
  });

  const oppId = grants[0]!.id;
  // Agency reads package opportunity with zero customer contact info
  const pkgOpp = await readPackageOpportunity(mut(fullAgency.actor), fullAgency.organizationId, oppId);
  expect(pkgOpp.start).toBe("kathmandu");
  expect(pkgOpp.services).toHaveLength(2);
  expect(JSON.stringify(pkgOpp)).not.toContain(customer.email);
  expect(JSON.stringify(pkgOpp)).not.toContain("9800000001");

  // Agency submits one complete structured package quotation
  await writePackageQuotation(mut(fullAgency.actor), {
    organizationId: fullAgency.organizationId,
    opportunityId: oppId,
    intent: "start",
  });
  const started = await readPackageQuotation(mut(fullAgency.actor), fullAgency.organizationId, oppId);
  const pkgDraft = {
    ...started!.draft!,
    total: "85000",
    validityHours: "24",
    services: started!.draft!.services.map((s) => ({
      ...s,
      availability: s.lineId === started!.draft!.services[0]!.lineId ? ("conditional" as const) : ("confirmed" as const),
    })),
  };
  await writePackageQuotation(mut(fullAgency.actor), {
    organizationId: fullAgency.organizationId,
    opportunityId: oppId,
    intent: "review",
    editVersion: started!.editVersion!,
    draft: pkgDraft,
  });
  const reviewed = await readPackageQuotation(mut(fullAgency.actor), fullAgency.organizationId, oppId);
  await writePackageQuotation(mut(fullAgency.actor), {
    organizationId: fullAgency.organizationId,
    opportunityId: oppId,
    intent: "submit",
    editVersion: reviewed!.editVersion!,
    complete: true,
  });

  // Customer compares anonymous package offer (no agency name or branch coords)
  const comparison = await readPackageComparison(mut(customer), id);
  expect(comparison.current).toHaveLength(1);
  expect(JSON.stringify(comparison)).not.toContain("Himalayan Complete Package Agency");
  expect(JSON.stringify(comparison)).not.toContain(String(KATHMANDU.lat + 0.015));

  // Exact-version selection -> availability reconfirmation -> agency confirmation -> atomic acceptance
  const offer = comparison.current[0]!;
  await writeCustomerPackageDecision(mut(customer), {
    requestId: id,
    reference: offer.reference,
    revision,
    version: offer.version,
    intent: "select",
  });
  await writeCustomerPackageDecision(mut(customer), {
    requestId: id,
    reference: offer.reference,
    revision,
    version: offer.version,
    intent: "request_availability",
  });
  await respondToPackageAvailability(mut(fullAgency.actor), {
    organizationId: fullAgency.organizationId,
    opportunityId: oppId,
    version: offer.version,
    outcome: "confirmed",
    schedules: { "tours-experiences": { start: "2099-08-11", end: "2099-08-12" } },
  });
  const accepted = await writeCustomerPackageDecision(mut(customer), {
    requestId: id,
    reference: offer.reference,
    revision,
    version: offer.version,
    intent: "accept",
    complete: true,
  });
  expect(accepted?.acceptedAt).toBeInstanceOf(Date);

  // Revoking the agency branch AFTER acceptance preserves the accepted package agreement!
  await app.admin.query(`UPDATE supplier_operating_location SET revoked_at = clock_timestamp() WHERE id = $1`, [
    agencyBranch.id,
  ]);
  const postRevokeComparison = await readPackageComparison(mut(customer), id);
  expect(postRevokeComparison.accepted?.reference).toBe(offer.reference);
  expect(postRevokeComparison.accepted?.version).toBe(offer.version);
});

test("exact anchor revision binding fails closed to location_required when anchor is retired even if a newer revision is verified", async () => {
  const revOld = await (async () => {
    await app.admin.query(
      `UPDATE geographic_place
          SET retired_at = GREATEST(clock_timestamp(), coalesce(verified_at, clock_timestamp()))
        WHERE place_key = 'thamel' AND verified_at IS NOT NULL AND retired_at IS NULL`,
    );
    const { rows: [r] } = await app.admin.query<{ next: number }>(
      `SELECT coalesce(max(revision), 0) + 1 AS next FROM geographic_place WHERE place_key = 'thamel'`,
    );
    createdPlaces.push({ key: "thamel", revision: r!.next });
    createdPlaces.push({ key: "thamel", revision: r!.next + 1 });
    return r!.next;
  })();
  await upsertRealWorldPlace({
    placeKey: "thamel",
    revision: revOld,
    locality: "Thamel",
    district: "Kathmandu",
    province: "Bagmati",
    lat: KATHMANDU.lat + 0.005,
    lon: KATHMANDU.lon - 0.005,
  });

  const customer = await identity("Anchor Revision Customer");
  const draft = buildDraft(["transport"], {
    serviceLocations: { transport: { known: "thamel", custom: "" } },
  });
  const { id } = await createAndSubmitRequest(customer, draft);

  // Retire the bound revision and verify a NEWER revision BEFORE the worker runs!
  await app.admin.query(
    `UPDATE geographic_place SET retired_at = clock_timestamp(), verification_status = 'retired'
      WHERE place_key = 'thamel' AND revision = $1`,
    [revOld],
  );
  await upsertRealWorldPlace({
    placeKey: "thamel",
    revision: revOld + 1,
    locality: "Thamel Updated",
    district: "Kathmandu",
    province: "Bagmati",
    lat: KATHMANDU.lat + 0.006,
    lon: KATHMANDU.lon - 0.006,
  });

  await drainRequestJobs(id);

  // Job MUST fail closed to location_required and NEVER silently resolve against revOld + 1!
  const { rows: [job] } = await app.admin.query<{ status: string; reason: string; anchor_revision: number }>(
    `SELECT status, reason, anchor_revision FROM geographic_match_job WHERE request_id = $1`,
    [id],
  );
  expect(job).toEqual({
    status: "location_required",
    reason: "service_location_unresolved",
    anchor_revision: revOld,
  });
});

test("expired lease recovery, UnknownCommitOutcomeError compatibility, and idempotent replay", async () => {
  const carrier = await createRealSupplier("Lease Recovery Carrier", [
    { category: "transport", destinations: ["kathmandu", "pokhara"] },
  ]);
  await addApprovedRealBranch({
    supplier: carrier,
    placeKey: "kathmandu",
    placeRevision: ktmRevision,
    lat: KATHMANDU.lat + 0.02,
    lon: KATHMANDU.lon + 0.02,
    coverage: [{ category: "transport", localityKeys: ["kathmandu", "pokhara"], unitCapacity: 10, partyCapacity: 30 }],
  });

  const customer = await identity("Lease Recovery Customer");
  const { id } = await createAndSubmitRequest(customer, buildDraft(["transport"]));

  // Simulate an abandoned expired worker lease
  await app.admin.query(
    `UPDATE geographic_match_job
        SET status = 'matching', lease_token = gen_random_uuid(), lease_until = clock_timestamp() - interval '2 minutes'
      WHERE request_id = $1`,
    [id],
  );

  // Simulate Phase 6.2A UnknownCommitOutcomeError on one pass -> job must NOT increment attempts or mark failed
  const realTx = dbConnection.transaction;
  let injected = false;
  const spy = vi.spyOn(dbConnection, "transaction").mockImplementation(async (work) => {
    if (!injected) {
      // Let leaseJob succeed, then fail the next transaction with UnknownCommitOutcomeError
      const result = await realTx(work);
      injected = true;
      return result;
    }
    spy.mockRestore();
    throw new dbConnection.UnknownCommitOutcomeError();
  });

  await runGeographicMatch();
  const { rows: [afterUnknown] } = await app.admin.query<{ status: string; attempts: number }>(
    `SELECT status, attempts FROM geographic_match_job WHERE request_id = $1`,
    [id],
  );
  expect(afterUnknown).toEqual({ status: "matching", attempts: 0 });

  // Expire the lease again and recover cleanly
  await app.admin.query(
    `UPDATE geographic_match_job SET lease_until = clock_timestamp() - interval '1 minute' WHERE request_id = $1`,
    [id],
  );
  await drainRequestJobs(id);

  const { rows: [finished] } = await app.admin.query<{ status: string }>(
    `SELECT status FROM geographic_match_job WHERE request_id = $1`,
    [id],
  );
  expect(finished?.status).toBe("matched");
  const grants = await app.admin.query(
    `SELECT id FROM supplier_opportunity WHERE request_id = $1 AND organization_id = $2`,
    [id, carrier.organizationId],
  );
  expect(grants.rowCount).toBe(1);
});

test("genuine overlapping PostgreSQL concurrency races prevent issuance under branch revocation, material relocation, supersession, suspension, and consent withdrawal", async () => {
  await grantWebAuthnAssurance(operator.id, 10);

  // Provision 1 supplier owner + 2 customers (up to 8 submits/min across 2 customers) to avoid registration rate limits.
  const [raceSupplierActor, raceCustomerA, raceCustomerB] = await Promise.all([
    identity("Race Supplier Owner"),
    identity("Race Customer A"),
    identity("Race Customer B"),
  ]);
  let raceIndex = 0;

  // Helper: creates a request with a pre-populated cohort candidate ready for processCandidate
  async function setupPendingCandidate(label: string) {
    const cust = raceIndex++ < 3 ? raceCustomerA : raceCustomerB;
    const sup = await createRealSupplier(
      `Race Supplier ${label}`,
      [{ category: "transport", destinations: ["kathmandu", "pokhara"] }],
      { actor: raceSupplierActor },
    );
    const branch = await addApprovedRealBranch({
      supplier: sup,
      placeKey: "kathmandu",
      placeRevision: ktmRevision,
      lat: KATHMANDU.lat + 0.01,
      lon: KATHMANDU.lon + 0.01,
      branchName: `Branch ${label}`,
      coverage: [{ category: "transport", localityKeys: ["kathmandu", "pokhara"], unitCapacity: 10, partyCapacity: 30 }],
    });
    const { id: reqId } = await createAndSubmitRequest(cust, buildDraft(["transport"]));
    const { rows: [job] } = await app.admin.query<{ id: string }>(
      `SELECT id FROM geographic_match_job WHERE request_id = $1`,
      [reqId],
    );
    // Pre-initialize cohort AFTER supplier approval so e.occurred_at <= cohort_at holds cleanly.
    await app.admin.query(
      `UPDATE geographic_match_job
          SET cohort_at = clock_timestamp() + interval '1 second',
              next_attempt_at = clock_timestamp() - interval '1 second'
        WHERE id = $1`,
      [job!.id],
    );
    await app.admin.query(
      `INSERT INTO geographic_match_candidate (job_id, organization_id, location_id, anchor, distance_metres, status)
       VALUES ($1, $2, $3, 'service', 1200, 'pending')`,
      [job!.id, sup.organizationId, branch.id],
    );
    // Pause any unrelated queued jobs so runGeographicMatch leases THIS exact job
    await app.admin.query(
      `UPDATE geographic_match_job SET next_attempt_at = clock_timestamp() + interval '1 hour'
        WHERE status IN ('queued','matching') AND id <> $1`,
      [job!.id],
    );
    return { sup, branch, cust, reqId, jobId: job!.id };
  }

  // 1. Overlapping branch revocation vs. matching issuance
  {
    const { sup, branch, reqId, jobId } = await setupPendingCandidate("Revocation");
    const blocker = await app.admin.connect();
    let committed = false;
    try {
      const pid = await backendPid(blocker);
      await blocker.query("BEGIN");
      await blocker.query(`UPDATE supplier_operating_location SET revoked_at = clock_timestamp() WHERE id = $1`, [branch.id]);
      const matchPromise = runGeographicMatch();
      await waitForBlockedBy(pid);
      await blocker.query("COMMIT");
      committed = true;
      await matchPromise;
    } finally {
      if (!committed) await blocker.query("ROLLBACK").catch(() => {});
      blocker.release();
    }
    const grants = await app.admin.query(
      `SELECT 1 FROM supplier_opportunity WHERE request_id = $1 AND organization_id = $2`,
      [reqId, sup.organizationId],
    );
    expect(grants.rowCount).toBe(0);
    const { rows: [cand] } = await app.admin.query<{ status: string }>(
      `SELECT status FROM geographic_match_candidate WHERE job_id = $1 AND organization_id = $2`,
      [jobId, sup.organizationId],
    );
    expect(cand?.status).toBe("skipped");
  }

  // 2. Overlapping material relocation submission (within 100 m!) vs. matching issuance
  {
    const { sup, branch, reqId } = await setupPendingCandidate("MaterialRelocation");
    const draft = await saveSupplierBranchDraft(mut(sup.actor), sup.organizationId, {
      reviseBranchId: branch.branch_id,
      changeType: "material_relocation",
      branchName: "Relocated Office Nearby",
      businessAddress: "New Address Across Street, Kathmandu",
      placeKey: "kathmandu",
      latitude: KATHMANDU.lat + 0.0102, // < 100 m shift, STILL declared material_relocation!
      longitude: KATHMANDU.lon + 0.0102,
      coordinatePrecisionMetres: 10,
      coordinateSource: "map_selection",
      supportingEvidence: "New lease agreement",
      coverage: [{ category: "transport", localityKeys: ["kathmandu", "pokhara"], unitCapacity: 10, partyCapacity: 30, capabilities: [] }],
    });
    // Open overlapping transaction locking the old branch while submitting material relocation
    const blocker = await app.admin.connect();
    let committed = false;
    let submitPromise: Promise<unknown> | undefined;
    try {
      const pid = await backendPid(blocker);
      await blocker.query("BEGIN");
      await blocker.query(`SELECT 1 FROM supplier_operating_location WHERE id = $1 FOR UPDATE`, [branch.id]);
      submitPromise = submitSupplierBranch(mut(sup.actor), sup.organizationId, draft.locationId);
      await waitForBlockedBy(pid);
      const matchPromise = runGeographicMatch();
      await blocker.query("COMMIT");
      committed = true;
      await Promise.all([submitPromise, matchPromise]);
    } finally {
      if (!committed) await blocker.query("ROLLBACK").catch(() => {});
      blocker.release();
    }
    // Verify old branch was revoked by material relocation; if relocation won lock first, zero grants issued.
    const { rows: [oldBranch] } = await app.admin.query<{ status: string; revoked_at: Date | null }>(
      `SELECT status, revoked_at FROM supplier_operating_location WHERE id = $1`,
      [branch.id],
    );
    expect(oldBranch?.status).toBe("revoked");
    expect(oldBranch?.revoked_at).toBeInstanceOf(Date);
    // And any grant referencing the revoked branch is NOT live in live_geographic_grant!
    const liveGrants = await app.admin.query(
      `SELECT g.id FROM supplier_opportunity g JOIN live_geographic_grant l ON l.id = g.id WHERE g.request_id = $1`,
      [reqId],
    );
    expect(liveGrants.rowCount).toBe(0);
  }

  // 3. Overlapping approved revision supersession (non_geographic_correction approval) vs. matching issuance
  {
    const { sup, branch, reqId } = await setupPendingCandidate("Supersession");
    const draft = await saveSupplierBranchDraft(mut(sup.actor), sup.organizationId, {
      reviseBranchId: branch.branch_id,
      changeType: "non_geographic_correction",
      branchName: "Corrected Office Label",
      businessAddress: "Corrected Street Number, Kathmandu",
      placeKey: "kathmandu",
      latitude: KATHMANDU.lat + 0.01005, // ~5 m correction
      longitude: KATHMANDU.lon + 0.01005,
      coordinatePrecisionMetres: 10,
      coordinateSource: "map_selection",
      supportingEvidence: "Signboard photo",
      coverage: [{ category: "transport", localityKeys: ["kathmandu", "pokhara"], unitCapacity: 10, partyCapacity: 30, capabilities: [] }],
    });
    await submitSupplierBranch(mut(sup.actor), sup.organizationId, draft.locationId);

    const blocker = await app.admin.connect();
    let committed = false;
    try {
      const pid = await backendPid(blocker);
      await blocker.query("BEGIN");
      await blocker.query(`SELECT 1 FROM supplier_operating_location WHERE id = $1 FOR UPDATE`, [branch.id]);
      const approvePromise = reviewSupplierBranch(mut(operator), {
        locationId: draft.locationId,
        decision: "approve",
        notes: "Verified minor correction",
      });
      await waitForBlockedBy(pid);
      const matchPromise = runGeographicMatch();
      await blocker.query("COMMIT");
      committed = true;
      await Promise.all([approvePromise, matchPromise]);
    } finally {
      if (!committed) await blocker.query("ROLLBACK").catch(() => {});
      blocker.release();
    }
    const { rows: [oldBranch] } = await app.admin.query<{ status: string }>(
      `SELECT status FROM supplier_operating_location WHERE id = $1`,
      [branch.id],
    );
    expect(oldBranch?.status).toBe("revoked");
    const liveGrants = await app.admin.query(
      `SELECT g.id FROM supplier_opportunity g JOIN live_geographic_grant l ON l.id = g.id WHERE g.request_id = $1`,
      [reqId],
    );
    expect(liveGrants.rowCount).toBe(0);
  }

  // 4. Overlapping organization suspension & supplier qualification revocation vs. matching issuance
  {
    const { sup, reqId } = await setupPendingCandidate("OrgSuspension");
    const blocker = await app.admin.connect();
    let committed = false;
    try {
      const pid = await backendPid(blocker);
      await blocker.query("BEGIN");
      await blocker.query(`UPDATE organization SET status = 'suspended' WHERE id = $1`, [sup.organizationId]);
      await blocker.query(
        `UPDATE supplier_profile SET eligibility_status = 'ineligible', updated_at = clock_timestamp() WHERE organization_id = $1`,
        [sup.organizationId],
      );
      const matchPromise = runGeographicMatch();
      await waitForBlockedBy(pid);
      await blocker.query("COMMIT");
      committed = true;
      await matchPromise;
    } finally {
      if (!committed) await blocker.query("ROLLBACK").catch(() => {});
      blocker.release();
    }
    const grants = await app.admin.query(
      `SELECT 1 FROM supplier_opportunity WHERE request_id = $1 AND organization_id = $2`,
      [reqId, sup.organizationId],
    );
    expect(grants.rowCount).toBe(0);
  }

  // 5. Overlapping consent withdrawal vs. matching issuance
  {
    const { sup, reqId } = await setupPendingCandidate("ConsentWithdraw");
    const blocker = await app.admin.connect();
    let committed = false;
    try {
      const pid = await backendPid(blocker);
      await blocker.query("BEGIN");
      await blocker.query(
        `UPDATE travel_opportunity_consent SET withdrawn_at = clock_timestamp() WHERE request_id = $1`,
        [reqId],
      );
      const matchPromise = runGeographicMatch();
      await waitForBlockedBy(pid);
      await blocker.query("COMMIT");
      committed = true;
      await matchPromise;
    } finally {
      if (!committed) await blocker.query("ROLLBACK").catch(() => {});
      blocker.release();
    }
    const grants = await app.admin.query(
      `SELECT 1 FROM supplier_opportunity WHERE request_id = $1 AND organization_id = $2`,
      [reqId, sup.organizationId],
    );
    expect(grants.rowCount).toBe(0);
    const { rows: [job] } = await app.admin.query<{ status: string }>(
      `SELECT status FROM geographic_match_job WHERE request_id = $1`,
      [reqId],
    );
    expect(job?.status).toBe("suppressed");
  }
}, 45_000);

test("hardened retryGeographicMatch enforces recent 5-min WebAuthn, operator locking, conflict checks, safe state guards, and concurrent retry serialization", async () => {
  const customer = await identity("Retry Security Customer");
  const { id: reqId } = await createAndSubmitRequest(customer, buildDraft(["transport"]));
  const { rows: [job] } = await app.admin.query<{ id: string }>(
    `SELECT id FROM geographic_match_job WHERE request_id = $1`,
    [reqId],
  );
  const jobId = job!.id;

  // Move job into retryable `failed` state with no active lease
  await app.admin.query(
    `UPDATE geographic_match_job SET status = 'failed', reason = 'worker_failure', attempts = 5, lease_token = NULL, lease_until = NULL
      WHERE id = $1`,
    [jobId],
  );

  // 1. Missing WebAuthn assurance -> rejected with operator_mfa
  await app.admin.query(`DELETE FROM operator_assurance WHERE user_id = $1`, [operator.id]);
  await expect(retryGeographicMatch(mut(operator), jobId)).rejects.toMatchObject({ code: "operator_mfa" });

  // 2. Stale WebAuthn assurance (6 minutes old > 5-min limit) -> rejected with operator_mfa (reason: recent)
  await grantWebAuthnAssurance(operator.id, 360);
  await expect(retryGeographicMatch(mut(operator), jobId)).rejects.toMatchObject({
    code: "operator_mfa",
    reason: "recent",
  });

  // 3. Fixture-only operator (not geographic_location_operator) cannot retry real-world job
  await grantWebAuthnAssurance(fixtureOnlyOperator.id, 10);
  await expect(retryGeographicMatch(mut(fixtureOnlyOperator), jobId)).rejects.toMatchObject({ code: "forbidden" });

  // 4. Non-operator outsider rejected
  await expect(retryGeographicMatch(mut(outsider), jobId)).rejects.toMatchObject({ code: "forbidden" });

  // 5. Conflicted operator (active org member) rejected
  const conflictSupplier = await createRealSupplier("Conflict Retry Supplier", [
    { category: "transport", destinations: ["kathmandu"] },
  ]);
  await app.admin.query(
    `INSERT INTO organization_membership (organization_id, user_id, role, status) VALUES ($1, $2, 'admin', 'active')`,
    [conflictSupplier.organizationId, conflictedOperator.id],
  );
  await grantWebAuthnAssurance(conflictedOperator.id, 10);
  await expect(retryGeographicMatch(mut(conflictedOperator), jobId)).rejects.toMatchObject({ code: "forbidden" });

  // 6. Revoked operator authority (stale auth_generation) rejected
  await grantWebAuthnAssurance(operator.id, 10);
  await app.admin.query(
    `UPDATE geographic_location_operator SET auth_generation = auth_generation + 99 WHERE user_id = $1`,
    [operator.id],
  );
  await expect(retryGeographicMatch(mut(operator), jobId)).rejects.toMatchObject({ code: "forbidden" });
  // Restore operator grant
  await app.admin.query(
    `UPDATE geographic_location_operator o SET auth_generation = u.decision_auth_generation
       FROM "user" u WHERE u.id = o.user_id AND o.user_id = $1`,
    [operator.id],
  );

  // 7. Concurrent retry attempts -> exactly ONE succeeds, ONE fails with conflict, ONE audit record!
  const results = await Promise.allSettled([
    retryGeographicMatch(mut(operator), jobId),
    retryGeographicMatch(mut(operator), jobId),
  ]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);

  const auditRows = await app.admin.query(
    `SELECT 1 FROM audit_event WHERE action = 'geographic_match.retried' AND resource_id = $1`,
    [jobId],
  );
  expect(auditRows.rowCount).toBe(1);

  // 8. Cannot retry while an active worker lease exists
  await app.admin.query(
    `UPDATE geographic_match_job
        SET status = 'failed', lease_token = gen_random_uuid(), lease_until = clock_timestamp() + interval '30 seconds'
      WHERE id = $1`,
    [jobId],
  );
  await expect(retryGeographicMatch(mut(operator), jobId)).rejects.toMatchObject({ code: "conflict" });

  // 9. Preserves already-issued candidate status across retry
  const issuedSup = await createRealSupplier("Already Issued Supplier", [
    { category: "transport", destinations: ["kathmandu", "pokhara"] },
  ]);
  const issuedBranch = await addApprovedRealBranch({
    supplier: issuedSup,
    placeKey: "kathmandu",
    placeRevision: ktmRevision,
    lat: KATHMANDU.lat + 0.004,
    lon: KATHMANDU.lon + 0.004,
    coverage: [{ category: "transport", localityKeys: ["kathmandu", "pokhara"], unitCapacity: 10, partyCapacity: 30 }],
  });
  await app.admin.query(
    `INSERT INTO geographic_match_candidate (job_id, organization_id, location_id, anchor, distance_metres, status)
     VALUES ($1, $2, $3, 'service', 500, 'issued')`,
    [jobId, issuedSup.organizationId, issuedBranch.id],
  );
  await app.admin.query(
    `UPDATE geographic_match_job SET status = 'failed', lease_token = NULL, lease_until = NULL WHERE id = $1`,
    [jobId],
  );
  await retryGeographicMatch(mut(operator), jobId);
  const { rows: [keptCand] } = await app.admin.query<{ status: string }>(
    `SELECT status FROM geographic_match_candidate WHERE job_id = $1 AND organization_id = $2`,
    [jobId, issuedSup.organizationId],
  );
  expect(keptCand?.status).toBe("issued");

  // 10. Cannot retry a job whose consent was withdrawn or request cancelled
  await app.admin.query(
    `UPDATE geographic_match_job SET status = 'failed', lease_token = NULL, lease_until = NULL WHERE id = $1`,
    [jobId],
  );
  await changeOpportunityConsent(mut(customer), {
    id: reqId,
    revision: 2,
    policy: serviceOpportunityPolicy,
    decision: "withdraw",
  });
  await expect(retryGeographicMatch(mut(operator), jobId)).rejects.toMatchObject({ code: "conflict" });
});

test("database trigger blocks mixing real-world matching policy with synthetic geographic provenance and blocks environment escape", async () => {
  const customer = await identity("DB Trigger Guard Customer");
  const { id } = await createAndSubmitRequest(customer, buildDraft(["transport"]));
  const { rows: [job] } = await app.admin.query<{ id: string }>(
    `SELECT id FROM geographic_match_job WHERE request_id = $1`,
    [id],
  );

  // Attempting to mutate anchor_revision on a real-world job is blocked by PostgreSQL trigger (42501)
  await expect(
    app.admin.query(`UPDATE geographic_match_job SET anchor_revision = anchor_revision + 1 WHERE id = $1`, [job!.id]),
  ).rejects.toMatchObject({ code: "42501" });

  // Attempting to attach a synthetic branch candidate to a real-world job is blocked by PostgreSQL trigger (23514)
  const synSup = await createRealSupplier("Synthetic Branch Intruder", [
    { category: "transport", destinations: ["kathmandu"] },
  ]);
  const { rows: [synPlace] } = await app.admin.query<{ revision: number }>(
    `SELECT revision FROM geographic_place WHERE place_key = 'lakeside' AND provenance = 'reviewed-synthetic-fixture' LIMIT 1`,
  );
  const { rows: [synBranch] } = await app.admin.query<{ id: string }>(
    `INSERT INTO supplier_operating_location (organization_id, revision, place_key, place_revision, location_provenance, approved_at)
     VALUES ($1, 1, 'lakeside', $2, 'reviewed-synthetic-fixture', clock_timestamp()) RETURNING id`,
    [synSup.organizationId, synPlace!.revision],
  );
  await expect(
    app.admin.query(
      `INSERT INTO geographic_match_candidate (job_id, organization_id, location_id, anchor, distance_metres, status)
       VALUES ($1, $2, $3, 'service', 100, 'pending')`,
      [job!.id, synSup.organizationId, synBranch!.id],
    ),
  ).rejects.toMatchObject({ code: "23514" });

  // Verify mixed env fails closed
  vi.stubEnv("GHUMIOO_GEO_FIXTURES", "automatic");
  expect(realWorldMatchingMode()).toBeUndefined();
  vi.stubEnv("GHUMIOO_GEO_FIXTURES", "");
  expect(realWorldMatchingMode()).toBe("automatic");
});
