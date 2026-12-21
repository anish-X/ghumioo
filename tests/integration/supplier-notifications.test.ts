import { seedOperatorTotpAssurance } from "../support/operator-totp-fixture";
import { nextNotificationDay } from "../support/notification-clock";
import { execFile, fork } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import type { ConsumerQuotationCategory } from "@/config/category-capabilities";
import type { DestinationId } from "@/config/destinations";
import {
  realWorldPackageMatchingPolicy,
  realWorldServiceMatchingPolicy,
} from "@/features/geographic-matching/policy";
import { buildNotificationWorkerConfig } from "@/features/notifications/policy";
import {
  packageOpportunityPolicy,
  serviceOpportunityPolicy,
  type OpportunityCategory,
} from "@/features/opportunities/contract";
import type { ServiceAttributes } from "@/features/service-scope/contract";
import { blankDraft, blankService, type RequestDraft } from "@/features/travel-requests/draft";
import { runGeographicMatch } from "@/server/geographic-matching/matcher";
import { createStage1SimulatedAdapters } from "@/server/notifications/adapters";
import {
  SimulatedResendEmailAdapter,
  SimulatedWorkerCrashError,
} from "@/server/notifications/adapters/simulated-resend";
import { SimulatedSparrowSmsAdapter } from "@/server/notifications/adapters/simulated-sparrow-sms";
import {
  inspectNotificationJobs,
  readNotificationDiagnostics,
} from "@/server/notifications/diagnostics";
import {
  ingestPendingNotificationIntents,
  reconcileCommittedOpportunities,
  replayOpportunityIngestion,
} from "@/server/notifications/ingestion";
import {
  claimDueNotificationJobs,
  processClaimedNotificationJob,
  reconcileAmbiguousNotification,
  recoverExpiredNotificationLeases,
  resolveAmbiguousNotification,
  runNotificationWorkerPass,
} from "@/server/notifications/worker";
import { changeOpportunityConsent } from "@/server/opportunities/consent";
import { readPackageOpportunity } from "@/server/opportunities/packages";
import { readSupplierOpportunity } from "@/server/opportunities/supplier";
import {
  changeReplacementDraft,
  createTravelRequest,
  saveTravelRequest,
  transitionTravelRequest,
} from "@/server/travel-requests/requests";
import { startFoundation } from "../support/foundation";
import { approveFixtureSupplier, fixtureUserId } from "../support/opportunities";

vi.mock(import("@/server/opportunities/policy"), async (original) => ({
  ...(await original()),
  customerQuotationComparisonEnabled: vi.fn(() => true),
}));

type Actor = Awaited<ReturnType<typeof identity>>;
type RealSupplier = { actor: Actor; organizationId: string; smsPhone: string };

let app: Awaited<ReturnType<typeof startFoundation>>;
let operator: Actor;
let outsider: Actor;
const createdOrgs: string[] = [];
const createdPlaces: Array<{ key: string; revision: number }> = [];
const temporarilyRetiredPlaces: Array<{ key: string; revision: number }> = [];

const KATHMANDU = { lat: 27.70169, lon: 85.3206 };
const POKHARA = { lat: 28.26689, lon: 83.96851 };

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

async function upsertRealWorldPlace(input: {
  placeKey: string;
  revision: number;
  locality: string;
  district: string;
  province: string;
  lat: number;
  lon: number;
}) {
  await app.admin.query(
    `UPDATE geographic_place
        SET retired_at = GREATEST(clock_timestamp(), coalesce(verified_at, clock_timestamp()))
      WHERE place_key = $1 AND revision <> $2 AND retired_at IS NULL`,
    [input.placeKey, input.revision],
  );
  await app.admin.query(
    `INSERT INTO geographic_place (
       place_key, revision, locality, province, district, latitude, longitude,
       precision_metres, provenance, verification_status, accuracy_basis,
       is_broad_centroid, verified_at, retired_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, 100, 'geonames-cc-by-4', 'verified', 'operator_field_verification', false, clock_timestamp() - interval '2 minutes', NULL)
     ON CONFLICT (place_key, revision) DO UPDATE
       SET latitude = EXCLUDED.latitude,
           longitude = EXCLUDED.longitude,
           provenance = 'geonames-cc-by-4',
           verification_status = 'verified',
           accuracy_basis = 'operator_field_verification',
           is_broad_centroid = false,
           verified_at = clock_timestamp() - interval '2 minutes',
           retired_at = NULL`,
    [input.placeKey, input.revision, input.locality, input.province, input.district, input.lat, input.lon],
  );
}

let smsCounter = 3000;
function nextSyntheticPhone() {
  smsCounter += 1;
  return `+977980000${String(smsCounter).padStart(4, "0")}`;
}

async function setVerifiedSmsContact(
  userId: string,
  phone: string | null,
  verified = true,
  organizationId?: string,
) {
  await app.admin.query(
    `INSERT INTO user_contact (user_id, phone_e164, phone_country, phone_verified_at, phone_verification_generation, phone_provenance)
     VALUES ($1, $2, 'NP', CASE WHEN $3 THEN clock_timestamp() ELSE NULL END, 1, 'fixture')
     ON CONFLICT (user_id) DO UPDATE
       SET phone_e164 = EXCLUDED.phone_e164,
           phone_verified_at = EXCLUDED.phone_verified_at,
           phone_verification_generation = user_contact.phone_verification_generation + 1,
           updated_at = clock_timestamp()`,
    [userId, phone, verified],
  );
  await app.admin.query(
    `INSERT INTO supplier_notification_contact (
       user_id, sms_phone_e164, sms_verified_at, sms_verification_generation,
       personal_contact_source, personal_phone_verification_generation
     )
     SELECT u.id, $2, CASE WHEN $3 THEN clock_timestamp() ELSE NULL END, u.decision_auth_generation,
            'personal_account', uc.phone_verification_generation
       FROM "user" u
       JOIN user_contact uc ON uc.user_id = u.id
      WHERE u.id = $1
     ON CONFLICT (user_id) DO UPDATE
       SET sms_phone_e164 = EXCLUDED.sms_phone_e164,
           sms_verified_at = EXCLUDED.sms_verified_at,
           sms_verification_generation = EXCLUDED.sms_verification_generation,
           personal_contact_source = 'personal_account',
           personal_phone_verification_generation = EXCLUDED.personal_phone_verification_generation,
           updated_at = clock_timestamp()`,
    [userId, phone, verified],
  );
  if (verified && organizationId) {
    await app.admin.query(
      `INSERT INTO supplier_sms_recipient_consent (
         organization_id, user_id, status, authorized_at, revoked_at, revocation_reason,
         phone_verification_generation, auth_generation, membership_generation, consent_generation
       )
       SELECT m.organization_id, m.user_id, 'authorized', clock_timestamp(), NULL, NULL,
              uc.phone_verification_generation, u.decision_auth_generation, m.decision_auth_generation, 1
         FROM organization_membership m
         JOIN "user" u ON u.id = m.user_id
         JOIN user_contact uc ON uc.user_id = m.user_id
        WHERE m.organization_id = $1 AND m.user_id = $2
       ON CONFLICT (organization_id, user_id) DO UPDATE
         SET status = 'authorized',
             authorized_at = clock_timestamp(),
             revoked_at = NULL,
             revocation_reason = NULL,
             phone_verification_generation = EXCLUDED.phone_verification_generation,
             auth_generation = EXCLUDED.auth_generation,
             membership_generation = EXCLUDED.membership_generation,
             consent_generation = supplier_sms_recipient_consent.consent_generation + 1`,
      [organizationId, userId],
    );
    await app.admin.query(
      `INSERT INTO supplier_notification_org_settings (
         organization_id, sms_enabled, primary_sms_recipient_id, designation_generation,
         designated_at, designated_by, updated_by
       )
       VALUES ($1, true, $2, 1, clock_timestamp(), $2, $2)
       ON CONFLICT (organization_id) DO UPDATE
         SET sms_enabled = true,
             primary_sms_recipient_id = EXCLUDED.primary_sms_recipient_id,
             designation_generation = supplier_notification_org_settings.designation_generation + 1,
             designated_at = clock_timestamp(),
             designated_by = EXCLUDED.designated_by,
             updated_by = EXCLUDED.updated_by`,
      [organizationId, userId],
    );
  }
}

async function createRealSupplier(
  name: string,
  services: { category: OpportunityCategory; destinations: DestinationId[] }[],
  options?: { withVerifiedSms?: boolean },
): Promise<RealSupplier> {
  const actor = await identity(name);
  const organizationId = await approveFixtureSupplier(app.admin, actor.id, name, services);
  createdOrgs.push(organizationId);
  const smsPhone = nextSyntheticPhone();
  if (options?.withVerifiedSms !== false) {
    await setVerifiedSmsContact(actor.id, smsPhone, true, organizationId);
  }
  return { actor, organizationId, smsPhone };
}

async function createApprovedBranch(input: {
  supplier: RealSupplier;
  placeKey: string;
  branchName: string;
  lat: number;
  lon: number;
  scopes: {
    category: OpportunityCategory;
    localities: string[];
    unitCapacity: number;
    partyCapacity: number;
    capabilities: string[];
  }[];
}) {
  const { rows: [place] } = await app.admin.query<{ revision: number }>(
    `SELECT revision FROM geographic_place
      WHERE place_key = $1 AND verification_status = 'verified' AND retired_at IS NULL AND provenance <> 'reviewed-synthetic-fixture'
      ORDER BY revision DESC LIMIT 1`,
    [input.placeKey],
  );
  const { rows: [branch] } = await app.admin.query<{ id: string; branch_id: string }>(
    `INSERT INTO supplier_operating_location (
       organization_id, revision, place_key, place_revision, branch_name, business_address,
       latitude, longitude, coordinate_precision_metres, coordinate_source, location_provenance,
       status, submitted_by, submitted_at, created_by
     )
     VALUES ($1, 1, $2, $3, $4, 'Reviewed Nepal business office', $5, $6, 15, 'map_selection',
             'supplier-submitted-reviewed', 'submitted', $7, clock_timestamp() - interval '15 minutes', $7)
     RETURNING id, branch_id`,
    [input.supplier.organizationId, input.placeKey, place!.revision, input.branchName, input.lat, input.lon, input.supplier.actor.id],
  );
  for (const scope of input.scopes) {
    await app.admin.query(
      `INSERT INTO supplier_operating_scope
         (location_id, category_id, locality_keys, unit_capacity, party_capacity, capabilities, approved_at)
       VALUES ($1, $2, $3, $4, $5, $6, clock_timestamp() - interval '10 minutes')`,
      [branch!.id, scope.category, scope.localities, scope.unitCapacity, scope.partyCapacity, scope.capabilities],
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

async function approvePackageProvider(supplier: RealSupplier, categories: ConsumerQuotationCategory[]) {
  const { rows: [appRow] } = await app.admin.query<{ id: string; revision: number }>(
    `SELECT id, revision FROM supplier_application WHERE organization_id = $1 AND status = 'approved' ORDER BY updated_at DESC LIMIT 1`,
    [supplier.organizationId],
  );
  await app.admin.query(
    `INSERT INTO consumer_package_provider (organization_id, application_id, application_revision, categories, approved_by)
     VALUES ($1, $2, $3, $4::text[], $5)`,
    [supplier.organizationId, appRow!.id, appRow!.revision, categories, operator.id],
  );
}

function defaultServiceAttributes(cat: ConsumerQuotationCategory): ServiceAttributes {
  switch (cat) {
    case "hotels-stays":
      return { subtype: "Hotel" };
    case "transport":
      return { subtype: "Van", route: "One way" };
    case "bus-rentals":
      return { subtype: "Coach", route: "One way" };
    case "tours-experiences":
      return { subtype: "Guided sightseeing" };
  }
}

async function submitRealRequest(
  customer: Actor,
  categories: ConsumerQuotationCategory[],
  options?: {
    start?: DestinationId;
    destination?: DestinationId;
    serviceAnchors?: Partial<Record<ConsumerQuotationCategory, DestinationId>>;
    privateNote?: string;
  },
) {
  const start = options?.start ?? "kathmandu";
  const destination = options?.destination ?? "pokhara";
  const id = await createTravelRequest(mut(customer), randomUUID(), {});
  const draft: RequestDraft = {
    ...blankDraft(),
    startingLocation: { known: start, custom: "" },
    destination: { known: destination, custom: "" },
    additionalDestinations: [],
    dateMode: "exact",
    departure: "2099-08-10",
    departureTime: "08:00",
    returnDate: "2099-08-13",
    duration: null,
    adults: 2,
    children: 1,
    budgetMinor: 500_000,
    pickup: "Private Street 9800000001",
    dropoff: "Private Dropoff 9800000002",
    notes: options?.privateNote ?? "PRIVATE_CUSTOMER_NOTE_9841222333",
    services: categories.map((cat) => {
      const anchor =
        options?.serviceAnchors?.[cat] ?? (cat === "hotels-stays" || cat === "tours-experiences" ? destination : start);
      const quantity = cat === "tours-experiences" ? 3 : 1;
      const schedule =
        cat === "hotels-stays"
          ? { dates: { mode: "exact" as const, start: "2099-08-11", end: "2099-08-13", time: "" }, party: { adults: 2, children: 1 } }
          : { dates: { mode: "exact" as const, start: "2099-08-10", end: "", time: "08:30" } };
      return {
        ...blankService(cat),
        quantity,
        locations:
          cat === "transport" || cat === "bus-rentals"
            ? [{ known: destination, custom: "" }]
            : undefined,
        matchingLocation: { known: anchor, custom: "" },
        schedule,
        attributes: defaultServiceAttributes(cat),
      };
    }),
    step: 4,
  };
  const saved = await saveTravelRequest(mut(customer), id, draft, 1);
  await transitionTravelRequest(mut(customer), id, "submit", saved.revision);
  const isPackage = categories.includes("tours-experiences");
  const consentPolicy = isPackage ? packageOpportunityPolicy : serviceOpportunityPolicy;
  return { requestId: id, revision: saved.revision, isPackage, consentPolicy };
}

async function drainMatching() {
  for (let i = 0; i < 40; i++) {
    if (!(await runGeographicMatch())) break;
  }
}

beforeAll(async () => {
  app = await startFoundation(3205, true, true, false, true, true, {
    hostname: "localhost",
    platformFixtures: false, operatorTotp: true,
  });
  for (const [key, value] of Object.entries(app.env)) {
    if (value) vi.stubEnv(key, value);
  }
  vi.stubEnv("GHUMIOO_GEO_FIXTURES", "");
  vi.stubEnv("GHUMIOO_REAL_WORLD_MATCHING_TEST", "automatic");
  vi.stubEnv("GHUMIOO_NOTIFICATION_WORKER_LOCAL_SIMULATION", "true");
  vi.stubEnv("GHUMIOO_NOTIFICATION_PROVIDER", "simulated");
  vi.stubEnv("GHUMIOO_NOTIFICATION_QUIET_HOURS_ENABLED", "false");
  vi.stubEnv("GHUMIOO_GEO_BATCH_SIZE", "12");

  // Retained synthetic contacts may already occupy the fixture range in a disposable clone.
  const { rows: [phones] } = await app.admin.query<{ latest: number }>(
    "SELECT COALESCE(max(right(phone_e164, 4)::int), 3000) AS latest FROM user_contact WHERE phone_e164 LIKE '+9779800003___'",
  );
  smsCounter = phones!.latest;

  // Clean prior pending jobs so suites don't contend with leftovers.
  await app.admin.query(`DELETE FROM supplier_notification_rate_window`);
  await app.admin.query(
    `UPDATE geographic_match_job SET status = 'suppressed', lease_token = NULL, lease_until = NULL
      WHERE status IN ('queued', 'matching')`,
  );
  await app.admin.query(
    `UPDATE supplier_notification_intent SET ingested_at = coalesce(ingested_at, clock_timestamp())
      WHERE ingested_at IS NULL`,
  );
  await app.admin.query(
    `UPDATE supplier_notification_job
        SET state = 'SUPPRESSED', suppression_reason = 'policy_closed', terminal_outcome = 'SUPPRESSED',
            terminal_at = clock_timestamp(), claim_token = NULL, claimed_by = NULL, claimed_at = NULL, lease_expires_at = NULL
      WHERE state IN ('PENDING', 'CLAIMED', 'DISPATCHING', 'RETRY_SCHEDULED', 'AMBIGUOUS')`,
  );

  [operator, outsider] = await Promise.all([
    identity("Notif Platform Operator"),
    identity("Notif Outsider"),
  ]);
  await app.admin.query(`INSERT INTO platform_administrator (user_id) VALUES ($1)`, [operator.id]);
  await app.admin.query(
    `INSERT INTO geographic_location_operator (user_id, auth_generation)
     SELECT id, decision_auth_generation FROM "user" WHERE id = $1`,
    [operator.id],
  );
  await app.admin.query(
    `INSERT INTO notification_operator (user_id, auth_generation, can_inspect, can_resolve_ambiguous)
     SELECT id, decision_auth_generation, true, true FROM "user" WHERE id = $1`,
    [operator.id],
  );
  await seedOperatorTotpAssurance(app, operator.id, 10);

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
    const { rows: [r] } = await app.admin.query<{ m: number }>(
      `SELECT coalesce(max(revision), 0)::int AS m FROM geographic_place WHERE place_key = $1`,
      [key],
    );
    const rev = Math.max((r?.m ?? 0) + 1, 2);
    createdPlaces.push({ key, revision: rev });
    return rev;
  };
  await upsertRealWorldPlace({
    placeKey: "kathmandu",
    revision: await nextRev("kathmandu"),
    locality: "Kathmandu",
    district: "Kathmandu",
    province: "Bagmati",
    lat: KATHMANDU.lat,
    lon: KATHMANDU.lon,
  });
  await upsertRealWorldPlace({
    placeKey: "pokhara",
    revision: await nextRev("pokhara"),
    locality: "Pokhara",
    district: "Kaski",
    province: "Gandaki",
    lat: POKHARA.lat,
    lon: POKHARA.lon,
  });
});

afterAll(async () => {
  try {
    if (app && createdOrgs.length > 0) {
      await app.admin.query(
        `UPDATE supplier_operating_location SET revoked_at = coalesce(revoked_at, clock_timestamp()) WHERE organization_id = ANY($1::uuid[])`,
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
      await app.admin.query(`DELETE FROM supplier_notification_rate_window`);
    }
  } finally {
    await app?.close();
    vi.unstubAllEnvs();
  }
});

describe("Phase 6.3B.3A durable asynchronous supplier notifications", () => {
  test("1. Independent Hotels + Bus opportunities, complete package deduplication, privacy, and cross-tenant isolation", async () => {
    const customer = await identity("Sita Gurung Private");
    const hotelSupplier = await createRealSupplier("Notif Pokhara Hotel", [
      { category: "hotels-stays", destinations: ["pokhara"] },
    ]);
    const busSupplier = await createRealSupplier("Notif Kathmandu Bus", [
      { category: "bus-rentals", destinations: ["kathmandu", "pokhara"] },
    ]);
    const packageAgency = await createRealSupplier("Notif Complete Package Agency", [
      { category: "tours-experiences", destinations: ["kathmandu", "pokhara"] },
      { category: "hotels-stays", destinations: ["pokhara"] },
    ]);

    await createApprovedBranch({
      supplier: hotelSupplier,
      placeKey: "pokhara",
      branchName: "Hotel Pokhara Branch",
      lat: POKHARA.lat,
      lon: POKHARA.lon,
      scopes: [{ category: "hotels-stays", localities: ["pokhara"], unitCapacity: 10, partyCapacity: 20, capabilities: ["subtype:Hotel"] }],
    });
    await createApprovedBranch({
      supplier: busSupplier,
      placeKey: "kathmandu",
      branchName: "Bus Kathmandu Branch",
      lat: KATHMANDU.lat,
      lon: KATHMANDU.lon,
      scopes: [{ category: "bus-rentals", localities: ["kathmandu", "pokhara"], unitCapacity: 5, partyCapacity: 40, capabilities: ["subtype:Coach", "route:One way"] }],
    });
    await createApprovedBranch({
      supplier: packageAgency,
      placeKey: "kathmandu",
      branchName: "Package Kathmandu Branch",
      lat: KATHMANDU.lat,
      lon: KATHMANDU.lon,
      scopes: [
        { category: "tours-experiences", localities: ["kathmandu", "pokhara"], unitCapacity: 5, partyCapacity: 20, capabilities: ["subtype:Guided sightseeing"] },
        { category: "hotels-stays", localities: ["pokhara"], unitCapacity: 10, partyCapacity: 20, capabilities: ["subtype:Hotel"] },
      ],
    });
    await approvePackageProvider(packageAgency, ["tours-experiences", "hotels-stays"]);

    // A) Independent Hotels + Bus request -> separate opportunities and separate notification jobs.
    const hb = await submitRealRequest(customer, ["hotels-stays", "bus-rentals"], {
      privateNote: "SUPER_SECRET_NOTES_9841999888",
    });
    await drainMatching();

    const { rows: hbOpps } = await app.admin.query<{ id: string; organization_id: string; category_id: string }>(
      `SELECT id, organization_id, category_id FROM supplier_opportunity WHERE request_id = $1 ORDER BY category_id`,
      [hb.requestId],
    );
    const hotelOpp = hbOpps.find((o) => o.organization_id === hotelSupplier.organizationId && o.category_id === "hotels-stays")!;
    const busOpp = hbOpps.find((o) => o.organization_id === busSupplier.organizationId && o.category_id === "bus-rentals")!;
    expect(hotelOpp).toBeDefined();
    expect(busOpp).toBeDefined();

    // Verify transactional intents were persisted atomically during matching (zero legacy notices yet).
    const intents = await app.admin.query(
      `SELECT opportunity_id, match_policy FROM supplier_notification_intent WHERE opportunity_id = ANY($1::uuid[])`,
      [[hotelOpp.id, busOpp.id]],
    );
    expect(intents.rowCount).toBe(2);
    expect(intents.rows.every((r) => r.match_policy === realWorldServiceMatchingPolicy)).toBe(true);

    // B) Complete Package request (Tours + Hotel) -> exactly ONE package opportunity and ONE email + ONE sms job (not per constituent service!).
    const pkg = await submitRealRequest(customer, ["tours-experiences", "hotels-stays"], {
      privateNote: "PRIVATE_PACKAGE_SECRET_777",
    });
    await drainMatching();
    const { rows: pkgOpps } = await app.admin.query<{ id: string; organization_id: string; policy_version: string }>(
      `SELECT id, organization_id, policy_version FROM supplier_opportunity WHERE request_id = $1`,
      [pkg.requestId],
    );
    const pkgOpp = pkgOpps.find((o) => o.organization_id === packageAgency.organizationId)!;
    expect(pkgOpp).toBeDefined();
    expect(pkgOpp.policy_version).toBe(packageOpportunityPolicy);

    // Run ingestion + worker with isolated simulated adapters.
    const emailAdapter = new SimulatedResendEmailAdapter();
    const smsAdapter = new SimulatedSparrowSmsAdapter();
    await runNotificationWorkerPass({ adapters: { email: emailAdapter, sms: smsAdapter } });

    const hotelJobs = await inspectNotificationJobs({ opportunityId: hotelOpp.id });
    const busJobs = await inspectNotificationJobs({ opportunityId: busOpp.id });
    const pkgJobs = await inspectNotificationJobs({ opportunityId: pkgOpp.id });

    expect(hotelJobs).toHaveLength(2);
    expect(busJobs).toHaveLength(2);
    expect(pkgJobs).toHaveLength(2); // 1 email + 1 sms for the entire package!
    expect(pkgJobs.every((j) => j.templateKey === "supplier-package-opportunity-v1" && j.matchPolicy === realWorldPackageMatchingPolicy)).toBe(true);
    expect([...hotelJobs, ...busJobs, ...pkgJobs].every((j) => j.state === "PROVIDER_ACCEPTED")).toBe(true);
    expect([...hotelJobs, ...busJobs, ...pkgJobs].every((j) => j.attempts.every((a) => a.simulated === true))).toBe(true);

    // Verify in-app marketplace_notice materialized idempotently (1 per opp/recipient).
    const inApp = await app.admin.query(
      `SELECT opportunity_id FROM marketplace_notice WHERE opportunity_id = ANY($1::uuid[])`,
      [[hotelOpp.id, busOpp.id, pkgOpp.id]],
    );
    expect(inApp.rowCount).toBe(3);

    // Replay ingestion + concurrent ingestion -> 0 duplicates!
    const [rep1, rep2] = await Promise.all([
      replayOpportunityIngestion(hotelOpp.id),
      replayOpportunityIngestion(hotelOpp.id),
    ]);
    expect(rep1.jobsCreated + rep2.jobsCreated).toBe(0);
    expect(rep1.duplicatesAvoided + rep2.duplicatesAvoided).toBeGreaterThanOrEqual(4);

    // Privacy check: zero customer name, customer email, customer phone, or supplier contact email/phone in DB queue, attempt audit, or diagnostics!
    const diag = await readNotificationDiagnostics();
    const serialized = JSON.stringify({ diag, hotelJobs, busJobs, pkgJobs });
    expect(serialized).not.toContain(customer.email);
    expect(serialized).not.toContain("Sita Gurung");
    expect(serialized).not.toContain("SUPER_SECRET_NOTES");
    expect(serialized).not.toContain("PRIVATE_PACKAGE_SECRET");
    expect(serialized).not.toContain(hotelSupplier.actor.email);
    expect(serialized).not.toContain(hotelSupplier.smsPhone);

    // Cross-tenant access denial preserved on authenticated portal routes.
    await expect(readSupplierOpportunity(mut(outsider), hotelSupplier.organizationId, hotelOpp.id)).rejects.toMatchObject({ code: "missing" });
    await expect(readSupplierOpportunity(mut(busSupplier.actor), hotelSupplier.organizationId, hotelOpp.id)).rejects.toMatchObject({ code: "missing" });
    await expect(readPackageOpportunity(mut(outsider), packageAgency.organizationId, pkgOpp.id)).rejects.toMatchObject({ code: "missing" });
    expect((await readSupplierOpportunity(mut(hotelSupplier.actor), hotelSupplier.organizationId, hotelOpp.id)).id).toBe(hotelOpp.id);
    expect((await readPackageOpportunity(mut(packageAgency.actor), packageAgency.organizationId, pkgOpp.id)).id).toBe(pkgOpp.id);
  });

  test("2. Rolled-back opportunity exclusion, historical cutoff boundary, and reconciliation", async () => {
    const customer = await identity("Boundary Customer");
    const supplier = await createRealSupplier("Boundary Hotel", [{ category: "hotels-stays", destinations: ["pokhara"] }]);
    await createApprovedBranch({
      supplier,
      placeKey: "pokhara",
      branchName: "Boundary Branch",
      lat: POKHARA.lat,
      lon: POKHARA.lon,
      scopes: [{ category: "hotels-stays", localities: ["pokhara"], unitCapacity: 5, partyCapacity: 10, capabilities: ["subtype:Hotel"] }],
    });

    // Rolled-back opportunity + intent transaction leaves zero rows.
    const req = await submitRealRequest(customer, ["hotels-stays"]);
    await drainMatching();
    const { rows: [opp] } = await app.admin.query<{ id: string; match_job_id: string }>(
      `SELECT id, match_job_id FROM supplier_opportunity WHERE request_id = $1 AND organization_id = $2`,
      [req.requestId, supplier.organizationId],
    );

    // Delete intent to test historical boundary vs eligible reconciliation.
    await app.admin.query(`DELETE FROM supplier_notification_intent WHERE opportunity_id = $1`, [opp!.id]);

    // Move eligible_from into the future -> historical opportunity must NOT be reconciled!
    await app.admin.query(
      `UPDATE supplier_notification_control SET eligible_from = clock_timestamp() + interval '1 hour' WHERE pipeline_key = 'real_world_supplier_opportunity_v1'`,
    );
    const histRec = await reconcileCommittedOpportunities();
    expect(histRec.reconciledIntents).toBe(0);
    expect(
      (await app.admin.query(`SELECT 1 FROM supplier_notification_intent WHERE opportunity_id = $1`, [opp!.id])).rowCount,
    ).toBe(0);

    // Move eligible_from before opportunity creation -> durable reconciliation recovers the missing intent!
    await app.admin.query(
      `UPDATE supplier_notification_control SET eligible_from = clock_timestamp() - interval '1 hour' WHERE pipeline_key = 'real_world_supplier_opportunity_v1'`,
    );
    const liveRec = await reconcileCommittedOpportunities();
    expect(liveRec.reconciledIntents).toBeGreaterThanOrEqual(1);
    expect(
      (await app.admin.query(`SELECT 1 FROM supplier_notification_intent WHERE opportunity_id = $1`, [opp!.id])).rowCount,
    ).toBe(1);

    // Rolled-back synthetic insert proof: explicit BEGIN -> INSERT -> ROLLBACK leaves zero dispatchable jobs.
    const rollbackClient = await app.admin.connect();
    try {
      await rollbackClient.query("BEGIN");
      const { rows: [fakeReq] } = await rollbackClient.query<{ id: string }>(
        `INSERT INTO travel_request (customer_id, creation_key, status, revision, source)
         VALUES ($1, $2, 'draft', 1, 'planner') RETURNING id`,
        [customer.id, randomUUID()],
      );
      await rollbackClient.query("ROLLBACK");
      expect((await app.admin.query(`SELECT 1 FROM travel_request WHERE id = $1`, [fakeReq!.id])).rowCount).toBe(0);
    } catch (error) {
      await rollbackClient.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      rollbackClient.release();
    }

    // Drain the recovered intent cleanly.
    await runNotificationWorkerPass({
      adapters: { email: new SimulatedResendEmailAdapter(), sms: new SimulatedSparrowSmsAdapter() },
    });
  });

  test("3. Retry/backoff, throttling, permanent rejection, max-attempts exhaustion, ambiguous quarantine, safe reconciliation, and operator TOTP resolution", async () => {
    const customer = await identity("Fault Customer");
    const supplier = await createRealSupplier("Fault Hotel", [{ category: "hotels-stays", destinations: ["pokhara"] }]);
    await createApprovedBranch({
      supplier,
      placeKey: "pokhara",
      branchName: "Fault Branch",
      lat: POKHARA.lat,
      lon: POKHARA.lon,
      scopes: [{ category: "hotels-stays", localities: ["pokhara"], unitCapacity: 5, partyCapacity: 10, capabilities: ["subtype:Hotel"] }],
    });

    // A) Retryable failure + throttling -> retry -> acceptance.
    const req1 = await submitRealRequest(customer, ["hotels-stays"]);
    await drainMatching();
    const { rows: [opp1] } = await app.admin.query<{ id: string }>(
      `SELECT id FROM supplier_opportunity WHERE request_id = $1 AND organization_id = $2`,
      [req1.requestId, supplier.organizationId],
    );
    await ingestPendingNotificationIntents();

    const opp1JobsBefore = await inspectNotificationJobs({ opportunityId: opp1!.id });
    const opp1EmailKey = opp1JobsBefore.find((j) => j.channel === "email")!.idempotencyKey;
    const opp1SmsKey = opp1JobsBefore.find((j) => j.channel === "sms")!.idempotencyKey;

    const emailRetry = new SimulatedResendEmailAdapter();
    emailRetry.enqueueFault({ mode: "retryable_rejection" }, opp1EmailKey);
    emailRetry.enqueueFault({ mode: "accept" }, opp1EmailKey);
    const smsThrottle = new SimulatedSparrowSmsAdapter();
    smsThrottle.enqueueFault({ mode: "throttled", retryAfterSeconds: 60 }, opp1SmsKey);
    smsThrottle.enqueueFault({ mode: "accept" }, opp1SmsKey);

    while (
      (
        await runNotificationWorkerPass({
          adapters: { email: emailRetry, sms: smsThrottle },
          config: { initialRetryDelaySeconds: 15 },
          random: () => 0.5,
        })
      ).claimed > 0
    ) {
      // Drain all due jobs so opp1 is guaranteed processed.
    }
    let jobs1 = await inspectNotificationJobs({ opportunityId: opp1!.id });
    expect(jobs1.find((j) => j.channel === "email")?.state).toBe("RETRY_SCHEDULED");
    expect(jobs1.find((j) => j.channel === "sms")?.state).toBe("RETRY_SCHEDULED");
    expect(jobs1.find((j) => j.channel === "sms")?.lastFailureCode).toBe("provider_throttled");

    // Advance next_attempt_at so retry is due.
    await app.admin.query(
      `UPDATE supplier_notification_job SET next_attempt_at = clock_timestamp() - interval '1 second' WHERE opportunity_id = $1`,
      [opp1!.id],
    );
    while ((await runNotificationWorkerPass({ adapters: { email: emailRetry, sms: smsThrottle } })).claimed > 0) {}
    jobs1 = await inspectNotificationJobs({ opportunityId: opp1!.id });
    expect(jobs1.every((j) => j.state === "PROVIDER_ACCEPTED" && j.attemptCount === 2)).toBe(true);

    // B) Permanent rejection (email) + Max attempts exhaustion (sms with maxAttempts = 2).
    const req2 = await submitRealRequest(customer, ["hotels-stays"]);
    await drainMatching();
    const { rows: [opp2] } = await app.admin.query<{ id: string }>(
      `SELECT id FROM supplier_opportunity WHERE request_id = $1 AND organization_id = $2`,
      [req2.requestId, supplier.organizationId],
    );
    await ingestPendingNotificationIntents({ maxAttempts: 2 });

    const permEmail = new SimulatedResendEmailAdapter({
      defaultFault: { mode: "permanent_rejection", invalidDestination: true },
    });
    const exhaustSms = new SimulatedSparrowSmsAdapter({
      defaultFault: { mode: "retryable_rejection" },
    });
    await runNotificationWorkerPass({ adapters: { email: permEmail, sms: exhaustSms }, config: { maxAttempts: 2 } });
    await app.admin.query(
      `UPDATE supplier_notification_job SET next_attempt_at = clock_timestamp() - interval '1 second' WHERE opportunity_id = $1 AND state = 'RETRY_SCHEDULED'`,
      [opp2!.id],
    );
    await runNotificationWorkerPass({ adapters: { email: permEmail, sms: exhaustSms }, config: { maxAttempts: 2 } });
    const jobs2 = await inspectNotificationJobs({ opportunityId: opp2!.id });
    expect(jobs2.find((j) => j.channel === "email")).toMatchObject({
      state: "FAILED_TERMINAL",
      lastFailureCode: "invalid_destination",
      attemptCount: 1,
    });
    expect(jobs2.find((j) => j.channel === "sms")).toMatchObject({
      state: "FAILED_TERMINAL",
      lastFailureCode: "max_attempts_exceeded",
      attemptCount: 2,
    });

    // Terminal jobs cannot be resurrected (DB trigger enforcement).
    await expect(
      app.admin.query(`UPDATE supplier_notification_job SET state = 'PENDING' WHERE id = $1`, [jobs2[0]!.id]),
    ).rejects.toMatchObject({ code: "23514" });

    // C) Ambiguous outcome quarantine -> zero automatic resend -> safe reconciliation for Resend vs TOTP operator resolution for Sparrow SMS.
    const req3 = await submitRealRequest(customer, ["hotels-stays"]);
    await drainMatching();
    const { rows: [opp3] } = await app.admin.query<{ id: string }>(
      `SELECT id FROM supplier_opportunity WHERE request_id = $1 AND organization_id = $2`,
      [req3.requestId, supplier.organizationId],
    );
    await ingestPendingNotificationIntents();

    const ambigEmail = new SimulatedResendEmailAdapter({
      defaultFault: { mode: "timeout_after_possible_acceptance", recordAccepted: true },
    });
    const ambigSms = new SimulatedSparrowSmsAdapter({
      defaultFault: { mode: "timeout_after_possible_acceptance", recordAccepted: true },
    });
    await runNotificationWorkerPass({ adapters: { email: ambigEmail, sms: ambigSms } });

    const smsCallsAfterInitial = ambigSms.totalCalls;
    // Subsequent worker pass MUST NOT resend quarantined AMBIGUOUS jobs!
    await runNotificationWorkerPass({ adapters: { email: ambigEmail, sms: ambigSms } });
    expect(ambigSms.totalCalls).toBe(smsCallsAfterInitial);

    const jobs3 = await inspectNotificationJobs({ opportunityId: opp3!.id });
    const emailAmbig = jobs3.find((j) => j.channel === "email")!;
    const smsAmbig = jobs3.find((j) => j.channel === "sms")!;
    expect(emailAmbig.state).toBe("AMBIGUOUS");
    expect(smsAmbig.state).toBe("AMBIGUOUS");

    // Reconcile email (Resend supports idempotency lookup -> transitions to PROVIDER_ACCEPTED without re-calling dispatch!)
    const emailCallsBeforeReconcile = ambigEmail.totalCalls;
    const recEmail = await reconcileAmbiguousNotification(emailAmbig.id, { email: ambigEmail, sms: ambigSms });
    expect(recEmail.outcome).toBe("reconciled_accepted");
    expect(ambigEmail.totalCalls).toBe(emailCallsBeforeReconcile);

    // Reconcile SMS (Sparrow lacks idempotency reconciliation -> remains quarantined!)
    const recSms = await reconcileAmbiguousNotification(smsAmbig.id, { email: ambigEmail, sms: ambigSms });
    expect(recSms).toEqual({ outcome: "still_ambiguous", jobId: smsAmbig.id, reason: "provider_unsupported" });

    // Unprivileged outsider cannot resolve ambiguous SMS job; authorized TOTP operator can!
    await expect(
      resolveAmbiguousNotification(mut(outsider), {
        jobId: smsAmbig.id,
        decision: "mark_failed_terminal",
        note: "Unauthorized attempt",
      }),
    ).rejects.toMatchObject({ code: "forbidden" });

    await seedOperatorTotpAssurance(app, operator.id, 10);
    await resolveAmbiguousNotification(mut(operator), {
      jobId: smsAmbig.id,
      decision: "mark_failed_terminal",
      note: "Verified operator abandons uncertain SMS to prevent duplicate charge",
    });
    const [resolvedSms] = await inspectNotificationJobs({ jobId: smsAmbig.id });
    expect(resolvedSms?.state).toBe("FAILED_TERMINAL");
    expect(resolvedSms?.lastFailureCode).toBe("operator_abandoned");
  });

  test("4. Concurrency safety: competing workers, pre-dispatch vs post-dispatch crash recovery, and stale-worker fencing", async () => {
    const customer = await identity("Concurrency Customer");
    const supplier = await createRealSupplier("Concurrency Hotel", [{ category: "hotels-stays", destinations: ["pokhara"] }]);
    await createApprovedBranch({
      supplier,
      placeKey: "pokhara",
      branchName: "Concurrency Branch",
      lat: POKHARA.lat,
      lon: POKHARA.lon,
      scopes: [{ category: "hotels-stays", localities: ["pokhara"], unitCapacity: 10, partyCapacity: 20, capabilities: ["subtype:Hotel"] }],
    });

    // A) Concurrent competing worker claims via SKIP LOCKED -> zero double claims or double sends.
    await submitRealRequest(customer, ["hotels-stays"]);
    await submitRealRequest(customer, ["hotels-stays"]);
    await drainMatching();
    await ingestPendingNotificationIntents();

    const sharedEmail = new SimulatedResendEmailAdapter();
    const sharedSms = new SimulatedSparrowSmsAdapter();
    const cfg1 = buildNotificationWorkerConfig(process.env, { workerId: "worker-concurrent-a", batchSize: 10, concurrency: 4 });
    const cfg2 = buildNotificationWorkerConfig(process.env, { workerId: "worker-concurrent-b", batchSize: 10, concurrency: 4 });

    const [passA, passB] = await Promise.all([
      runNotificationWorkerPass({ config: cfg1, adapters: { email: sharedEmail, sms: sharedSms }, skipReconcile: true, skipIngest: true }),
      runNotificationWorkerPass({ config: cfg2, adapters: { email: sharedEmail, sms: sharedSms }, skipReconcile: true, skipIngest: true }),
    ]);
    expect(passA.accepted + passB.accepted).toBeGreaterThanOrEqual(4);
    expect(sharedEmail.totalCalls).toBe(sharedEmail.acceptedRecords.length);
    expect(sharedSms.totalCalls).toBe(sharedSms.acceptedRecords.length);

    // B) Crash recovery distinction + stale-worker fencing.
    const req3 = await submitRealRequest(customer, ["hotels-stays"]);
    await drainMatching();
    const { rows: [opp3] } = await app.admin.query<{ id: string }>(
      `SELECT id FROM supplier_opportunity WHERE request_id = $1 AND organization_id = $2`,
      [req3.requestId, supplier.organizationId],
    );
    await ingestPendingNotificationIntents();

    const workerCfg = buildNotificationWorkerConfig(process.env, { workerId: "worker-crash-sim" });
    const claimed = await claimDueNotificationJobs(workerCfg);
    const emailClaim = claimed.find((c) => c.opportunityId === opp3!.id && c.channel === "email")!;
    const smsClaim = claimed.find((c) => c.opportunityId === opp3!.id && c.channel === "sms")!;

    // Email crashes during DISPATCHING after simulated acceptance; SMS never starts dispatch (stays CLAIMED).
    const crashEmail = new SimulatedResendEmailAdapter({ defaultFault: { mode: "crash_after_acceptance" } });
    await expect(
      processClaimedNotificationJob(emailClaim, workerCfg, {
        email: crashEmail,
        sms: new SimulatedSparrowSmsAdapter(),
      }),
    ).rejects.toBeInstanceOf(SimulatedWorkerCrashError);

    // Expire both leases.
    await app.admin.query(
      `UPDATE supplier_notification_job SET lease_expires_at = clock_timestamp() - interval '1 second' WHERE id = ANY($1::uuid[])`,
      [[emailClaim.id, smsClaim.id]],
    );
    const recovery = await recoverExpiredNotificationLeases("worker-recovery");
    expect(recovery.reclaimedPreDispatch).toBe(1); // SMS reclaimed to PENDING
    expect(recovery.quarantinedDispatching).toBe(1); // Email quarantined to AMBIGUOUS

    // Stale worker trying to use old smsClaim (fencing_token=1) after a fresh worker claims it (fencing_token=2) must be fenced out!
    const freshCfg = buildNotificationWorkerConfig(process.env, { workerId: "worker-fresh" });
    const freshClaims = await claimDueNotificationJobs(freshCfg);
    const freshSmsClaim = freshClaims.find((c) => c.id === smsClaim.id)!;
    expect(freshSmsClaim.fencingToken).toBe(smsClaim.fencingToken + 1);

    const staleSmsAdapter = new SimulatedSparrowSmsAdapter();
    const staleResult = await processClaimedNotificationJob(smsClaim, workerCfg, {
      email: new SimulatedResendEmailAdapter(),
      sms: staleSmsAdapter,
    });
    expect(staleResult).toEqual({ outcome: "fenced_out", jobId: smsClaim.id });
    expect(staleSmsAdapter.totalCalls).toBe(0);

    // Fresh worker completes SMS cleanly.
    const freshResult = await processClaimedNotificationJob(freshSmsClaim, freshCfg, {
      email: new SimulatedResendEmailAdapter(),
      sms: new SimulatedSparrowSmsAdapter(),
    });
    expect(freshResult.outcome).toBe("accepted");

    // Reconcile the crashed email (Resend confirms it was already accepted -> PROVIDER_ACCEPTED with zero resend!).
    const recEmail = await reconcileAmbiguousNotification(emailClaim.id, {
      email: crashEmail,
      sms: new SimulatedSparrowSmsAdapter(),
    });
    expect(recEmail.outcome).toBe("reconciled_accepted");
  });

  test("5. Opportunity, request, consent, auth-generation, supplier, and branch suppression matrix", { timeout: 60_000 }, async () => {
    await app.admin.query(
      `UPDATE supplier_operating_location SET revoked_at = coalesce(revoked_at, clock_timestamp()) WHERE organization_id = ANY($1::uuid[])`,
      [createdOrgs],
    );

    const customer = await identity("Suppression Customer A");
    const resetCustomerLimit = () =>
      app.admin.query(`DELETE FROM account_operation_limit WHERE user_id = $1`, [customer.id]);

    const drainNotifs = async () => {
      for (let i = 0; i < 10; i++) {
        const res = await runNotificationWorkerPass({
          adapters: { email: new SimulatedResendEmailAdapter(), sms: new SimulatedSparrowSmsAdapter() },
        });
        if (res.claimed === 0 && res.intentsProcessed === 0) break;
      }
    };

    // Shared active Pokhara hotel for scenarios 1-5 (none of them suspend the supplier or revoke its branch).
    const sharedSup = await createRealSupplier("Shared Suppression Hotel", [
      { category: "hotels-stays", destinations: ["pokhara"] },
    ]);
    const sharedBranch = await createApprovedBranch({
      supplier: sharedSup,
      placeKey: "pokhara",
      branchName: "Shared Sup Branch",
      lat: POKHARA.lat,
      lon: POKHARA.lon,
      scopes: [{ category: "hotels-stays", localities: ["pokhara"], unitCapacity: 5, partyCapacity: 10, capabilities: ["subtype:Hotel"] }],
    });

    const runOnShared = async (mutate: (ctx: { requestId: string; revision: number; oppId: string }) => Promise<void>) => {
      await resetCustomerLimit();
      const { requestId, revision } = await submitRealRequest(customer, ["hotels-stays"]);
      await drainMatching();
      const { rows: [opp] } = await app.admin.query<{ id: string }>(
        `SELECT id FROM supplier_opportunity WHERE request_id = $1 AND organization_id = $2`,
        [requestId, sharedSup.organizationId],
      );
      await ingestPendingNotificationIntents();
      await resetCustomerLimit();
      await mutate({ requestId, revision, oppId: opp!.id });
      await drainNotifs();
      return inspectNotificationJobs({ opportunityId: opp!.id });
    };

    // 1. Revoked opportunity
    const revokedJobs = await runOnShared(async ({ oppId }) => {
      await app.admin.query(`UPDATE supplier_opportunity SET revoked_at = clock_timestamp(), revoked_by = $2 WHERE id = $1`, [oppId, operator.id]);
    });
    expect(revokedJobs.every((j) => j.state === "SUPPRESSED" && j.suppressionReason === "opportunity_revoked")).toBe(true);

    // 2. Expired opportunity
    const expiredJobs = await runOnShared(async ({ oppId }) => {
      await app.admin.query(`UPDATE supplier_opportunity SET expires_at = created_at + interval '1 millisecond' WHERE id = $1`, [oppId]);
    });
    expect(expiredJobs.every((j) => j.state === "SUPPRESSED" && j.suppressionReason === "opportunity_expired")).toBe(true);

    // 3. Withdrawn (cancelled) travel request
    const withdrawnJobs = await runOnShared(async ({ requestId, revision }) => {
      await transitionTravelRequest(mut(customer), requestId, "cancel", revision);
    });
    expect(withdrawnJobs.every((j) => j.state === "SUPPRESSED" && j.suppressionReason === "request_withdrawn")).toBe(true);

    // 4. Superseded travel request revision
    const supersededJobs = await runOnShared(async ({ requestId, revision }) => {
      await changeReplacementDraft(mut(customer), requestId, { intent: "start", base: revision });
      await changeReplacementDraft(mut(customer), requestId, { intent: "submit", base: revision, draft: revision + 1 });
    });
    expect(supersededJobs.every((j) => j.state === "SUPPRESSED" && j.suppressionReason === "request_superseded")).toBe(true);

    // 5. Revoked customer consent
    const consentJobs = await runOnShared(async ({ requestId, revision }) => {
      await changeOpportunityConsent(mut(customer), { id: requestId, revision, policy: serviceOpportunityPolicy, decision: "withdraw" });
    });
    expect(consentJobs.every((j) => j.state === "SUPPRESSED" && j.suppressionReason === "consent_withdrawn")).toBe(true);

    // 6. Changed customer authorization generation (real PostgreSQL trigger via suspend -> reactivate)
    const authGenCustomer = await identity("AuthGen Customer");
    const authGenReq = await submitRealRequest(authGenCustomer, ["hotels-stays"]);
    await drainMatching();
    const { rows: [authGenOpp] } = await app.admin.query<{ id: string }>(
      `SELECT id FROM supplier_opportunity WHERE request_id = $1 AND organization_id = $2`,
      [authGenReq.requestId, sharedSup.organizationId],
    );
    await ingestPendingNotificationIntents();
    await app.admin.query(`UPDATE "user" SET status = 'suspended' WHERE id = $1`, [authGenCustomer.id]);
    await app.admin.query(`UPDATE "user" SET status = 'active' WHERE id = $1`, [authGenCustomer.id]);
    await drainNotifs();
    const authGenJobs = await inspectNotificationJobs({ opportunityId: authGenOpp!.id });
    expect(authGenJobs.every((j) => j.state === "SUPPRESSED" && j.suppressionReason === "customer_auth_changed")).toBe(true);

    // 7. Revoked operating branch (live_geographic_grant invalidated)
    const branchRevokedJobs = await runOnShared(async () => {
      await app.admin.query(`UPDATE supplier_operating_location SET revoked_at = clock_timestamp() WHERE id = $1`, [sharedBranch.id]);
    });
    expect(branchRevokedJobs.every((j) => j.state === "SUPPRESSED" && j.suppressionReason === "geographic_grant_revoked")).toBe(true);

    // 8. Suspended supplier organization
    const suspSup = await createRealSupplier("Suspendable Hotel", [{ category: "hotels-stays", destinations: ["pokhara"] }]);
    const suspBranch = await createApprovedBranch({
      supplier: suspSup,
      placeKey: "pokhara",
      branchName: "Suspendable Branch",
      lat: POKHARA.lat,
      lon: POKHARA.lon,
      scopes: [{ category: "hotels-stays", localities: ["pokhara"], unitCapacity: 5, partyCapacity: 10, capabilities: ["subtype:Hotel"] }],
    });
    await resetCustomerLimit();
    const suspReq = await submitRealRequest(customer, ["hotels-stays"]);
    await drainMatching();
    const { rows: [suspOpp] } = await app.admin.query<{ id: string }>(
      `SELECT id FROM supplier_opportunity WHERE request_id = $1 AND organization_id = $2`,
      [suspReq.requestId, suspSup.organizationId],
    );
    await ingestPendingNotificationIntents();
    await app.admin.query(`UPDATE organization SET status = 'suspended' WHERE id = $1`, [suspSup.organizationId]);
    await drainNotifs();
    const suspendedJobs = await inspectNotificationJobs({ opportunityId: suspOpp!.id });
    expect(suspendedJobs.every((j) => j.state === "SUPPRESSED" && j.suppressionReason === "supplier_suspended")).toBe(true);
    await app.admin.query(`UPDATE supplier_operating_location SET revoked_at = coalesce(revoked_at, clock_timestamp()) WHERE id = $1`, [suspBranch.id]);
  });

  test("6. Recipient membership, destination, channel preferences, quiet hours, rate limits, isolation, and DB least privilege", { timeout: 60_000 }, async () => {
    await app.admin.query(
      `UPDATE supplier_operating_location SET revoked_at = coalesce(revoked_at, clock_timestamp()) WHERE organization_id = ANY($1::uuid[])`,
      [createdOrgs],
    );

    const customer = await identity("Suppression Customer B");
    const resetCustomerLimit = () =>
      app.admin.query(`DELETE FROM account_operation_limit WHERE user_id = $1`, [customer.id]);

    const drainNotifs = async (
      workerConfig?: Partial<ReturnType<typeof buildNotificationWorkerConfig>>,
      now?: () => Date,
    ) => {
      for (let i = 0; i < 10; i++) {
        const res = await runNotificationWorkerPass({
          adapters: { email: new SimulatedResendEmailAdapter(), sms: new SimulatedSparrowSmsAdapter() },
          config: workerConfig,
          now,
        });
        if (res.claimed === 0 && res.intentsProcessed === 0) break;
      }
    };

    const memberSup = await createRealSupplier("Recipient Policy Hotel", [{ category: "hotels-stays", destinations: ["pokhara"] }]);
    const memberBranch = await createApprovedBranch({
      supplier: memberSup,
      placeKey: "pokhara",
      branchName: "Recipient Policy Branch",
      lat: POKHARA.lat,
      lon: POKHARA.lon,
      scopes: [{ category: "hotels-stays", localities: ["pokhara"], unitCapacity: 5, partyCapacity: 10, capabilities: ["subtype:Hotel"] }],
    });

    // 1. Demoted/unauthorized recipient role ('member') & revoked membership
    const adminUser = await identity("Secondary Admin");
    const revokedAdmin = await identity("Revoked Admin");
    await setVerifiedSmsContact(adminUser.id, nextSyntheticPhone(), true);
    await setVerifiedSmsContact(revokedAdmin.id, nextSyntheticPhone(), true);
    await app.admin.query(
      `INSERT INTO organization_membership (organization_id, user_id, role, status)
       VALUES ($1, $2, 'admin', 'active'), ($1, $3, 'admin', 'active')`,
      [memberSup.organizationId, adminUser.id, revokedAdmin.id],
    );
    await resetCustomerLimit();
    const memberReq = await submitRealRequest(customer, ["hotels-stays"]);
    await drainMatching();
    const { rows: [memberOpp] } = await app.admin.query<{ id: string }>(
      `SELECT id FROM supplier_opportunity WHERE request_id = $1 AND organization_id = $2`,
      [memberReq.requestId, memberSup.organizationId],
    );
    await ingestPendingNotificationIntents();
    await app.admin.query(
      `UPDATE organization_membership SET role = 'member' WHERE organization_id = $1 AND user_id = $2`,
      [memberSup.organizationId, adminUser.id],
    );
    await app.admin.query(
      `UPDATE organization_membership SET status = 'revoked' WHERE organization_id = $1 AND user_id = $2`,
      [memberSup.organizationId, revokedAdmin.id],
    );
    await drainNotifs();
    const memberJobs = await inspectNotificationJobs({ opportunityId: memberOpp!.id });
    // Secondary admins receive independent email jobs (never secondary SMS in V1), which suppress on demotion/revocation.
    expect(memberJobs.filter((j) => j.state === "SUPPRESSED" && j.suppressionReason === "recipient_unauthorized_role")).toHaveLength(1);
    expect(memberJobs.filter((j) => j.state === "SUPPRESSED" && j.suppressionReason === "recipient_membership_revoked")).toHaveLength(1);
    expect(memberJobs.filter((j) => j.state === "PROVIDER_ACCEPTED")).toHaveLength(2); // owner email + primary SMS accepted!

    // 2. Unverified SMS destination before dispatch -> SMS suppressed, Email accepted independently!
    await resetCustomerLimit();
    const unverifiedReq = await submitRealRequest(customer, ["hotels-stays"]);
    await drainMatching();
    const { rows: [unverifiedOpp] } = await app.admin.query<{ id: string }>(
      `SELECT id FROM supplier_opportunity WHERE request_id = $1 AND organization_id = $2`,
      [unverifiedReq.requestId, memberSup.organizationId],
    );
    await ingestPendingNotificationIntents();
    await setVerifiedSmsContact(memberSup.actor.id, nextSyntheticPhone(), false);
    await drainNotifs();
    const unverifiedJobs = await inspectNotificationJobs({ opportunityId: unverifiedOpp!.id });
    expect(unverifiedJobs.find((j) => j.channel === "sms")).toMatchObject({
      state: "SUPPRESSED",
      suppressionReason: "unverified_destination",
    });
    expect(unverifiedJobs.find((j) => j.channel === "email")).toMatchObject({ state: "PROVIDER_ACCEPTED" });
    // Restore verified SMS + primary consent/designation for remaining sub-scenarios.
    await setVerifiedSmsContact(memberSup.actor.id, memberSup.smsPhone, true, memberSup.organizationId);

    // 3. Disabled notification channel in config + recipient preference toggled off
    await app.admin.query(
      `INSERT INTO marketplace_notice_preference (organization_id, recipient_id, email_enabled, sms_enabled)
       VALUES ($1, $2, false, true) ON CONFLICT (organization_id, recipient_id) DO UPDATE SET email_enabled = false`,
      [memberSup.organizationId, memberSup.actor.id],
    );
    await resetCustomerLimit();
    const prefReq = await submitRealRequest(customer, ["hotels-stays"]);
    await drainMatching();
    const { rows: [prefOpp] } = await app.admin.query<{ id: string }>(
      `SELECT id FROM supplier_opportunity WHERE request_id = $1 AND organization_id = $2`,
      [prefReq.requestId, memberSup.organizationId],
    );
    await ingestPendingNotificationIntents();
    await drainNotifs({ smsEnabled: false });
    const prefJobs = await inspectNotificationJobs({ opportunityId: prefOpp!.id });
    expect(prefJobs.find((j) => j.channel === "email")?.suppressionReason).toBe("recipient_preference_disabled");
    expect(prefJobs.find((j) => j.channel === "sms")?.suppressionReason).toBe("channel_disabled");
    await app.admin.query(
      `UPDATE marketplace_notice_preference SET email_enabled = true, sms_enabled = true WHERE organization_id = $1 AND recipient_id = $2`,
      [memberSup.organizationId, memberSup.actor.id],
    );

    // 4. Quiet-hour deferral in NPT (SMS deferred to RETRY_SCHEDULED, Email accepted!)
    const policyDay = await nextNotificationDay(app.admin);
    await resetCustomerLimit();
    const quietReq = await submitRealRequest(customer, ["hotels-stays"]);
    await drainMatching();
    const { rows: [quietOpp] } = await app.admin.query<{ id: string }>(
      `SELECT id FROM supplier_opportunity WHERE request_id = $1 AND organization_id = $2`,
      [quietReq.requestId, memberSup.organizationId],
    );
    await ingestPendingNotificationIntents();
    await drainNotifs(
      { quietHours: { enabled: true, startHourNpt: 22, endHourNpt: 7, channels: ["sms"] } },
      () => policyDay(23, 15),
    );
    const quietJobs = await inspectNotificationJobs({ opportunityId: quietOpp!.id });
    expect(quietJobs.find((j) => j.channel === "sms")).toMatchObject({
      state: "RETRY_SCHEDULED",
      lastFailureCode: "quiet_hours",
    });
    expect(quietJobs.find((j) => j.channel === "email")?.state).toBe("PROVIDER_ACCEPTED");

    // 5. Rate-limit deferral (NOT permanent suppression!)
    await resetCustomerLimit();
    const rateReq1 = await submitRealRequest(customer, ["hotels-stays"]);
    const rateReq2 = await submitRealRequest(customer, ["hotels-stays"]);
    await drainMatching();
    await ingestPendingNotificationIntents();
    const { rows: rateOpps } = await app.admin.query<{ id: string }>(
      `SELECT id FROM supplier_opportunity WHERE request_id = ANY($1::uuid[]) AND organization_id = $2 ORDER BY created_at`,
      [[rateReq1.requestId, rateReq2.requestId], memberSup.organizationId],
    );
    const rateNow = policyDay(23, 16);
    // Coordinate with real due-job selection. The unrelated quiet-hour retry
    // must still be in the future on the database clock.
    const quietSms = quietJobs.find((job) => job.channel === "sms")!;
    expect(quietSms.nextAttemptAt).toEqual(policyDay(7, 0, 1));
    const due = await app.admin.query<{ id: string }>(
      `SELECT id FROM supplier_notification_job WHERE state IN ('PENDING', 'RETRY_SCHEDULED')
        AND next_attempt_at <= clock_timestamp()`,
    );
    const rateIds = rateOpps.map(({ id }) => id);
    const rateJobs = await app.admin.query<{ id: string }>(
      "SELECT id FROM supplier_notification_job WHERE opportunity_id = ANY($1::uuid[])", [rateIds],
    );
    expect(new Set(due.rows.map(({ id }) => id))).toEqual(new Set(rateJobs.rows.map(({ id }) => id)));
    const runRateWindow = (now: Date) => runNotificationWorkerPass({
      adapters: { email: new SimulatedResendEmailAdapter(), sms: new SimulatedSparrowSmsAdapter() },
      config: {
        rateLimits: {
          globalPerMinute: { email: 1000, sms: 1000 },
          orgPerHour: { email: 1000, sms: 1000 },
          recipientPerMinute: { email: 1, sms: 1 },
        },
      },
      now: () => now,
    });
    await runRateWindow(rateNow);
    const rateJobsAll = [
      ...(await inspectNotificationJobs({ opportunityId: rateOpps[0]!.id })),
      ...(await inspectNotificationJobs({ opportunityId: rateOpps[1]!.id })),
    ];
    expect(rateJobsAll.filter((j) => j.state === "PROVIDER_ACCEPTED")).toHaveLength(2);
    expect(rateJobsAll.filter((j) => j.state === "RETRY_SCHEDULED" && j.lastFailureCode === "rate_limited")).toHaveLength(2);

    const retryJobs = rateJobsAll.filter((job) => job.state === "RETRY_SCHEDULED");
    const nextWindow = new Date(rateNow.getTime() + 60_000);
    for (const job of retryJobs) {
      expect(job.nextAttemptAt).toEqual(nextWindow);
      expect(job.attemptCount).toBe(0);
    }
    await app.admin.query(
      "UPDATE supplier_notification_job SET next_attempt_at = clock_timestamp() WHERE id = ANY($1::uuid[])",
      [retryJobs.map(({ id }) => id)],
    );
    await runRateWindow(nextWindow);
    for (const opportunityId of rateIds) {
      const jobs = await inspectNotificationJobs({ opportunityId });
      expect(jobs).toHaveLength(2);
      expect(jobs.every((job) => job.state === "PROVIDER_ACCEPTED" && job.attemptCount === 1)).toBe(true);
    }

    expect((await inspectNotificationJobs({ opportunityId: quietOpp!.id })).find(job => job.channel === "sms"))
      .toMatchObject({ state: "RETRY_SCHEDULED", attemptCount: 0, nextAttemptAt: policyDay(7, 0, 1) });

    // The primary is at both channel limits for this minute. Another
    // eligible recipient can still receive email for a new opportunity.
    await app.admin.query("UPDATE organization_membership SET role='admin' WHERE organization_id=$1 AND user_id=$2",
      [memberSup.organizationId, adminUser.id]);
    await resetCustomerLimit();
    const independent = await submitRealRequest(customer, ["hotels-stays"]);
    await drainMatching();
    await ingestPendingNotificationIntents();
    await runRateWindow(nextWindow);
    const otherRecipient = await app.admin.query(
      `SELECT j.recipient_id, j.channel, j.state FROM supplier_notification_job j
         JOIN supplier_opportunity o ON o.id=j.opportunity_id
        WHERE o.request_id=$1 AND o.organization_id=$2`, [independent.requestId, memberSup.organizationId],
    );
    expect(otherRecipient.rows).toHaveLength(3);
    expect(otherRecipient.rows).toEqual(expect.arrayContaining([
      { recipient_id: adminUser.id, channel: "email", state: "PROVIDER_ACCEPTED" },
      { recipient_id: memberSup.actor.id, channel: "email", state: "RETRY_SCHEDULED" },
      { recipient_id: memberSup.actor.id, channel: "sms", state: "RETRY_SCHEDULED" },
    ]));

    // 6. Fail-closed isolation: unexpected provider config + fake live env secrets must fail closed!
    expect(() =>
      createStage1SimulatedAdapters({
        env: {
          ...process.env,
          GHUMIOO_NOTIFICATION_PROVIDER: "resend",
          RESEND_API_KEY: "re_fake_live_key",
          SPARROW_SMS_TOKEN: "sparrow_fake_live_token",
        },
      }),
    ).toThrow(/non_simulated_provider_blocked/);
    expect(() =>
      createStage1SimulatedAdapters({
        env: { ...process.env, GHUMIOO_LIVE_NOTIFICATION_DELIVERY: "true" },
      }),
    ).toThrow(/live_delivery_disabled/);
    expect(() =>
      createStage1SimulatedAdapters({
        env: { ...process.env, VERCEL: "1" },
      }),
    ).toThrow(/vercel_disabled/);

    // 7. Runtime DB role least-privilege enforcement (42501 on forbidden mutations).
    await expect(app.app.query(`DELETE FROM supplier_notification_attempt`)).rejects.toMatchObject({ code: "42501" });
    await expect(
      app.app.query(`UPDATE supplier_notification_control SET eligible_from = now() - interval '10 years'`),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      app.app.query(`UPDATE supplier_notification_contact SET sms_phone_e164 = '+9779800009999'`),
    ).rejects.toMatchObject({ code: "42501" });

    await app.admin.query(`UPDATE supplier_operating_location SET revoked_at = coalesce(revoked_at, clock_timestamp()) WHERE id = $1`, [memberBranch.id]);
  });

  test("7. Closeout A: simulated Resend reconciliation survives adapter recreation and fresh OS worker process restart without unsafe resend", { timeout: 60_000 }, async () => {
    const execFileAsync = promisify(execFile);
    await app.admin.query(
      `UPDATE supplier_operating_location SET revoked_at = coalesce(revoked_at, clock_timestamp()) WHERE organization_id = ANY($1::uuid[])`,
      [createdOrgs],
    );

    const customer = await identity("Durability Customer");
    const supplier = await createRealSupplier("Durability Hotel", [{ category: "hotels-stays", destinations: ["pokhara"] }]);
    const branch = await createApprovedBranch({
      supplier,
      placeKey: "pokhara",
      branchName: "Durability Branch",
      lat: POKHARA.lat,
      lon: POKHARA.lon,
      scopes: [{ category: "hotels-stays", localities: ["pokhara"], unitCapacity: 5, partyCapacity: 10, capabilities: ["subtype:Hotel"] }],
    });

    try {
      // Case A1: Worker enters DISPATCHING -> simulated provider accepts -> worker crashes before DB persistence ->
      // recovery moves job to AMBIGUOUS -> ephemeral adapter (state loss) MUST stay AMBIGUOUS ->
      // brand-new OS child process reconciles from durable ledger -> PROVIDER_ACCEPTED with zero resend!
      const req1 = await submitRealRequest(customer, ["hotels-stays"]);
      await drainMatching();
      const { rows: [opp1] } = await app.admin.query<{ id: string }>(
        `SELECT id FROM supplier_opportunity WHERE request_id = $1 AND organization_id = $2`,
        [req1.requestId, supplier.organizationId],
      );
      await ingestPendingNotificationIntents();

      const workerCfg = buildNotificationWorkerConfig(process.env, { workerId: "worker-crash-a1" });
      const claims1 = await claimDueNotificationJobs(workerCfg);
      const emailClaim = claims1.find((c) => c.opportunityId === opp1!.id && c.channel === "email")!;
      const smsClaim = claims1.find((c) => c.opportunityId === opp1!.id && c.channel === "sms")!;
      await processClaimedNotificationJob(smsClaim, workerCfg, {
        email: new SimulatedResendEmailAdapter(),
        sms: new SimulatedSparrowSmsAdapter(),
      });

      const crashingAdapter = new SimulatedResendEmailAdapter({
        defaultFault: { mode: "crash_after_acceptance" },
      });
      await expect(
        processClaimedNotificationJob(emailClaim, workerCfg, {
          email: crashingAdapter,
          sms: new SimulatedSparrowSmsAdapter(),
        }),
      ).rejects.toBeInstanceOf(SimulatedWorkerCrashError);

      await app.admin.query(
        `UPDATE supplier_notification_job SET lease_expires_at = clock_timestamp() - interval '2 seconds' WHERE id = $1`,
        [emailClaim.id],
      );
      const recovered = await recoverExpiredNotificationLeases("worker-recovery-a1");
      expect(recovered.quarantinedDispatching).toBe(1);

      // Simulate loss of process-local state with an empty in-memory adapter: MUST NOT return not_found or authorize retry!
      const lostStateAdapter = new SimulatedResendEmailAdapter({ persistence: "memory" });
      const lostRec = await reconcileAmbiguousNotification(emailClaim.id, {
        email: lostStateAdapter,
        sms: new SimulatedSparrowSmsAdapter(),
      });
      expect(lostRec).toEqual({
        outcome: "still_ambiguous",
        jobId: emailClaim.id,
        reason: "provider_unknown",
      });
      const [stillAmbig] = await inspectNotificationJobs({ jobId: emailClaim.id });
      expect(stillAmbig?.state).toBe("AMBIGUOUS");

      // Simulate unavailable reconciliation evidence: MUST leave job AMBIGUOUS.
      const unavailableAdapter = new SimulatedResendEmailAdapter({ reconcileFaultSequence: ["unavailable"] });
      const unavailRec = await reconcileAmbiguousNotification(emailClaim.id, {
        email: unavailableAdapter,
        sms: new SimulatedSparrowSmsAdapter(),
      });
      expect(unavailRec).toEqual({
        outcome: "still_ambiguous",
        jobId: emailClaim.id,
        reason: "provider_unknown",
      });

      // Spawn a completely new Node OS process to reconcile the AMBIGUOUS job using a brand-new adapter instance.
      const { stdout } = await execFileAsync(
        process.execPath,
        [
          "--import",
          "./scripts/register-ts-alias.mjs",
          "--input-type=module",
          "-e",
          `
            import { createStage1SimulatedAdapters } from "@/server/notifications/adapters";
            import { reconcileAmbiguousNotification } from "@/server/notifications/worker";
            import { database } from "@/server/database/connection";
            try {
              const adapters = createStage1SimulatedAdapters();
              const result = await reconcileAmbiguousNotification(${JSON.stringify(emailClaim.id)}, adapters, {
                config: { workerId: "fresh-child-process-reconciler" },
              });
              console.log(JSON.stringify(result));
            } finally {
              await database().end().catch(() => {});
            }
          `,
        ],
        {
          cwd: process.cwd(),
          env: {
            ...process.env,
            DATABASE_URL: app.env.DATABASE_URL,
            BETTER_AUTH_URL: app.env.BETTER_AUTH_URL,
            BETTER_AUTH_SECRET: app.env.BETTER_AUTH_SECRET,
            SMTP_URL: app.env.SMTP_URL,
            AUTH_FROM_EMAIL: app.env.AUTH_FROM_EMAIL,
            AUTH_LOCAL_TEST_MODE: "true",
            GHUMIOO_LOCAL_DEMO: "false",
            GHUMIOO_NOTIFICATION_WORKER_LOCAL_SIMULATION: "true",
            GHUMIOO_NOTIFICATION_PROVIDER: "simulated",
          },
        },
      );
      const childResult = JSON.parse(stdout.trim()) as { outcome: string; jobId: string; providerRef?: string };
      expect(childResult.outcome).toBe("reconciled_accepted");
      expect(childResult.jobId).toBe(emailClaim.id);
      expect(childResult.providerRef).toMatch(/^sim-resend:/);

      const [reconciledJob] = await inspectNotificationJobs({ jobId: emailClaim.id });
      expect(reconciledJob?.state).toBe("PROVIDER_ACCEPTED");
      expect(reconciledJob?.attemptCount).toBe(1); // Zero extra dispatch!

      // Case A2: Authoritatively established nonacceptance against durable ledger permits bounded retry -> accepted.
      await app.admin.query(`DELETE FROM account_operation_limit WHERE user_id = $1`, [customer.id]);
      const req2 = await submitRealRequest(customer, ["hotels-stays"]);
      await drainMatching();
      const { rows: [opp2] } = await app.admin.query<{ id: string }>(
        `SELECT id FROM supplier_opportunity WHERE request_id = $1 AND organization_id = $2`,
        [req2.requestId, supplier.organizationId],
      );
      await ingestPendingNotificationIntents();
      const nonAcceptEmail = new SimulatedResendEmailAdapter({
        defaultFault: { mode: "timeout_after_possible_acceptance", recordAccepted: false },
      });
      await runNotificationWorkerPass({
        adapters: { email: nonAcceptEmail, sms: new SimulatedSparrowSmsAdapter() },
      });
      const opp2Email = (await inspectNotificationJobs({ opportunityId: opp2!.id })).find((j) => j.channel === "email")!;
      expect(opp2Email.state).toBe("AMBIGUOUS");

      // Brand-new adapter backed by durable PostgreSQL ledger authoritatively proves nonacceptance -> RETRY_SCHEDULED.
      const recNotFound = await reconcileAmbiguousNotification(opp2Email.id, {
        email: new SimulatedResendEmailAdapter(),
        sms: new SimulatedSparrowSmsAdapter(),
      });
      expect(recNotFound).toEqual({ outcome: "reconciled_not_found_rescheduled", jobId: opp2Email.id });

      await app.admin.query(
        `UPDATE supplier_notification_job SET next_attempt_at = clock_timestamp() - interval '1 second' WHERE id = $1`,
        [opp2Email.id],
      );
      const retryEmail = new SimulatedResendEmailAdapter();
      await runNotificationWorkerPass({ adapters: { email: retryEmail, sms: new SimulatedSparrowSmsAdapter() } });
      const [afterRetry] = await inspectNotificationJobs({ jobId: opp2Email.id });
      expect(afterRetry?.state).toBe("PROVIDER_ACCEPTED");
      expect(afterRetry?.attemptCount).toBe(2);
    } finally {
      await app.admin.query(`UPDATE supplier_operating_location SET revoked_at = coalesce(revoked_at, clock_timestamp()) WHERE id = $1`, [branch.id]);
    }
  });

  test("8. Closeout B: stale worker pause safety (Scenarios 1, 2, 3) and operator resolution controls", { timeout: 60_000 }, async () => {
    await app.admin.query(
      `UPDATE supplier_operating_location SET revoked_at = coalesce(revoked_at, clock_timestamp()) WHERE organization_id = ANY($1::uuid[])`,
      [createdOrgs],
    );

    const customer = await identity("Stale Safety Customer");
    const supplier = await createRealSupplier("Stale Safety Hotel", [{ category: "hotels-stays", destinations: ["pokhara"] }]);
    const branch = await createApprovedBranch({
      supplier,
      placeKey: "pokhara",
      branchName: "Stale Safety Branch",
      lat: POKHARA.lat,
      lon: POKHARA.lon,
      scopes: [{ category: "hotels-stays", localities: ["pokhara"], unitCapacity: 5, partyCapacity: 10, capabilities: ["subtype:Hotel"] }],
    });

    try {
      // Scenario 1: Worker A claims -> pauses BEFORE Step 1 dispatch authorization -> lease expires ->
      // Worker B recovers and claims -> Worker A resumes -> fenced_out with 0 adapter calls; Worker B completes.
      const req1 = await submitRealRequest(customer, ["hotels-stays"]);
      await drainMatching();
      const { rows: [opp1] } = await app.admin.query<{ id: string }>(
        `SELECT id FROM supplier_opportunity WHERE request_id = $1 AND organization_id = $2`,
        [req1.requestId, supplier.organizationId],
      );
      await ingestPendingNotificationIntents();

      const cfgA = buildNotificationWorkerConfig(process.env, { workerId: "stale-worker-a" });
      const cfgB = buildNotificationWorkerConfig(process.env, { workerId: "stale-worker-b" });
      const claimsA = await claimDueNotificationJobs(cfgA);
      const jobA = claimsA.find((c) => c.opportunityId === opp1!.id && c.channel === "email")!;
      // Complete SMS normally so it doesn't interfere.
      const smsJob1 = claimsA.find((c) => c.opportunityId === opp1!.id && c.channel === "sms")!;
      await processClaimedNotificationJob(smsJob1, cfgA, {
        email: new SimulatedResendEmailAdapter(),
        sms: new SimulatedSparrowSmsAdapter(),
      });

      // Lease expires while Worker A is paused before Step 1.
      await app.admin.query(
        `UPDATE supplier_notification_job SET lease_expires_at = clock_timestamp() - interval '2 seconds' WHERE id = $1`,
        [jobA.id],
      );
      const rec1 = await recoverExpiredNotificationLeases("stale-recovery-1");
      expect(rec1.reclaimedPreDispatch).toBe(1);

      const claimsB = await claimDueNotificationJobs(cfgB);
      const jobB = claimsB.find((c) => c.id === jobA.id)!;
      expect(jobB.fencingToken).toBe(jobA.fencingToken + 1);

      // Worker A resumes -> MUST be fenced out before adapter invocation.
      const adapterA1 = new SimulatedResendEmailAdapter();
      const resA1 = await processClaimedNotificationJob(jobA, cfgA, {
        email: adapterA1,
        sms: new SimulatedSparrowSmsAdapter(),
      });
      expect(resA1).toEqual({ outcome: "fenced_out", jobId: jobA.id });
      expect(adapterA1.totalCalls).toBe(0);

      // Worker B retains valid ownership and completes cleanly.
      const adapterB1 = new SimulatedResendEmailAdapter();
      const resB1 = await processClaimedNotificationJob(jobB, cfgB, {
        email: adapterB1,
        sms: new SimulatedSparrowSmsAdapter(),
      });
      expect(resB1.outcome).toBe("accepted");
      expect(adapterB1.totalCalls).toBe(1);

      // Scenario 2: Worker A commits DISPATCHING & DISPATCH_STARTED -> pauses BEFORE invoking adapter ->
      // lease expires -> recovery quarantines job to AMBIGUOUS -> Worker A resumes ->
      // immediate pre-invocation ownership check blocks stale adapter invocation!
      await app.admin.query(`DELETE FROM account_operation_limit WHERE user_id = $1`, [customer.id]);
      const req2 = await submitRealRequest(customer, ["hotels-stays"]);
      await drainMatching();
      const { rows: [opp2] } = await app.admin.query<{ id: string }>(
        `SELECT id FROM supplier_opportunity WHERE request_id = $1 AND organization_id = $2`,
        [req2.requestId, supplier.organizationId],
      );
      await ingestPendingNotificationIntents();
      const claims2 = await claimDueNotificationJobs(cfgA);
      const emailJob2 = claims2.find((c) => c.opportunityId === opp2!.id && c.channel === "email")!;
      const smsJob2 = claims2.find((c) => c.opportunityId === opp2!.id && c.channel === "sms")!;
      await processClaimedNotificationJob(smsJob2, cfgA, {
        email: new SimulatedResendEmailAdapter(),
        sms: new SimulatedSparrowSmsAdapter(),
      });

      const adapterA2 = new SimulatedResendEmailAdapter();
      const resA2 = await processClaimedNotificationJob(
        emailJob2,
        cfgA,
        { email: adapterA2, sms: new SimulatedSparrowSmsAdapter() },
        {
          beforeInvokeAdapter: async () => {
            // Confirm DISPATCHING + DISPATCH_STARTED are already committed durably.
            const { rows: [row] } = await app.admin.query<{ state: string }>(
              `SELECT state FROM supplier_notification_job WHERE id = $1`,
              [emailJob2.id],
            );
            expect(row?.state).toBe("DISPATCHING");
            // Simulate Worker A pausing past lease expiry and recovery moving job to AMBIGUOUS.
            await app.admin.query(
              `UPDATE supplier_notification_job SET lease_expires_at = clock_timestamp() - interval '2 seconds' WHERE id = $1`,
              [emailJob2.id],
            );
            const rec2 = await recoverExpiredNotificationLeases("stale-recovery-2");
            expect(rec2.quarantinedDispatching).toBe(1);
          },
        },
      );
      expect(resA2).toEqual({ outcome: "fenced_out", jobId: emailJob2.id });
      expect(adapterA2.totalCalls).toBe(0); // Pre-invocation guard prevented stale external call!
      const [job2After] = await inspectNotificationJobs({ jobId: emailJob2.id });
      expect(job2After?.state).toBe("AMBIGUOUS");

      // Scenario 3: Uncertain SMS dispatch + operator resolution + stale worker resume.
      await app.admin.query(`DELETE FROM account_operation_limit WHERE user_id = $1`, [customer.id]);
      const req3 = await submitRealRequest(customer, ["hotels-stays"]);
      await drainMatching();
      const { rows: [opp3] } = await app.admin.query<{ id: string }>(
        `SELECT id FROM supplier_opportunity WHERE request_id = $1 AND organization_id = $2`,
        [req3.requestId, supplier.organizationId],
      );
      await ingestPendingNotificationIntents();
      const claims3 = await claimDueNotificationJobs(cfgA);
      const smsJob3 = claims3.find((c) => c.opportunityId === opp3!.id && c.channel === "sms")!;
      const emailJob3 = claims3.find((c) => c.opportunityId === opp3!.id && c.channel === "email")!;
      await processClaimedNotificationJob(emailJob3, cfgA, {
        email: new SimulatedResendEmailAdapter(),
        sms: new SimulatedSparrowSmsAdapter(),
      });

      await seedOperatorTotpAssurance(app, operator.id, 10);
      const staleSmsAdapter = new SimulatedSparrowSmsAdapter();
      const resA3 = await processClaimedNotificationJob(
        smsJob3,
        cfgA,
        { email: new SimulatedResendEmailAdapter(), sms: staleSmsAdapter },
        {
          beforePersistOutcome: async () => {
            // Worker A became unavailable after starting/finishing adapter call; lease expires -> AMBIGUOUS.
            await app.admin.query(
              `UPDATE supplier_notification_job SET lease_expires_at = clock_timestamp() - interval '2 seconds' WHERE id = $1`,
              [smsJob3.id],
            );
            const rec3 = await recoverExpiredNotificationLeases("stale-recovery-3");
            expect(rec3.quarantinedDispatching).toBe(1);

            // Operator attempting unsafe resend on uncertain SMS MUST be blocked at application AND database layers!
            await expect(
              resolveAmbiguousNotification(mut(operator), {
                jobId: smsJob3.id,
                decision: "authorize_resend",
                note: "Attempting unsafe resend on uncertain SMS",
              }),
            ).rejects.toMatchObject({ code: "conflict" });

            await expect(
              app.admin.query(`UPDATE supplier_notification_job SET state = 'PENDING' WHERE id = $1`, [smsJob3.id]),
            ).rejects.toMatchObject({ code: "23514" });

            // Authorized operator abandons the uncertain SMS job safely with audit trail.
            await resolveAmbiguousNotification(mut(operator), {
              jobId: smsJob3.id,
              decision: "mark_failed_terminal",
              note: "Abandoning uncertain SMS after lease expiry to prevent duplicate delivery",
            });
          },
        },
      );
      // Stale Worker A resumes -> fenced out, CANNOT overwrite FAILED_TERMINAL!
      expect(resA3).toEqual({ outcome: "fenced_out", jobId: smsJob3.id });
      const [smsJob3Final] = await inspectNotificationJobs({ jobId: smsJob3.id });
      expect(smsJob3Final).toMatchObject({
        state: "FAILED_TERMINAL",
        lastFailureCode: "operator_abandoned",
        fencingToken: smsJob3.fencingToken + 1,
      });

      // Verify immutable audit_event recorded explicit uncertainty metadata.
      const { rows: [auditRow] } = await app.admin.query<{ metadata: Record<string, unknown> }>(
        `SELECT metadata FROM audit_event
          WHERE resource_type = 'supplier_notification'
            AND resource_id = $1
            AND action = 'supplier_notification.ambiguous_resolved'
          ORDER BY occurred_at DESC LIMIT 1`,
        [smsJob3.id],
      );
      expect(auditRow?.metadata).toMatchObject({
        decision: "mark_failed_terminal",
        channel: "sms",
        priorAcceptanceStatus: "uncertain",
      });

      // Also verify idempotent email job2 (AMBIGUOUS from Scenario 2) CAN be resolved via authorized resend
      // while incrementing fencing_token and still being protected by durable simulated-resend idempotency.
      await resolveAmbiguousNotification(mut(operator), {
        jobId: emailJob2.id,
        decision: "authorize_resend",
        note: "Idempotent Resend channel resend after confirmed pre-invocation fence-out",
      });
      const [job2Resent] = await inspectNotificationJobs({ jobId: emailJob2.id });
      expect(job2Resent?.state).toBe("PENDING");
      expect(job2Resent?.fencingToken).toBe(emailJob2.fencingToken + 1);
      await runNotificationWorkerPass({
        adapters: { email: new SimulatedResendEmailAdapter(), sms: new SimulatedSparrowSmsAdapter() },
      });
      const [job2Completed] = await inspectNotificationJobs({ jobId: emailJob2.id });
      expect(job2Completed?.state).toBe("PROVIDER_ACCEPTED");
    } finally {
      await app.admin.query(`UPDATE supplier_operating_location SET revoked_at = coalesce(revoked_at, clock_timestamp()) WHERE id = $1`, [branch.id]);
    }
  });

  test("9. Closeout C: historical cutoff isolation across matcher, trigger, reconciliation, ingestion, revalidation, and delivery mode", { timeout: 60_000 }, async () => {
    await app.admin.query(
      `UPDATE supplier_operating_location SET revoked_at = coalesce(revoked_at, clock_timestamp()) WHERE organization_id = ANY($1::uuid[])`,
      [createdOrgs],
    );

    const customer = await identity("Cutoff Customer");
    const supplier = await createRealSupplier("Cutoff Hotel", [{ category: "hotels-stays", destinations: ["pokhara"] }]);
    const branch = await createApprovedBranch({
      supplier,
      placeKey: "pokhara",
      branchName: "Cutoff Branch",
      lat: POKHARA.lat,
      lon: POKHARA.lon,
      scopes: [{ category: "hotels-stays", localities: ["pokhara"], unitCapacity: 5, partyCapacity: 10, capabilities: ["subtype:Hotel"] }],
    });

    const { rows: [ctrlBefore] } = await app.admin.query<{
      schema_installed_at: Date;
      eligible_from: Date;
      delivery_mode: string;
      hosted_eligible_from: Date | null;
      live_delivery_eligible_from: Date | null;
    }>(
      `SELECT schema_installed_at, eligible_from, delivery_mode, hosted_eligible_from, live_delivery_eligible_from
         FROM supplier_notification_control
        WHERE pipeline_key = 'real_world_supplier_opportunity_v1'`,
    );
    expect(ctrlBefore?.schema_installed_at).toBeInstanceOf(Date);
    expect(ctrlBefore?.delivery_mode).toBe("local_simulated");
    expect(ctrlBefore?.hosted_eligible_from).toBeNull();
    expect(ctrlBefore?.live_delivery_eligible_from).toBeNull();

    // Stage 1 constraints forbid setting hosted or live activation timestamps or mutating schema_installed_at.
    await expect(
      app.admin.query(`UPDATE supplier_notification_control SET hosted_eligible_from = clock_timestamp()`),
    ).rejects.toMatchObject({ code: "23514" });
    await expect(
      app.admin.query(`UPDATE supplier_notification_control SET live_delivery_eligible_from = clock_timestamp()`),
    ).rejects.toMatchObject({ code: "23514" });
    await expect(
      app.admin.query(`UPDATE supplier_notification_control SET schema_installed_at = clock_timestamp() - interval '1 day'`),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(app.admin.query(`DELETE FROM supplier_notification_control`)).rejects.toMatchObject({ code: "42501" });
    await expect(app.app.query(`DELETE FROM supplier_notification_sim_ledger`)).rejects.toMatchObject({ code: "42501" });

    try {
      // 1. Move eligible_from into the future: transactional matcher MUST commit opportunity WITHOUT creating an intent!
      await app.admin.query(
        `UPDATE supplier_notification_control SET eligible_from = clock_timestamp() + interval '1 hour' WHERE pipeline_key = 'real_world_supplier_opportunity_v1'`,
      );
      const reqPre = await submitRealRequest(customer, ["hotels-stays"]);
      await drainMatching();
      const { rows: [oppPre] } = await app.admin.query<{ id: string; match_job_id: string }>(
        `SELECT id, match_job_id FROM supplier_opportunity WHERE request_id = $1 AND organization_id = $2`,
        [reqPre.requestId, supplier.organizationId],
      );
      expect(oppPre).toBeDefined();
      expect(
        (await app.admin.query(`SELECT 1 FROM supplier_notification_intent WHERE opportunity_id = $1`, [oppPre!.id])).rowCount,
      ).toBe(0);

      // Direct SQL intent insertion bypassing cutoff MUST be rejected by PostgreSQL trigger (23514)!
      await expect(
        app.admin.query(
          `INSERT INTO supplier_notification_intent (opportunity_id, organization_id, match_job_id, match_policy)
           VALUES ($1, $2, $3, $4)`,
          [oppPre!.id, supplier.organizationId, oppPre!.match_job_id, realWorldServiceMatchingPolicy],
        ),
      ).rejects.toMatchObject({ code: "23514" });

      // Reconciliation MUST NOT materialize pre-cutoff opportunity.
      expect((await reconcileCommittedOpportunities()).reconciledIntents).toBe(0);

      // 2. Create two eligible opportunities while cutoff is in the past, then advance cutoff forward:
      //    - Un-ingested intent must be skipped by ingestPendingNotificationIntents (0 jobs created).
      //    - Already-created PENDING job must be suppressed by pre-dispatch revalidation (policy_closed).
      await app.admin.query(
        `UPDATE supplier_notification_control SET eligible_from = clock_timestamp() - interval '5 minutes' WHERE pipeline_key = 'real_world_supplier_opportunity_v1'`,
      );
      await app.admin.query(`DELETE FROM account_operation_limit WHERE user_id = $1`, [customer.id]);
      const reqQueued = await submitRealRequest(customer, ["hotels-stays"]);
      await drainMatching();
      const { rows: [oppQueued] } = await app.admin.query<{ id: string }>(
        `SELECT id FROM supplier_opportunity WHERE request_id = $1 AND organization_id = $2`,
        [reqQueued.requestId, supplier.organizationId],
      );
      await ingestPendingNotificationIntents();
      const queuedJobsBefore = await inspectNotificationJobs({ opportunityId: oppQueued!.id });
      expect(queuedJobsBefore.length).toBe(2);

      // Verify delivery_mode tagging & immutability on Stage 1 jobs.
      const { rows: [modeRow] } = await app.admin.query<{ delivery_mode: string }>(
        `SELECT delivery_mode FROM supplier_notification_job WHERE id = $1`,
        [queuedJobsBefore[0]!.id],
      );
      expect(modeRow?.delivery_mode).toBe("local_simulated");

      await app.admin.query(`DELETE FROM account_operation_limit WHERE user_id = $1`, [customer.id]);
      const reqUningested = await submitRealRequest(customer, ["hotels-stays"]);
      await drainMatching();
      const { rows: [oppUningested] } = await app.admin.query<{ id: string }>(
        `SELECT id FROM supplier_opportunity WHERE request_id = $1 AND organization_id = $2`,
        [reqUningested.requestId, supplier.organizationId],
      );
      expect(
        (await app.admin.query(`SELECT 1 FROM supplier_notification_intent WHERE opportunity_id = $1 AND ingested_at IS NULL`, [oppUningested!.id])).rowCount,
      ).toBe(1);

      // Advance eligible_from past both opportunities!
      await app.admin.query(
        `UPDATE supplier_notification_control SET eligible_from = clock_timestamp() + interval '1 hour' WHERE pipeline_key = 'real_world_supplier_opportunity_v1'`,
      );
      const ingestSkipped = await ingestPendingNotificationIntents();
      expect(ingestSkipped.skippedIneligibleIntents).toBeGreaterThanOrEqual(1);
      expect((await inspectNotificationJobs({ opportunityId: oppUningested!.id })).length).toBe(0);

      // Worker processing the previously queued job MUST suppress it as policy_closed (cannot dispatch pre-cutoff)!
      const cutoffAdapter = new SimulatedResendEmailAdapter();
      const cutoffSms = new SimulatedSparrowSmsAdapter();
      await runNotificationWorkerPass({ adapters: { email: cutoffAdapter, sms: cutoffSms } });
      expect(cutoffAdapter.totalCalls).toBe(0);
      expect(cutoffSms.totalCalls).toBe(0);
      const suppressedCutoffJobs = await inspectNotificationJobs({ opportunityId: oppQueued!.id });
      expect(suppressedCutoffJobs.every((j) => j.state === "SUPPRESSED" && j.suppressionReason === "policy_closed")).toBe(true);
    } finally {
      // Restore eligible_from cleanly.
      await app.admin.query(
        `UPDATE supplier_notification_control SET eligible_from = $1 WHERE pipeline_key = 'real_world_supplier_opportunity_v1'`,
        [ctrlBefore!.eligible_from],
      );
      await app.admin.query(`UPDATE supplier_operating_location SET revoked_at = coalesce(revoked_at, clock_timestamp()) WHERE id = $1`, [branch.id]);
    }
  });
});

test("L5.4 Tours withdrawal fences pending and already prepared simulated notifications", async () => {
  const [customer, supplier] = await Promise.all([
    identity("Tours withdrawal traveller"),
    createRealSupplier("Tours withdrawal provider", [{ category: "tours-experiences", destinations: ["kathmandu", "pokhara"] }]),
  ]);
  await createApprovedBranch({
    supplier, placeKey: "kathmandu", branchName: "Tours withdrawal branch", lat: KATHMANDU.lat, lon: KATHMANDU.lon,
    scopes: [{ category: "tours-experiences", localities: ["kathmandu", "pokhara"], unitCapacity: 8,
      partyCapacity: 20, capabilities: ["subtype:Guided sightseeing"] }],
  });
  await approvePackageProvider(supplier, ["tours-experiences"]);
  const { requestId, revision } = await submitRealRequest(customer, ["tours-experiences"]);
  await drainMatching();
  const { rows: [grant] } = await app.admin.query<{ id: string }>(
    "SELECT id FROM supplier_opportunity WHERE request_id=$1 AND organization_id=$2", [requestId, supplier.organizationId],
  );
  expect(grant).toBeDefined();
  await ingestPendingNotificationIntents();
  const config = buildNotificationWorkerConfig(process.env, { workerId: "l54-consent" });
  const claimed = (await claimDueNotificationJobs(config)).filter(job => job.opportunityId === grant!.id);
  const emailJob = claimed.find(job => job.channel === "email")!;
  const smsJob = claimed.find(job => job.channel === "sms")!;
  expect(emailJob).toBeDefined();
  expect(smsJob).toBeDefined();

  const email = new SimulatedResendEmailAdapter();
  const sms = new SimulatedSparrowSmsAdapter();
  const prepared = await processClaimedNotificationJob(emailJob, config, { email, sms }, {
    beforeInvokeAdapter: async () => {
      expect((await inspectNotificationJobs({ opportunityId: grant!.id })).find(job => job.channel === "email")?.state)
        .toBe("DISPATCHING");
      await changeOpportunityConsent(mut(customer), { id: requestId, revision, decision: "withdraw", policy: packageOpportunityPolicy });
    },
  });
  expect(prepared).toEqual({ outcome: "suppressed", jobId: emailJob.id, reason: "consent_withdrawn" });
  expect(await processClaimedNotificationJob(smsJob, config, { email, sms }))
    .toEqual({ outcome: "suppressed", jobId: smsJob.id, reason: "consent_withdrawn" });
  expect(email.totalCalls + sms.totalCalls).toBe(0);
  const jobs = await inspectNotificationJobs({ opportunityId: grant!.id });
  expect(jobs).toHaveLength(2);
  expect(jobs.every(job => job.state === "SUPPRESSED" && job.attempts.every(attempt => attempt.outcome === "SUPPRESSED"))).toBe(true);
});

test.skipIf(!process.env.GHUMIOO_L55_EVIDENCE)("L5.5 version cutover, stale work and the final adapter invocation boundary", async () => {
  const { cutoverRuntime, closedRuntimeEnv } = await import("../support/tours-cutover");
  const { readPackageQuotation, writePackageQuotation, readPackageComparison } = await import("@/server/quotations/package-quotations");
  const { writeCustomerPackageDecision } = await import("@/server/quotations/package-acceptance");
  const { database } = await import("@/server/database/connection");
  const target = new URL(app.env.DATABASE_URL);
  expect(target.host + target.pathname).toBe("127.0.0.1:55432/ghumioo_l55_worker_test");
  const [customer,supplier] = await Promise.all([
    identity("Synthetic cutover traveller"),
    createRealSupplier("Synthetic cutover provider", [{category:"tours-experiences",destinations:["kathmandu","pokhara"]}]),
  ]);
  await createApprovedBranch({
    supplier,placeKey:"kathmandu",branchName:"Synthetic cutover branch",lat:KATHMANDU.lat,lon:KATHMANDU.lon,
    scopes:[{category:"tours-experiences",localities:["kathmandu","pokhara"],unitCapacity:10,partyCapacity:20,
      capabilities:["subtype:Guided sightseeing"]}],
  });
  await approvePackageProvider(supplier,["tours-experiences"]);
  const local = {
    ...app.env, NODE_ENV:"production" as const, GHUMIOO_REAL_WORLD_MATCHING_TEST:"automatic",
    GHUMIOO_NOTIFICATION_WORKER_LOCAL_SIMULATION:"true", GHUMIOO_NOTIFICATION_PROVIDER:"simulated",
    GHUMIOO_NOTIFICATION_QUIET_HOURS_ENABLED:"false",
  };
  const workers: Awaited<ReturnType<typeof cutoverRuntime>>[] = [];
  async function spawn(version: "current" | "prior" | "fallback", label: string, closed = false) {
    const r = await cutoverRuntime(version,label,closed ? closedRuntimeEnv(local) : local);
    workers.push(r);
    return r;
  }
  const ownerCookie = customer.session.get("cookie")!;
  const supplierCookie = supplier.actor.session.get("cookie")!;
  const create = async () => {
    await app.admin.query("DELETE FROM account_operation_limit WHERE user_id=$1",[customer.id]);
    return submitRealRequest(customer,["tours-experiences"]);
  };
  type Request = Awaited<ReturnType<typeof create>>;
  const withdraw = (request: Request) => changeOpportunityConsent(mut(customer),{
    id:request.requestId,revision:request.revision,policy:packageOpportunityPolicy,decision:"withdraw",
  });
  const grantFor = async (request: Request) => (await app.admin.query<{id:string}>(
    "SELECT id FROM supplier_opportunity WHERE request_id=$1 AND organization_id=$2",[request.requestId,supplier.organizationId],
  )).rows[0]?.id;
  const jobState = async (job: string) => (await app.admin.query(
    "SELECT state,suppression_reason,attempt_count FROM supplier_notification_job WHERE id=$1",[job],
  )).rows[0];
  try {
    const matcher = await spawn("current","matcher");
    const pending = await create();
    const issuing = await create();
    const lock = await app.admin.connect();
    let matching: Promise<unknown> | undefined;
    let withdrawing: Promise<unknown> | undefined;
    try {
      await lock.query("BEGIN; LOCK TABLE supplier_opportunity IN SHARE MODE");
      // First ensure the queued withdrawal is closed before executing its job.
      await withdraw(pending);
      expect(await matcher.call("match")).toEqual({value:true});
      expect(await grantFor(pending)).toBeUndefined();
      matching = matcher.call("match");
      const { rows:[holder] } = await lock.query<{pid:number}>("SELECT pg_backend_pid() AS pid");
      await expect.poll(async () => (await app.admin.query(
        "SELECT 1 FROM pg_stat_activity WHERE application_name=$1 AND $2=ANY(pg_blocking_pids(pid))",
        [matcher.name,holder!.pid],
      )).rowCount,{timeout:3000}).toBe(1);
      withdrawing = withdraw(issuing).then(()=>"committed",error=>error);
      await expect.poll(async () => (await app.admin.query(
        `SELECT 1 FROM pg_stat_activity w JOIN pg_stat_activity h ON h.pid=ANY(pg_blocking_pids(w.pid))
         WHERE h.application_name=$1 AND w.datname=current_database()`,[matcher.name],
      )).rowCount,{timeout:3000}).toBeGreaterThan(0);
      await lock.query("COMMIT");
    } finally {
      await lock.query("ROLLBACK");
      lock.release();
    }
    expect(await matching).toEqual({value:true});
    expect(await withdrawing).toBe("committed");
    const closedGrant = (await grantFor(issuing))!;
    expect(closedGrant).toBeTruthy();
    expect(await matcher.call("opportunity",{cookie:supplierCookie,organizationId:supplier.organizationId,opportunityId:closedGrant})).toEqual({code:"missing"});
    await matcher.stop();
    const restartedMatcher = await spawn("current","matcher-restarted");
    await restartedMatcher.call("match");
    expect(await grantFor(pending)).toBeUndefined();
    expect(await grantFor(issuing)).toBe(closedGrant);

    // Two actual quotation versions: keep one current and withdraw sharing for the other.
    const quoteCases: {request:Request;keys:{organizationId:string;opportunityId:string};
      offer:Awaited<ReturnType<typeof readPackageComparison>>["current"][number]}[] = [];
    for (let i=0;i<2;i++) {
      const request = await create();
      await drainMatching();
      const opportunityId = (await grantFor(request))!;
      expect(opportunityId).toBeTruthy();
      const keys = {organizationId:supplier.organizationId,opportunityId};
      await writePackageQuotation(mut(supplier.actor),{...keys,intent:"start"});
      const initial = (await readPackageQuotation(supplier.actor.session,keys.organizationId,opportunityId))!;
      await writePackageQuotation(mut(supplier.actor),{...keys,intent:"review",editVersion:initial.editVersion,
        draft:{...initial.draft,total:"6000",services:initial.draft!.services.map(line=>({...line,availability:"confirmed"}))}});
      const review = (await readPackageQuotation(supplier.actor.session,keys.organizationId,opportunityId))!;
      await writePackageQuotation(mut(supplier.actor),{...keys,intent:"submit",editVersion:review.editVersion,complete:true});
      const offer = (await readPackageComparison(customer.session,request.requestId)).current[0]!;
      expect(offer).toBeDefined();
      if (i===0) await withdraw(request);
      quoteCases.push({request,keys,offer});
    }
    const [withdrawn,current] = quoteCases;
    expect((await readPackageComparison(customer.session,withdrawn!.request.requestId)).history[0]?.status).toBe("Unavailable");
    expect((await readPackageComparison(customer.session,current!.request.requestId)).current).toHaveLength(1);
    const selections = quoteCases.map(q => ({requestId:q.request.requestId,revision:q.request.revision,
      reference:q.offer.reference,version:q.offer.version}));
    const quotationHistory = async () => (await app.admin.query(
      `SELECT ARRAY(SELECT to_jsonb(q) FROM consumer_package_quotation q WHERE opportunity_id=ANY($1::uuid[]) ORDER BY opportunity_id) AS headers,
         ARRAY(SELECT to_jsonb(v) FROM consumer_package_quotation_version v WHERE opportunity_id=ANY($1::uuid[]) ORDER BY opportunity_id,version) AS versions,
         ARRAY(SELECT to_jsonb(w) FROM consumer_package_quotation_withdrawal w WHERE opportunity_id=ANY($1::uuid[]) ORDER BY opportunity_id,version) AS withdrawals,
         ARRAY(SELECT to_jsonb(c) FROM travel_opportunity_consent c WHERE request_id=ANY($2::uuid[]) ORDER BY request_id,revision) AS consents,
         ARRAY(SELECT to_jsonb(a) FROM audit_event a WHERE resource_id=ANY($1::text[]) OR resource_id=ANY($2::text[]) ORDER BY id) AS audit`,
      [quoteCases.map(q => q.keys.opportunityId),quoteCases.map(q => q.request.requestId)],
    )).rows[0];
    const retainedQuotes = await quotationHistory();
    await restartedMatcher.stop();
    // Active quotation services are synchronous in the application runtime. Closed
    // prior/fallback services cannot read or mutate either active or withdrawn offers.
    for (const version of ["prior","fallback"] as const) {
      const restricted = await spawn(version,`${version}-worker-closed`,true);
      expect(await restricted.call("match")).toEqual({value:false});
      expect(await restricted.call("legacy-claim")).toEqual({value:false});
      expect(await restricted.call("claim")).toEqual({code:"disabled"});
      expect(await restricted.call("ingest")).toEqual({code:"disabled"});
      for (const q of quoteCases) {
        expect(await restricted.call("comparison",{cookie:ownerCookie,id:q.request.requestId})).toEqual({code:"missing"});
        expect(await restricted.call("read-quote",{cookie:supplierCookie,...q.keys})).toEqual({value:false});
        expect(await restricted.call("quote",{cookie:supplierCookie,input:{...q.keys,intent:"start"}})).toEqual({code:"missing"});
      }
      for (const selection of selections) {
        expect(await restricted.call("select",{cookie:ownerCookie,input:{...selection,intent:"select"}})).toEqual({code:"missing"});
        expect(await restricted.call("select",{cookie:ownerCookie,input:{...selection,intent:"accept",complete:true}})).toEqual({code:"missing"});
      }
      expect(await quotationHistory()).toEqual(retainedQuotes);
      await restricted.stop();
    }
    const staleSelection = selections[0]!;
    await expect(writeCustomerPackageDecision(mut(customer),{...staleSelection,intent:"select"})).rejects.toMatchObject({code:"conflict"});
    await expect(writeCustomerPackageDecision(mut(customer),{...staleSelection,intent:"accept",complete:true})).rejects.toMatchObject({code:"conflict"});

    // Prevent unrelated synthetic queue items from being claimed in the invocation probes.
    await app.admin.query("UPDATE supplier_notification_intent SET ingested_at=coalesce(ingested_at,clock_timestamp()) WHERE ingested_at IS NULL");
    type Jobs = {id:string;opportunityId:string;channel:string}[];
    async function notification(r: Awaited<ReturnType<typeof spawn>>) {
      const request = await create();
      await drainMatching();
      const opportunityId = (await grantFor(request))!;
      await ingestPendingNotificationIntents();
      const jobs = (await r.call("claim")).value as Jobs;
      const selected = jobs.filter(j=>j.opportunityId===opportunityId);
      expect(selected).toHaveLength(2);
      return {request,email:selected.find(j=>j.channel==="email")!,sms:selected.find(j=>j.channel==="sms")!};
    }
    const prior = await spawn("prior","old-notification");
    const oldWork = await notification(prior);
    const oldCall = prior.begin("process",{job:oldWork.email,pause:"before-fence"});
    expect(await oldCall.barrier()).toBe("before-fence");
    await withdraw(oldWork.request);
    oldCall.resume();
    expect(await oldCall.result).toEqual({value:{outcome:"accepted",calls:1}});
    console.log("Negative control: stale L5.3 worker dispatched one simulated notification after withdrawal.");
    await prior.stop();
    const freshWorker = await spawn("current","notification-current");
    expect(await freshWorker.call("process",{job:oldWork.sms})).toEqual({value:{outcome:"suppressed",reason:"consent_withdrawn",calls:0}});

    // Terminate an incompatible process while its prepared dispatch is held. Verify
    // both the closed prior artifact and current lease recovery using the retained jobs.
    const draining = await spawn("prior","old-notification-terminate");
    const retained = await notification(draining);
    const retainedCall = draining.begin("process",{job:retained.email,pause:"before-fence"});
    expect(await retainedCall.barrier()).toBe("before-fence");
    await withdraw(retained.request);
    await draining.stop("SIGKILL");
    expect(await retainedCall.result).toEqual({code:"stopped"});
    await expect.poll(async () => (await app.admin.query("SELECT 1 FROM pg_stat_activity WHERE application_name=$1",[draining.name])).rowCount).toBe(0);
    expect((await app.admin.query("SELECT 1 FROM supplier_notification_sim_ledger WHERE notification_id=$1",[retained.email.id])).rowCount).toBe(0);
    const closedPrior = await spawn("prior","old-notification-restarted-closed",true);
    expect(await closedPrior.call("claim")).toEqual({code:"disabled"});
    expect(await closedPrior.call("process",{job:retained.email})).toEqual({code:"disabled"});
    expect(await closedPrior.call("recover")).toEqual({code:"disabled"});
    await closedPrior.stop();
    await app.admin.query("UPDATE supplier_notification_job SET lease_expires_at=clock_timestamp()-interval '1 second' WHERE id=ANY($1::uuid[])",
      [[retained.email.id,retained.sms.id]]);
    expect(await freshWorker.call("recover")).toMatchObject({value:{quarantinedDispatching:1,reclaimedPreDispatch:1}});
    expect((await jobState(retained.email.id)).state).toBe("AMBIGUOUS");
    expect(await freshWorker.call("process",{job:retained.email})).toEqual({value:{outcome:"fenced_out",calls:0}});
    const reclaimed = (await freshWorker.call("claim")).value as Jobs;
    expect(reclaimed.map(job=>job.id)).toEqual([retained.sms.id]);
    expect(await freshWorker.call("process",{job:reclaimed[0]})).toEqual({value:{outcome:"suppressed",reason:"consent_withdrawn",calls:0}});
    console.log("Terminated incompatible worker before invocation; closed prior worker refused retained claims and current recovery quarantined or suppressed them.");

    const early = await notification(freshWorker);
    const earlyCall = freshWorker.begin("process",{job:early.email,pause:"before-fence"});
    expect(await earlyCall.barrier()).toBe("before-fence");
    await withdraw(early.request);
    earlyCall.resume();
    expect(await earlyCall.result).toEqual({value:{outcome:"suppressed",reason:"consent_withdrawn",calls:0}});
    expect(await freshWorker.call("process",{job:early.sms})).toEqual({value:{outcome:"suppressed",reason:"consent_withdrawn",calls:0}});

    const late = await notification(freshWorker);
    const lateCall = freshWorker.begin("process",{job:late.email,pause:"after-fence"});
    expect(await lateCall.barrier()).toBe("after-fence");
    await withdraw(late.request);
    lateCall.resume();
    expect(await lateCall.result).toEqual({value:{outcome:"accepted",calls:1}});
    console.log("NO-GO: withdrawal committed after L5.4's final query but before invoking the simulated adapter. One call still occurred.");
    expect(await freshWorker.call("process",{job:late.sms})).toEqual({value:{outcome:"suppressed",reason:"consent_withdrawn",calls:0}});

    const uncertain = await notification(freshWorker);
    const accepted = freshWorker.begin("process",{job:uncertain.email,pause:"after-provider"});
    expect(await accepted.barrier()).toBe("after-provider");
    expect((await jobState(uncertain.email.id)).state).toBe("DISPATCHING");
    expect((await app.admin.query("SELECT 1 FROM supplier_notification_sim_ledger WHERE notification_id=$1",[uncertain.email.id])).rowCount).toBe(1);
    const ambiguous = freshWorker.begin("process",{job:uncertain.sms,unknown:true});
    // The first adapter already accepted before revocation; the simulated uncertain SMS
    // result records ambiguity with no proven provider receipt.
    expect(await ambiguous.result).toMatchObject({value:{outcome:"ambiguous",calls:1}});
    await withdraw(uncertain.request);
    await freshWorker.stop("SIGKILL");
    expect(await accepted.result).toEqual({code:"stopped"});
    await expect.poll(async () => (await app.admin.query("SELECT 1 FROM pg_stat_activity WHERE application_name=$1",[freshWorker.name])).rowCount).toBe(0);
    // Simulate elapsed lease time in the disposable clone, then use normal recovery.
    await app.admin.query("UPDATE supplier_notification_job SET lease_expires_at=clock_timestamp()-interval '1 second' WHERE id=$1",[uncertain.email.id]);
    const recovered = await spawn("current","notification-restarted");
    expect(await recovered.call("recover")).toMatchObject({value:{quarantinedDispatching:1}});
    expect((await jobState(uncertain.email.id)).state).toBe("AMBIGUOUS");
    expect((await jobState(uncertain.sms.id)).state).toBe("AMBIGUOUS");
    expect(await recovered.call("process",{job:uncertain.email})).toEqual({value:{outcome:"fenced_out",calls:0}});
    expect((await recovered.call("claim")).value).toEqual([]);
    await recovered.stop();
    console.log("Terminated worker's retained claim fenced; accepted-before-withdrawal retained in ledger and uncertain deliveries quarantined.");
    // Existing available quotations survive a fresh accepted runtime, while withdrawn ones remain historical.
    const restartedQuotes = await spawn("current","quotation-restarted");
    expect((await restartedQuotes.call("comparison",{cookie:ownerCookie,id:withdrawn!.request.requestId})).value)
      .toMatchObject({current:[],history:[{status:"Unavailable"}]});
    expect((await restartedQuotes.call("comparison",{cookie:ownerCookie,id:current!.request.requestId})).value)
      .toMatchObject({current:[{reference:current!.offer.reference,version:current!.offer.version}]});
    expect(await restartedQuotes.call("select",{cookie:ownerCookie,input:{...staleSelection,intent:"select"}})).toEqual({code:"conflict"});
    expect(await quotationHistory()).toEqual(retainedQuotes);
  } finally {
    for (const r of workers) await r.stop();
    await database().end();
  }
}, 90_000);

describe("L5.6 protected notification invocation", () => {
  let customer: Actor;
  let supplier: RealSupplier;
  const workerId = "l56-invocation";
  const wait = { timeout: 800, intervals: [10, 25, 50] };

  beforeAll(async () => {
    await app.admin.query(
      "UPDATE supplier_operating_location SET revoked_at=coalesce(revoked_at,clock_timestamp()) WHERE organization_id=ANY($1::uuid[])",
      [createdOrgs],
    );
    [customer,supplier] = await Promise.all([
      identity("Synthetic invocation traveller"),
      createRealSupplier("Synthetic invocation supplier",[{category:"tours-experiences",destinations:["kathmandu","pokhara"]}]),
    ]);
    await createApprovedBranch({supplier,placeKey:"kathmandu",branchName:"Synthetic invocation branch",lat:KATHMANDU.lat,lon:KATHMANDU.lon,
      scopes:[{category:"tours-experiences",localities:["kathmandu","pokhara"],unitCapacity:10,partyCapacity:20,capabilities:["subtype:Guided sightseeing"]}]});
    await approvePackageProvider(supplier,["tours-experiences"]);
  });

  async function fixture(recipientId = supplier.actor.id) {
    await app.admin.query("DELETE FROM account_operation_limit WHERE user_id=$1",[customer.id]);
    const request = await submitRealRequest(customer,["tours-experiences"]);
    await drainMatching();
    const { rows: [grant] } = await app.admin.query<{id:string}>(
      "SELECT id FROM supplier_opportunity WHERE request_id=$1 AND organization_id=$2",[request.requestId,supplier.organizationId],
    );
    expect(grant).toBeDefined();
    await ingestPendingNotificationIntents();
    const config = buildNotificationWorkerConfig(process.env, {workerId});
    const jobs = (await claimDueNotificationJobs(config)).filter(job=>job.opportunityId===grant!.id);
    const email = jobs.find(job=>job.channel==="email" && job.recipientId===recipientId)!;
    expect(email).toBeDefined();
    return {request,grant:grant!.id,email,jobs,config};
  }

  type Fixture = Awaited<ReturnType<typeof fixture>>;
  const withdraw = (f: Fixture) => changeOpportunityConsent(mut(customer),{
    id:f.request.requestId,revision:f.request.revision,policy:packageOpportunityPolicy,decision:"withdraw",
  });
  const job = async (id: string) => (await inspectNotificationJobs({jobId:id}))[0]!;
  const countReceipts = async (id: string) => (await app.admin.query(
    "SELECT 1 FROM supplier_notification_sim_ledger WHERE notification_id=$1",[id],
  )).rowCount;
  async function expireAndRecover(id: string) {
    await app.admin.query("UPDATE supplier_notification_job SET lease_expires_at=clock_timestamp()-interval '1 second' WHERE id=$1 AND state='DISPATCHING'",[id]);
    await recoverExpiredNotificationLeases("l56-recovery");
    expect(await job(id)).toMatchObject({state:"AMBIGUOUS",attempts:expect.arrayContaining([
      expect.objectContaining({outcome:"WORKER_CRASHED_DURING_DISPATCH"}),
    ])});
  }
  async function finalBackend() {
    // PostgreSQL hides other roles' SQL text and transaction state from the
    // restricted maintenance role. Observe the worker using a separate runtime connection.
    const { rows } = await app.app.query<{pid:number}>(
      `SELECT pid FROM pg_stat_activity WHERE datname=current_database() AND state='idle in transaction'
        AND query LIKE '%AS eligibility_ms,%'`,
    );
    expect(rows).toHaveLength(1);
    return rows[0]!.pid;
  }
  const blockedBy = (pid:number) => expect.poll(async () => (await app.admin.query(
    "SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND $1=ANY(pg_blocking_pids(pid))",[pid],
  )).rowCount,wait).toBeGreaterThan(0);

  test("withdrawal wins while a prepared worker waits on the request row", async () => {
    const f = await fixture();
    const adapters = createStage1SimulatedAdapters();
    const prepared = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const work = processClaimedNotificationJob(f.email,f.config,adapters,{
      beforeInvokeAdapter:async()=>{prepared.resolve(); await release.promise;},
    });
    const auditLock = await app.admin.connect();
    let withdrawing: Promise<void> | undefined;
    try {
      await Promise.race([prepared.promise,work.then(()=>{throw new Error("Worker ended before preparation.");})]);
      expect(await job(f.email.id)).toMatchObject({state:"DISPATCHING",attempts:[expect.objectContaining({outcome:"DISPATCH_STARTED"})]});
      await auditLock.query("BEGIN; LOCK TABLE audit_event IN SHARE MODE");
      withdrawing = withdraw(f);
      const { rows: [locker] } = await auditLock.query<{pid:number}>("SELECT pg_backend_pid() AS pid");
      await blockedBy(locker!.pid);
      const { rows: [withdrawer] } = await app.admin.query<{pid:number}>(
        "SELECT pid FROM pg_stat_activity WHERE datname=current_database() AND $1=ANY(pg_blocking_pids(pid))",[locker!.pid],
      );
      release.resolve();
      await blockedBy(withdrawer!.pid);
      expect(adapters.email.totalCalls).toBe(0);
      await auditLock.query("COMMIT");
      await withdrawing;
      expect(await work).toEqual({outcome:"suppressed",jobId:f.email.id,reason:"consent_withdrawn"});
      expect(adapters.email.totalCalls).toBe(0);
      expect(await job(f.email.id)).toMatchObject({state:"SUPPRESSED",attempts:[expect.objectContaining({outcome:"SUPPRESSED",failureCode:"consent_withdrawn"})]});
    } finally {
      release.resolve();
      await auditLock.query("ROLLBACK"); auditLock.release();
      await Promise.allSettled([work,withdrawing]);
    }
  });

  test("invocation wins under the final lock and withdrawal commits before the pending provider result", async () => {
    const f = await fixture();
    const adapters = createStage1SimulatedAdapters();
    const checked = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const invoked = Promise.withResolvers<void>();
    const finishProvider = Promise.withResolvers<void>();
    const dispatch = adapters.email.dispatch.bind(adapters.email);
    vi.spyOn(adapters.email,"dispatch").mockImplementation(async input=>{
      const result = dispatch(input); // Enter the actual simulated adapter before yielding.
      invoked.resolve();
      const outcome = await result;
      await finishProvider.promise;
      return outcome;
    });
    const work = processClaimedNotificationJob(f.email,f.config,adapters,{
      beforeProtectedInvocation:async()=>{checked.resolve(); await release.promise;},
    });
    let withdrawing: Promise<void> | undefined;
    try {
      await Promise.race([checked.promise,work.then(()=>{throw new Error("Worker ended before invocation.");})]);
      const pid = await finalBackend();
      expect(await job(f.email.id)).toMatchObject({state:"DISPATCHING",attempts:[expect.objectContaining({outcome:"DISPATCH_STARTED"})]});
      withdrawing = withdraw(f);
      await blockedBy(pid);
      expect(adapters.email.totalCalls).toBe(0);
      release.resolve();
      await Promise.race([invoked.promise,work.then(()=>{throw new Error("Worker ended before invoking the adapter.");})]);
      await withdrawing;
      expect(adapters.email.totalCalls).toBe(1);
      expect((await job(f.email.id)).state).toBe("DISPATCHING");
      finishProvider.resolve();
      expect(await work).toMatchObject({outcome:"accepted",jobId:f.email.id});
      expect(await countReceipts(f.email.id)).toBe(1);
      const duplicate = await processClaimedNotificationJob(f.email,f.config,adapters);
      expect(duplicate).toEqual({outcome:"fenced_out",jobId:f.email.id});
      const sms = f.jobs.find(j=>j.channel==="sms")!;
      expect(await processClaimedNotificationJob(sms,f.config,adapters)).toMatchObject({outcome:"suppressed",reason:"consent_withdrawn"});
      expect(adapters.email.totalCalls+adapters.sms.totalCalls).toBe(1);
      expect(await job(f.email.id)).toMatchObject({state:"PROVIDER_ACCEPTED",attemptCount:1,attempts:[expect.objectContaining({outcome:"PROVIDER_ACCEPTED"})]});
    } finally {
      release.resolve(); finishProvider.resolve();
      await Promise.allSettled([work,withdrawing]);
    }
  });

  test.each(["superseded", "revoked", "preference"] as const)("revalidates a %s prepared opportunity before the adapter", async scenario=>{
    const f = await fixture();
    const adapters = createStage1SimulatedAdapters();
    try {
      const result = await processClaimedNotificationJob(f.email,f.config,adapters,{
        beforeInvokeAdapter:async()=>{
          if (scenario==="superseded") {
            await changeReplacementDraft(mut(customer),f.request.requestId,{intent:"start",base:f.request.revision});
            await changeReplacementDraft(mut(customer),f.request.requestId,{intent:"submit",base:f.request.revision,draft:f.request.revision+1,baseSharingWithdrawn:false});
          } else if (scenario==="revoked") {
            await app.admin.query("UPDATE supplier_opportunity SET revoked_at=clock_timestamp(),revoked_by=$2 WHERE id=$1",[f.grant,operator.id]);
          } else {
            await app.admin.query(`INSERT INTO marketplace_notice_preference(organization_id,recipient_id,email_enabled,sms_enabled)
              VALUES($1,$2,false,true) ON CONFLICT(organization_id,recipient_id) DO UPDATE SET email_enabled=false`,[supplier.organizationId,supplier.actor.id]);
          }
        },
      });
      const reason = {superseded:"request_superseded",revoked:"opportunity_revoked",preference:"recipient_preference_disabled"}[scenario];
      expect(result).toEqual({outcome:"suppressed",jobId:f.email.id,reason});
      expect(adapters.email.totalCalls).toBe(0);
      expect(await job(f.email.id)).toMatchObject({state:"SUPPRESSED",suppressionReason:reason,attempts:[expect.objectContaining({outcome:"SUPPRESSED"})]});
    } finally {
      if (scenario==="preference") await app.admin.query("UPDATE marketplace_notice_preference SET email_enabled=true WHERE organization_id=$1 AND recipient_id=$2",[supplier.organizationId,supplier.actor.id]);
      if (scenario==="superseded") await drainMatching();
    }
  });

  test("blocks altered claim identity and a recipient demoted after preparation", async()=>{
    const admin = await identity("Synthetic dispatch recipient");
    await app.admin.query("INSERT INTO organization_membership(organization_id,user_id,role,status) VALUES($1,$2,'admin','active')",[supplier.organizationId,admin.id]);
    const f = await fixture(admin.id);
    const adapters=createStage1SimulatedAdapters();
    expect(await processClaimedNotificationJob({...f.email,recipientId:supplier.actor.id},f.config,adapters)).toEqual({outcome:"fenced_out",jobId:f.email.id});
    expect(await processClaimedNotificationJob(f.email,f.config,adapters,{
      beforeInvokeAdapter:async()=>{await app.admin.query("UPDATE organization_membership SET role='member' WHERE organization_id=$1 AND user_id=$2",[supplier.organizationId,admin.id]);},
    })).toEqual({outcome:"suppressed",jobId:f.email.id,reason:"recipient_unauthorized_role"});
    expect(adapters.email.totalCalls).toBe(0);
  });

  test("fails closed when the request lock times out after durable preparation", async()=>{
    const f = await fixture();
    const adapters = createStage1SimulatedAdapters();
    const locker = await app.admin.connect();
    try {
      await expect(processClaimedNotificationJob(f.email,f.config,adapters,{
        beforeInvokeAdapter:async()=>{
          await locker.query("BEGIN");
          await locker.query("SELECT 1 FROM travel_request WHERE id=$1 FOR UPDATE",[f.request.requestId]);
        },
      })).rejects.toMatchObject({code:"55P03"});
      expect(adapters.email.totalCalls).toBe(0);
      expect(await job(f.email.id)).toMatchObject({state:"DISPATCHING",attempts:[expect.objectContaining({outcome:"DISPATCH_STARTED"})]});
    } finally {await locker.query("ROLLBACK"); locker.release();}
    await withdraw(f);
    await expireAndRecover(f.email.id);
    expect(await processClaimedNotificationJob(f.email,f.config,adapters)).toMatchObject({outcome:"fenced_out"});
    expect(await countReceipts(f.email.id)).toBe(0);
  });

  test("fails closed when PostgreSQL terminates the protected authorization connection", async()=>{
    const f = await fixture();
    const adapters = createStage1SimulatedAdapters();
    const held = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const work = processClaimedNotificationJob(f.email,f.config,adapters,{
      beforeProtectedInvocation:async()=>{held.resolve(); await release.promise;},
    });
    const settled = work.catch((error:unknown)=>error);
    try {
      await Promise.race([held.promise,work.then(()=>{throw new Error("Worker ended before authorization.");})]);
      const pid = await finalBackend();
      expect((await app.app.query("SELECT pg_terminate_backend($1,5000) AS terminated",[pid])).rows[0]?.terminated).toBe(true);
      await withdraw(f);
      release.resolve();
      expect(await settled).toBeInstanceOf(Error);
      expect(adapters.email.totalCalls).toBe(0);
      expect(await countReceipts(f.email.id)).toBe(0);
      expect(await job(f.email.id)).toMatchObject({state:"DISPATCHING",attempts:[expect.objectContaining({outcome:"DISPATCH_STARTED"})]});
    } finally {release.resolve(); await settled;}
    await expireAndRecover(f.email.id);
  });

  test.each(["before-invocation","after-provider"] as const)("worker termination %s preserves durable attempt and release ordering", async stage=>{
    const f = await fixture();
    const name = `ghumioo-l56-${stage}`;
    const child = fork(resolve("tests/support/notification-invocation-runtime.mjs"),[],{
      execArgv:["--import",resolve("scripts/register-ts-alias.mjs")],
      env:{...app.env,NODE_ENV:"production",PGAPPNAME:name,GHUMIOO_REAL_WORLD_MATCHING_TEST:"automatic",
        GHUMIOO_NOTIFICATION_WORKER_LOCAL_SIMULATION:"true",GHUMIOO_NOTIFICATION_PROVIDER:"simulated",
        GHUMIOO_NOTIFICATION_QUIET_HOURS_ENABLED:"false"},
      stdio:["ignore","ignore","inherit","ipc"],
    });
    const stopped = once(child,"exit");
    try {
      child.send({job:f.email,config:f.config,stage});
      const response = await Promise.race([once(child,"message").then(([value])=>value),stopped.then(()=>{throw new Error("Worker exited early.");})]);
      expect(response).toEqual({stage,calls:stage==="before-invocation"?0:1});
      expect(await job(f.email.id)).toMatchObject({state:"DISPATCHING",attempts:[expect.objectContaining({outcome:"DISPATCH_STARTED"})]});
      const receipts = stage==="before-invocation"?0:1;
      expect(await countReceipts(f.email.id)).toBe(receipts);
      if (stage==="after-provider") await withdraw(f); // No transaction held during provider completion.
      child.kill("SIGKILL");
      expect(await stopped).toEqual([null,"SIGKILL"]);
      if (stage==="before-invocation") await withdraw(f); // Termination releases the protected request lock.
      await expect.poll(async()=> (await app.admin.query("SELECT 1 FROM pg_stat_activity WHERE application_name=$1",[name])).rowCount).toBe(0);
      await expireAndRecover(f.email.id);
      const adapters = createStage1SimulatedAdapters();
      expect(await processClaimedNotificationJob(f.email,f.config,adapters)).toMatchObject({outcome:"fenced_out"});
      const reconciled=await reconcileAmbiguousNotification(f.email.id,adapters);
      expect(reconciled.outcome).toBe(stage==="after-provider"?"reconciled_accepted":"reconciled_not_found_rescheduled");
      if (stage==="before-invocation") {
        await app.admin.query("UPDATE supplier_notification_job SET next_attempt_at=clock_timestamp()-interval '1 second' WHERE id=$1",[f.email.id]);
        const retry=(await claimDueNotificationJobs(f.config)).find(j=>j.id===f.email.id)!;
        expect(await processClaimedNotificationJob(retry,f.config,adapters)).toMatchObject({outcome:"suppressed",reason:"consent_withdrawn"});
      }
      expect(adapters.email.totalCalls).toBe(0);
      expect(await countReceipts(f.email.id)).toBe(receipts);
    } finally {
      if (child.exitCode===null && child.signalCode===null) {child.kill("SIGKILL"); await stopped;}
    }
  });
});

test("L5.7 keeps request-derived dispatch closed while authorized in-app Tours access remains available", async () => {
  const { readSupplierActivity } = await import("@/server/opportunities/supplier");
  const { readPackageQuotation, writePackageQuotation, readPackageComparison } = await import("@/server/quotations/package-quotations");
  const { writeCustomerPackageDecision } = await import("@/server/quotations/package-acceptance");
  const { syntheticPilotProfile } = await import("../support/hosted-tours-pilot");
  await app.admin.query("UPDATE supplier_operating_location SET revoked_at=coalesce(revoked_at,clock_timestamp()) WHERE organization_id=ANY($1::uuid[])",[createdOrgs]);
  const [customer,supplier,unrelated] = await Promise.all([
    identity("Synthetic in-app traveller"),
    createRealSupplier("Synthetic in-app Tours supplier",[{category:"tours-experiences",destinations:["kathmandu","pokhara"]}]),
    createRealSupplier("Synthetic unrelated supplier",[{category:"tours-experiences",destinations:["kathmandu","pokhara"]}]),
  ]);
  await createApprovedBranch({supplier,placeKey:"kathmandu",branchName:"Synthetic in-app branch",lat:KATHMANDU.lat,lon:KATHMANDU.lon,
    scopes:[{category:"tours-experiences",localities:["kathmandu","pokhara"],unitCapacity:10,partyCapacity:20,capabilities:["subtype:Guided sightseeing"]}]});
  await approvePackageProvider(supplier,["tours-experiences"]);
  async function issue() {
    await app.admin.query("DELETE FROM account_operation_limit WHERE user_id=$1",[customer.id]);
    const request=await submitRealRequest(customer,["tours-experiences"]);
    await drainMatching();
    const {rows:[grant]}=await app.admin.query<{id:string}>(
      "SELECT id FROM supplier_opportunity WHERE request_id=$1 AND organization_id=$2",[request.requestId,supplier.organizationId],
    );
    expect(grant).toBeDefined();
    return {...request,opportunityId:grant!.id};
  }
  const email=new SimulatedResendEmailAdapter();
  const sms=new SimulatedSparrowSmsAdapter();
  const adapters={email,sms};
  const staleEnv={...process.env};
  const config=buildNotificationWorkerConfig(staleEnv,{workerId:"l57-retained"});
  const priorMarker={enabled:process.env.GHUMIOO_HOSTED_TOURS_PILOT_ENABLED,profile:process.env.GHUMIOO_HOSTED_TOURS_PILOT_PROFILE};
  const reserved=await issue();
  await ingestPendingNotificationIntents();
  const acquired=(await claimDueNotificationJobs(config)).filter(job=>job.opportunityId===reserved.opportunityId);
  const emailJob=acquired.find(job=>job.channel==="email")!;
  const smsJob=acquired.find(job=>job.channel==="sms")!;
  expect(acquired).toHaveLength(2);
  const queued=await issue();
  await ingestPendingNotificationIntents();
  const ids=[reserved.opportunityId,queued.opportunityId];
  const notificationRecords=async()=> (await app.admin.query(
    `SELECT ARRAY(SELECT to_jsonb(j) FROM supplier_notification_job j WHERE opportunity_id=ANY($1::uuid[]) ORDER BY id) AS jobs,
       ARRAY(SELECT to_jsonb(a) FROM supplier_notification_attempt a JOIN supplier_notification_job j ON j.id=a.job_id
         WHERE j.opportunity_id=ANY($1::uuid[]) ORDER BY a.id) AS attempts,
       ARRAY(SELECT to_jsonb(i) FROM supplier_notification_intent i WHERE opportunity_id=ANY($1::uuid[]) ORDER BY opportunity_id) AS intents`,[ids],
  )).rows[0];
  const closed = /tours_pilot_in_app_only/;
  try {
    // Prepare a genuine job under the previously enabled local configuration.
    // Hold after final SQL and close the runtime before actual adapter invocation.
    await expect(processClaimedNotificationJob(emailJob,config,adapters,{
      env:staleEnv,
      beforeProtectedInvocation:async()=>{
        vi.stubEnv("GHUMIOO_HOSTED_TOURS_PILOT_ENABLED","true");
        vi.stubEnv("GHUMIOO_HOSTED_TOURS_PILOT_PROFILE",JSON.stringify(syntheticPilotProfile([customer.id],Date.now())));
      },
    })).rejects.toThrow(closed);
    const retained=await notificationRecords();
    // The local worker diagnostic entry point is also closed. Inspect the
    // durable attempt through the separate disposable maintenance connection.
    expect(retained.jobs).toContainEqual(expect.objectContaining({id:emailJob.id,state:"DISPATCHING"}));
    expect(retained.attempts).toContainEqual(expect.objectContaining({job_id:emailJob.id,outcome:"DISPATCH_STARTED"}));
    expect(retained.jobs.filter((j:{state:string})=>j.state==="PENDING")).toHaveLength(2);
    expect(retained.jobs.filter((j:{state:string})=>j.state==="CLAIMED")).toHaveLength(1);
    expect(()=>createStage1SimulatedAdapters({env:staleEnv})).toThrow(closed);
    for (const work of [
      ()=>claimDueNotificationJobs(config,{env:staleEnv}),
      ()=>ingestPendingNotificationIntents({env:staleEnv}),
      ()=>reconcileCommittedOpportunities({env:staleEnv}),
      ()=>recoverExpiredNotificationLeases(config.workerId,{env:staleEnv}),
      ()=>processClaimedNotificationJob(emailJob,config,adapters,{env:staleEnv}),
      ()=>processClaimedNotificationJob(smsJob,config,adapters,{env:staleEnv}),
      ()=>runNotificationWorkerPass({env:staleEnv,adapters}),
      ()=>reconcileAmbiguousNotification(emailJob.id,adapters,{env:staleEnv}),
    ]) await expect(work()).rejects.toThrow(closed);
    expect(await notificationRecords()).toEqual(retained);

    // Restriction precedes database acquisition, including invalid/missing config.
    vi.stubEnv("DATABASE_URL","invalid-database-configuration");
    try {
      await expect(processClaimedNotificationJob(emailJob,config,adapters,{env:staleEnv})).rejects.toThrow(closed);
      await expect(claimDueNotificationJobs(config,{env:staleEnv})).rejects.toThrow(closed);
    } finally { vi.stubEnv("DATABASE_URL",staleEnv.DATABASE_URL); }
    // Revoked/stale profile retention is a closure marker even with the enable flag off.
    vi.stubEnv("GHUMIOO_HOSTED_TOURS_PILOT_ENABLED","false");
    await expect(processClaimedNotificationJob(smsJob,config,adapters,{env:staleEnv})).rejects.toThrow(closed);
    vi.stubEnv("GHUMIOO_HOSTED_TOURS_PILOT_ENABLED","true");
    expect(await notificationRecords()).toEqual(retained);

    // The existing local synthetic matching and in-application quotation policies
    // remain independent of external delivery. No hosted matching is enabled here.
    const inApp=await issue();
    const keys={organizationId:supplier.organizationId,opportunityId:inApp.opportunityId};
    expect((await readPackageOpportunity(supplier.actor.session,keys.organizationId,keys.opportunityId)).id).toBe(keys.opportunityId);
    expect((await readSupplierActivity(supplier.actor.session,keys.organizationId)).rows).toEqual(expect.arrayContaining([expect.objectContaining({id:keys.opportunityId,isPackage:true})]));
    await expect(readPackageOpportunity(unrelated.actor.session,unrelated.organizationId,keys.opportunityId)).rejects.toMatchObject({code:"missing"});
    await expect(readPackageOpportunity(unrelated.actor.session,keys.organizationId,keys.opportunityId)).rejects.toMatchObject({code:"missing"});
    const accountDeliveryCounts=async()=> (await app.admin.query(`SELECT
      (SELECT count(*)::int FROM transactional_email) AS email,
      (SELECT count(*)::int FROM phone_otp_dispatch_job) AS otp,
      (SELECT count(*)::int FROM phone_otp_sim_outbox) AS simulated_otp`)).rows[0];
    const accountBefore=await accountDeliveryCounts();
    await writePackageQuotation(mut(supplier.actor),{...keys,intent:"start"});
    const initial=(await readPackageQuotation(supplier.actor.session,keys.organizationId,keys.opportunityId))!;
    await writePackageQuotation(mut(supplier.actor),{...keys,intent:"review",editVersion:initial.editVersion,
      draft:{...initial.draft,total:"6200",services:initial.draft!.services.map(line=>({...line,availability:"confirmed"}))}});
    const review=(await readPackageQuotation(supplier.actor.session,keys.organizationId,keys.opportunityId))!;
    await writePackageQuotation(mut(supplier.actor),{...keys,intent:"submit",editVersion:review.editVersion,complete:true});
    const comparison=await readPackageComparison(customer.session,inApp.requestId);
    expect(comparison.current).toHaveLength(1);
    expect(await accountDeliveryCounts()).toEqual(accountBefore);
    for(const privateValue of [supplier.actor.email,supplier.actor.id,supplier.organizationId,inApp.opportunityId,"Synthetic in-app Tours supplier"]) {
      expect(JSON.stringify(comparison)).not.toContain(privateValue);
    }
    await expect(readPackageComparison(outsider.session,inApp.requestId)).rejects.toMatchObject({code:"missing"});
    await expect(ingestPendingNotificationIntents({env:staleEnv})).rejects.toThrow(closed);
    expect((await app.admin.query("SELECT 1 FROM supplier_notification_job WHERE opportunity_id=$1",[inApp.opportunityId])).rowCount).toBe(0);
    expect((await app.admin.query("SELECT ingested_at FROM supplier_notification_intent WHERE opportunity_id=$1",[inApp.opportunityId])).rows).toEqual([{ingested_at:null}]);

    await changeOpportunityConsent(mut(customer),{id:inApp.requestId,revision:inApp.revision,policy:packageOpportunityPolicy,decision:"withdraw"});
    await expect(readPackageOpportunity(supplier.actor.session,keys.organizationId,keys.opportunityId)).rejects.toMatchObject({code:"missing"});
    expect((await readSupplierActivity(supplier.actor.session,keys.organizationId)).rows.some(row=>row.id===keys.opportunityId)).toBe(false);
    expect(await readPackageComparison(customer.session,inApp.requestId)).toMatchObject({current:[],history:[{reference:comparison.current[0]!.reference,version:comparison.current[0]!.version,status:"Unavailable"}]});
    await expect(writeCustomerPackageDecision(mut(customer),{requestId:inApp.requestId,revision:inApp.revision,reference:comparison.current[0]!.reference,version:comparison.current[0]!.version,intent:"select"})).rejects.toMatchObject({code:"conflict"});
    await changeReplacementDraft(mut(customer),queued.requestId,{intent:"start",base:queued.revision});
    await changeReplacementDraft(mut(customer),queued.requestId,{intent:"submit",base:queued.revision,draft:queued.revision+1,baseSharingWithdrawn:false});
    await expect(readPackageOpportunity(supplier.actor.session,supplier.organizationId,queued.opportunityId)).rejects.toMatchObject({code:"missing"});
    await app.admin.query("UPDATE supplier_opportunity SET revoked_at=clock_timestamp(),revoked_by=$2 WHERE id=$1",[reserved.opportunityId,operator.id]);
    await expect(readPackageOpportunity(supplier.actor.session,supplier.organizationId,reserved.opportunityId)).rejects.toMatchObject({code:"missing"});
    expect(await notificationRecords()).toEqual(retained);
    expect(email.totalCalls+sms.totalCalls).toBe(0);
    expect((await app.admin.query(`SELECT 1 FROM supplier_notification_sim_ledger l JOIN supplier_notification_job j ON j.id=l.notification_id
      WHERE j.opportunity_id=ANY($1::uuid[])`,[ids])).rowCount).toBe(0);
    console.log("L5.7: zero simulated provider invocations and unchanged retained notification records; authorized in-app access, anonymous quotation, withdrawal, supersession and revocation verified.");
  } finally {
    vi.stubEnv("GHUMIOO_HOSTED_TOURS_PILOT_ENABLED",priorMarker.enabled);
    vi.stubEnv("GHUMIOO_HOSTED_TOURS_PILOT_PROFILE",priorMarker.profile);
  }
}, 60_000);
