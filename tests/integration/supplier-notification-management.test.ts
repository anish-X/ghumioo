import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { runner } from "node-pg-migrate";
import { nextNotificationDay } from "../support/notification-clock";
import { withUpgradeDatabase } from "../support/upgrade-database";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import type { ConsumerQuotationCategory } from "@/config/category-capabilities";
import type { DestinationId } from "@/config/destinations";
import { parseMobileNumber } from "@/features/accounts/phone";
import { blankDraft, blankService, type RequestDraft } from "@/features/travel-requests/draft";
import { unsealSimulatedOtpPayload } from "@/server/auth/otp-crypto";
import { requestPhoneOtp, startPhoneChange, verifyPhoneOtp } from "@/server/auth/phone-verification";
import { runGeographicMatch } from "@/server/geographic-matching/matcher";
import { SimulatedResendEmailAdapter } from "@/server/notifications/adapters/simulated-resend";
import { SimulatedSparrowSmsAdapter } from "@/server/notifications/adapters/simulated-sparrow-sms";
import {
  inspectNotificationJobs,
  readOperatorNotificationDashboard,
  readOperatorNotificationJobDetail,
} from "@/server/notifications/diagnostics";
import { ingestPendingNotificationIntents, replayOpportunityIngestion } from "@/server/notifications/ingestion";
import {
  authorizePersonalSmsConsent,
  designatePrimarySmsRecipient,
  readSupplierNotificationManagement,
  removePrimarySmsRecipient,
  setOrganizationSmsEnabled,
  updateSupplierPersonalPreference,
  withdrawPersonalSmsConsent,
} from "@/server/notifications/management";
import {
  claimDueNotificationJobs,
  processClaimedNotificationJob,
  resolveAmbiguousNotification,
  runNotificationWorkerPass,
} from "@/server/notifications/worker";
import { updateMembership } from "@/server/organizations/memberships";
import { createTravelRequest, saveTravelRequest, transitionTravelRequest } from "@/server/travel-requests/requests";
import { fixturePassword, startFoundation } from "../support/foundation";
import { approveFixtureSupplier, fixtureUserId } from "../support/opportunities";
import { serviceOpportunityPolicy, type OpportunityCategory } from "@/features/opportunities/contract";
import type { ServiceAttributes } from "@/features/service-scope/contract";

vi.mock(import("@/server/opportunities/policy"), async (original) => ({
  ...(await original()),
  customerQuotationComparisonEnabled: vi.fn(() => true),
}));

type Actor = Awaited<ReturnType<typeof identity>>;

let app: Awaited<ReturnType<typeof startFoundation>>;
let operatorFull: Actor;
let operatorInspectOnly: Actor;
let operatorPlainAdmin: Actor;
let outsider: Actor;
const createdOrgs: string[] = [];
const createdPlaces: Array<{ key: string; revision: number }> = [];
const temporarilyRetiredPlaces: Array<{ key: string; revision: number }> = [];

const KATHMANDU = { lat: 27.70169, lon: 85.3206 };
const POKHARA = { lat: 28.26689, lon: 83.96851 };
let policyDay: Awaited<ReturnType<typeof nextNotificationDay>>;

let phoneSeq = 6000;
function nextPhone(): string {
  phoneSeq += 1;
  return `+977980000${String(phoneSeq).padStart(4, "0")}`;
}

async function identity(name: string, options?: { verifiedPhone?: string | null }) {
  const actor = await app.provision(undefined, name);
  const id = await fixtureUserId(app.admin, actor.email);
  if (options?.verifiedPhone !== undefined) {
    if (options.verifiedPhone === null) {
      await app.admin.query(`DELETE FROM user_contact WHERE user_id = $1`, [id]);
    } else {
      await app.admin.query(
        `INSERT INTO user_contact (user_id, phone_e164, phone_country, phone_verified_at, phone_verification_generation, phone_provenance)
         VALUES ($1, $2, 'NP', clock_timestamp(), 1, 'fixture')
         ON CONFLICT (user_id) DO UPDATE
           SET phone_e164 = EXCLUDED.phone_e164,
               phone_verified_at = clock_timestamp(),
               phone_verification_generation = user_contact.phone_verification_generation + 1,
               updated_at = clock_timestamp()`,
        [id, options.verifiedPhone],
      );
    }
  }
  return { ...actor, id };
}

function mut(actor: Actor) {
  const headers = new Headers(actor.session);
  headers.set("Origin", app.baseURL);
  headers.set("Host", new URL(app.baseURL).host);
  return headers;
}

async function grantWebAuthnAssurance(userId: string, verifiedSecondsAgo = 10) {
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
    [`notif-mgmt-cred-${userId}-${randomUUID().slice(0, 8)}`, userId, grant!.grant_id, Buffer.from("test-key")],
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

async function createApprovedBranch(input: {
  organizationId: string;
  ownerId: string;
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
  const { rows: [branch] } = await app.admin.query<{ id: string }>(
    `INSERT INTO supplier_operating_location (
       organization_id, revision, place_key, place_revision, branch_name, business_address,
       latitude, longitude, coordinate_precision_metres, coordinate_source, location_provenance,
       status, submitted_by, submitted_at, created_by
     )
     VALUES ($1, 1, $2, $3, $4, 'Reviewed Nepal business office', $5, $6, 15, 'map_selection',
             'supplier-submitted-reviewed', 'submitted', $7, clock_timestamp() - interval '15 minutes', $7)
     RETURNING id`,
    [input.organizationId, input.placeKey, place!.revision, input.branchName, input.lat, input.lon, input.ownerId],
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
    [branch!.id, operatorFull.id],
  );
  return branch!;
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
) {
  await app.admin.query(`DELETE FROM account_operation_limit WHERE user_id = $1`, [customer.id]);
  const id = await createTravelRequest(mut(customer), randomUUID(), {});
  const draft: RequestDraft = {
    ...blankDraft(),
    startingLocation: { known: "kathmandu", custom: "" },
    destination: { known: "pokhara", custom: "" },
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
    notes: "PRIVATE_CUSTOMER_NOTES_MGMT_9841000999",
    services: categories.map((cat) => {
      const anchor: DestinationId = cat === "hotels-stays" || cat === "tours-experiences" ? "pokhara" : "kathmandu";
      const quantity = cat === "tours-experiences" ? 3 : 1;
      const schedule =
        cat === "hotels-stays"
          ? { dates: { mode: "exact" as const, start: "2099-08-11", end: "2099-08-13", time: "" }, party: { adults: 2, children: 1 } }
          : { dates: { mode: "exact" as const, start: "2099-08-10", end: "", time: "08:30" } };
      return {
        ...blankService(cat),
        quantity,
        locations: cat === "transport" || cat === "bus-rentals" ? [{ known: "pokhara", custom: "" }] : undefined,
        matchingLocation: { known: anchor, custom: "" },
        schedule,
        attributes: defaultServiceAttributes(cat),
      };
    }),
    step: 4,
  };
  const saved = await saveTravelRequest(mut(customer), id, draft, 1);
  await transitionTravelRequest(mut(customer), id, "submit", saved.revision);
  return { requestId: id, revision: saved.revision };
}

async function drainMatching() {
  for (let i = 0; i < 40; i++) {
    if (!(await runGeographicMatch())) break;
  }
}

// Advance only the deferred row when exercising a wake-up. PostgreSQL still
// selects and leases it through the normal worker path.
async function deferredSms(opportunityId: string) {
  await runNotificationWorkerPass({
    adapters: { email: new SimulatedResendEmailAdapter(), sms: new SimulatedSparrowSmsAdapter() },
    now: () => policyDay(6, 50),
  });
  const job = (await inspectNotificationJobs({ opportunityId })).find(({ channel }) => channel === "sms");
  expect(job).toMatchObject({ state: "RETRY_SCHEDULED", attemptCount: 0, nextAttemptAt: policyDay(7) });
  return job!.id;
}

async function makeDue(id: string) {
  await app.admin.query("UPDATE supplier_notification_job SET next_attempt_at=clock_timestamp() WHERE id=$1", [id]);
}

async function readSimulatedOtp(challengeId: string): Promise<string> {
  const { rows: [row] } = await app.admin.query<{ encrypted_payload: string }>(
    `SELECT encrypted_payload FROM phone_otp_sim_outbox WHERE challenge_id = $1`,
    [challengeId],
  );
  const payload = unsealSimulatedOtpPayload(challengeId, row!.encrypted_payload, process.env.AUTH_OTP_SECRET!);
  return payload.otp;
}

beforeAll(async () => {
  app = await startFoundation(3209, true, true, false, true, true, {
    hostname: "localhost",
    platformFixtures: false,
  });
  policyDay = await nextNotificationDay(app.admin);
  for (const [key, value] of Object.entries(app.env)) {
    if (value) vi.stubEnv(key, value);
  }
  vi.stubEnv("GHUMIOO_GEO_FIXTURES", "");
  vi.stubEnv("GHUMIOO_REAL_WORLD_MATCHING_TEST", "automatic");
  vi.stubEnv("GHUMIOO_NOTIFICATION_WORKER_LOCAL_SIMULATION", "true");
  vi.stubEnv("GHUMIOO_NOTIFICATION_PROVIDER", "simulated");
  vi.stubEnv("GHUMIOO_NOTIFICATION_QUIET_HOURS_ENABLED", "true");
  vi.stubEnv("GHUMIOO_GEO_BATCH_SIZE", "12");

  await app.admin.query(`DELETE FROM supplier_notification_rate_window`);
  await app.admin.query(
    `UPDATE geographic_match_job SET status = 'suppressed', lease_token = NULL, lease_until = NULL
      WHERE status IN ('queued', 'matching')`,
  );
  await app.admin.query(
    `UPDATE supplier_notification_intent SET ingested_at = coalesce(ingested_at, clock_timestamp()) WHERE ingested_at IS NULL`,
  );
  await app.admin.query(
    `UPDATE supplier_notification_job
        SET state = 'SUPPRESSED', suppression_reason = 'policy_closed', terminal_outcome = 'SUPPRESSED',
            terminal_at = clock_timestamp(), claim_token = NULL, claimed_by = NULL, claimed_at = NULL, lease_expires_at = NULL
      WHERE state IN ('PENDING', 'CLAIMED', 'DISPATCHING', 'RETRY_SCHEDULED', 'AMBIGUOUS')`,
  );

  [operatorFull, operatorInspectOnly, operatorPlainAdmin, outsider] = await Promise.all([
    identity("Notif Mgmt Full Operator"),
    identity("Notif Mgmt Inspect Operator"),
    identity("Notif Mgmt Plain Admin"),
    identity("Notif Mgmt Outsider"),
  ]);

  for (const op of [operatorFull, operatorInspectOnly, operatorPlainAdmin]) {
    await app.admin.query(`INSERT INTO platform_administrator (user_id) VALUES ($1)`, [op.id]);
    await grantWebAuthnAssurance(op.id, 10);
  }
  await app.admin.query(
    `INSERT INTO notification_operator (user_id, auth_generation, can_inspect, can_resolve_ambiguous)
     SELECT id, decision_auth_generation, true, true FROM "user" WHERE id = $1`,
    [operatorFull.id],
  );
  await app.admin.query(
    `INSERT INTO notification_operator (user_id, auth_generation, can_inspect, can_resolve_ambiguous)
     SELECT id, decision_auth_generation, true, false FROM "user" WHERE id = $1`,
    [operatorInspectOnly.id],
  );

  const nextRev = async (key: string) => {
    const { rows: prevActive } = await app.admin.query<{ place_key: string; revision: number }>(
      `UPDATE geographic_place
          SET retired_at = GREATEST(clock_timestamp(), coalesce(verified_at, clock_timestamp()))
        WHERE place_key = $1 AND verified_at IS NOT NULL AND retired_at IS NULL
        RETURNING place_key, revision`,
      [key],
    );
    for (const row of prevActive) temporarilyRetiredPlaces.push({ key: row.place_key, revision: row.revision });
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

describe("Phase 6.3B.3B.1B Supplier Notification Management", () => {
  test("1. Recipient eligibility, explicit consent, self-designation, privacy masking, cross-org isolation, and concurrent designation", { timeout: 60_000 }, async () => {
    const ownerPhone = nextPhone();
    const admin1Phone = nextPhone();
    const admin2Phone = nextPhone();
    const [owner, admin1, admin2, unverifiedAdmin, memberRole, otherOrgOwner] = await Promise.all([
      identity("SMS Mgmt Owner", { verifiedPhone: ownerPhone }),
      identity("SMS Mgmt Admin 1", { verifiedPhone: admin1Phone }),
      identity("SMS Mgmt Admin 2", { verifiedPhone: admin2Phone }),
      identity("SMS Mgmt Unverified Admin", { verifiedPhone: null }),
      identity("SMS Mgmt Member", { verifiedPhone: nextPhone() }),
      identity("Other Org Owner", { verifiedPhone: nextPhone() }),
    ]);

    const orgId = await approveFixtureSupplier(app.admin, owner.id, "Mgmt Pokhara Resort", [
      { category: "hotels-stays", destinations: ["pokhara"] },
    ]);
    const otherOrgId = await approveFixtureSupplier(app.admin, otherOrgOwner.id, "Other Supplier", [
      { category: "hotels-stays", destinations: ["pokhara"] },
    ]);
    createdOrgs.push(orgId, otherOrgId);

    await app.admin.query(
      `INSERT INTO organization_membership (organization_id, user_id, role, status)
       VALUES ($1, $2, 'admin', 'active'),
              ($1, $3, 'admin', 'active'),
              ($1, $4, 'admin', 'active'),
              ($1, $5, 'member', 'active')`,
      [orgId, admin1.id, admin2.id, unverifiedAdmin.id, memberRole.id],
    );

    // Default state: organization SMS is OFF and no primary recipient is designated.
    const initialView = await readSupplierNotificationManagement(mut(owner), orgId);
    expect(initialView.organizationSms.enabled).toBe(false);
    expect(initialView.organizationSms.primaryRecipientId).toBeNull();
    // Privacy check: complete phone numbers of other members must NEVER appear.
    const initialSerialized = JSON.stringify(initialView);
    expect(initialSerialized).not.toContain(admin1Phone);
    expect(initialSerialized).not.toContain(admin2Phone);
    expect(initialSerialized).not.toContain(ownerPhone);

    // Enabling org SMS without a designated primary recipient must fail closed.
    await expect(setOrganizationSmsEnabled(mut(owner), orgId, { enabled: true })).rejects.toMatchObject({
      code: "conflict",
    });

    // Non-consenting verified member cannot be silently designated by manager.
    await expect(
      designatePrimarySmsRecipient(mut(owner), orgId, { targetUserId: admin1.id }),
    ).rejects.toMatchObject({ code: "conflict" });

    // Unverified admin cannot authorize or be designated.
    await expect(authorizePersonalSmsConsent(mut(unverifiedAdmin), orgId)).rejects.toMatchObject({
      code: "contact_verification_required",
    });
    await expect(
      designatePrimarySmsRecipient(mut(owner), orgId, { targetUserId: unverifiedAdmin.id }),
    ).rejects.toMatchObject({ code: "conflict" });

    // Ineligible role ('member') cannot access or be designated.
    await expect(readSupplierNotificationManagement(mut(memberRole), orgId)).rejects.toMatchObject({
      code: "missing",
    });
    await expect(
      designatePrimarySmsRecipient(mut(owner), orgId, { targetUserId: memberRole.id }),
    ).rejects.toMatchObject({ code: "conflict" });

    // Cross-organization designation & cross-tenant management denied.
    await expect(readSupplierNotificationManagement(mut(otherOrgOwner), orgId)).rejects.toMatchObject({
      code: "missing",
    });
    await expect(
      designatePrimarySmsRecipient(mut(owner), orgId, { targetUserId: otherOrgOwner.id }),
    ).rejects.toMatchObject({ code: "conflict" });

    // Owner authorizes own verified personal mobile (zero redundant OTP) and self-designates.
    const authRes = await authorizePersonalSmsConsent(mut(owner), orgId);
    expect(authRes.maskedPhone).toContain("*");
    expect(authRes.maskedPhone).not.toContain(ownerPhone);

    const selfDesig = await designatePrimarySmsRecipient(mut(owner), orgId, {
      targetUserId: owner.id,
      enableOrgSms: true,
    });
    expect(selfDesig.primaryRecipientId).toBe(owner.id);
    expect(selfDesig.smsEnabled).toBe(true);

    // Admin 1 opts out of personal SMS -> even after consent, manager cannot override opt-out!
    await authorizePersonalSmsConsent(mut(admin1), orgId);
    await updateSupplierPersonalPreference(mut(admin1), orgId, { channel: "sms", enabled: false });
    await expect(
      designatePrimarySmsRecipient(mut(owner), orgId, { targetUserId: admin1.id }),
    ).rejects.toMatchObject({ code: "conflict" });
    await updateSupplierPersonalPreference(mut(admin1), orgId, { channel: "sms", enabled: true });

    // Admin 2 also authorizes -> concurrent primary designations serialize cleanly via organization FOR UPDATE.
    await authorizePersonalSmsConsent(mut(admin2), orgId);
    const [r1, r2] = await Promise.all([
      designatePrimarySmsRecipient(mut(owner), orgId, { targetUserId: admin1.id }),
      designatePrimarySmsRecipient(mut(owner), orgId, { targetUserId: admin2.id }),
    ]);
    expect([admin1.id, admin2.id]).toContain(r1.primaryRecipientId);
    expect([admin1.id, admin2.id]).toContain(r2.primaryRecipientId);

    const { rows: [settingsAfterRace] } = await app.admin.query<{ primary_sms_recipient_id: string }>(
      `SELECT primary_sms_recipient_id FROM supplier_notification_org_settings WHERE organization_id = $1`,
      [orgId],
    );
    expect([admin1.id, admin2.id]).toContain(settingsAfterRace!.primary_sms_recipient_id);

    // Remove primary designation clears pointer and advances generation.
    const removed = await removePrimarySmsRecipient(mut(owner), orgId);
    expect(removed.removed).toBe(true);
    const afterRemove = await readSupplierNotificationManagement(mut(owner), orgId);
    expect(afterRemove.organizationSms.primaryRecipientId).toBeNull();
  });

  test("2. Database-level org-opportunity SMS invariant, multi-email independence, replacement non-duplication, and missing-SMS non-blocking", async () => {
    const customer = await identity("SMS Invariant Customer", { verifiedPhone: nextPhone() });
    const owner = await identity("Invariant Owner", { verifiedPhone: nextPhone() });
    const admin = await identity("Invariant Admin", { verifiedPhone: nextPhone() });
    const noSmsOwner = await identity("No-SMS Supplier Owner", { verifiedPhone: nextPhone() });

    const orgId = await approveFixtureSupplier(app.admin, owner.id, "Invariant Hotel", [
      { category: "hotels-stays", destinations: ["pokhara"] },
    ]);
    const noSmsOrgId = await approveFixtureSupplier(app.admin, noSmsOwner.id, "Email-Only Hotel", [
      { category: "hotels-stays", destinations: ["pokhara"] },
    ]);
    createdOrgs.push(orgId, noSmsOrgId);

    await app.admin.query(
      `INSERT INTO organization_membership (organization_id, user_id, role, status) VALUES ($1, $2, 'admin', 'active')`,
      [orgId, admin.id],
    );
    await authorizePersonalSmsConsent(mut(owner), orgId);
    await authorizePersonalSmsConsent(mut(admin), orgId);
    await designatePrimarySmsRecipient(mut(owner), orgId, { targetUserId: owner.id, enableOrgSms: true });

    const branch1 = await createApprovedBranch({
      organizationId: orgId,
      ownerId: owner.id,
      placeKey: "pokhara",
      branchName: "Invariant Branch",
      lat: POKHARA.lat,
      lon: POKHARA.lon,
      scopes: [{ category: "hotels-stays", localities: ["pokhara"], unitCapacity: 10, partyCapacity: 20, capabilities: ["subtype:Hotel"] }],
    });
    const branch2 = await createApprovedBranch({
      organizationId: noSmsOrgId,
      ownerId: noSmsOwner.id,
      placeKey: "pokhara",
      branchName: "Email-Only Branch",
      lat: POKHARA.lat,
      lon: POKHARA.lon,
      scopes: [{ category: "hotels-stays", localities: ["pokhara"], unitCapacity: 10, partyCapacity: 20, capabilities: ["subtype:Hotel"] }],
    });

    try {
      const req = await submitRealRequest(customer, ["hotels-stays"]);
      await drainMatching();

      const { rows: opps } = await app.admin.query<{ id: string; organization_id: string }>(
        `SELECT id, organization_id FROM supplier_opportunity WHERE request_id = $1`,
        [req.requestId],
      );
      const mainOpp = opps.find((o) => o.organization_id === orgId)!;
      const noSmsOpp = opps.find((o) => o.organization_id === noSmsOrgId)!;
      expect(mainOpp).toBeDefined();
      expect(noSmsOpp).toBeDefined();

      // Ingest concurrently + replay -> strictly 1 SMS job for orgId, 2 Email jobs (owner + admin), 0 SMS for noSmsOrgId (non-blocking!).
      await ingestPendingNotificationIntents();
      await Promise.all([
        replayOpportunityIngestion(mainOpp.id),
        replayOpportunityIngestion(mainOpp.id),
      ]);

      const mainJobs = await inspectNotificationJobs({ opportunityId: mainOpp.id });
      expect(mainJobs.filter((j) => j.channel === "sms")).toHaveLength(1);
      expect(mainJobs.filter((j) => j.channel === "email")).toHaveLength(2);

      const noSmsJobs = await inspectNotificationJobs({ opportunityId: noSmsOpp.id });
      expect(noSmsJobs.filter((j) => j.channel === "sms")).toHaveLength(0);
      expect(noSmsJobs.filter((j) => j.channel === "email")).toHaveLength(1);

      // Direct DB-layer protection: inserting a second SMS job for admin on same (opportunity_id, organization_id) is BLOCKED by trigger!
      await expect(
        app.admin.query(
          `INSERT INTO supplier_notification_job (
             opportunity_id, organization_id, recipient_id, channel, purpose,
             match_policy, template_key, recipient_generation, membership_generation,
             idempotency_key, correlation_id, state, max_attempts, next_attempt_at, expires_at, delivery_mode
           )
           VALUES ($1, $2, $3, 'sms', 'opportunity_issued', 'service-50000-wgs84-real-v1', 'supplier-opportunity-v1',
                   0, 0, $4, gen_random_uuid(), 'PENDING', 5, clock_timestamp(), clock_timestamp() + interval '1 day', 'local_simulated')`,
          [mainOpp.id, orgId, admin.id, `ghm-notif-v1:${"a".repeat(40)}`],
        ),
      ).rejects.toMatchObject({ code: "23514" });

      const waitingSms = await deferredSms(mainOpp.id);
      // Replace primary while the original SMS is waiting for the delivery window.
      // 1) Replay ingestion MUST NOT create a second SMS job for admin.
      // 2) Existing queued SMS job for owner MUST retain original recipient and FAIL CLOSED (`not_primary_sms_recipient`).
      // 3) Both Email jobs still dispatch & succeed independently!
      await designatePrimarySmsRecipient(mut(owner), orgId, { targetUserId: admin.id });
      const replayAfterReplace = await replayOpportunityIngestion(mainOpp.id);
      expect(replayAfterReplace.jobsCreated).toBe(0);
      await makeDue(waitingSms);

      await runNotificationWorkerPass({
        adapters: { email: new SimulatedResendEmailAdapter(), sms: new SimulatedSparrowSmsAdapter() },
        now: () => policyDay(10, 45),
      });

      const jobsAfterDispatch = await inspectNotificationJobs({ opportunityId: mainOpp.id });
      expect(jobsAfterDispatch.filter((j) => j.channel === "sms")).toHaveLength(1);
      expect(jobsAfterDispatch.find((j) => j.channel === "sms")).toMatchObject({
        state: "SUPPRESSED",
        suppressionReason: "not_primary_sms_recipient",
      });
      expect(jobsAfterDispatch.filter((j) => j.channel === "email" && j.state === "PROVIDER_ACCEPTED")).toHaveLength(2);

      // New opportunity after replacement uses the NEW primary recipient (admin) and accepts cleanly!
      const req2 = await submitRealRequest(customer, ["hotels-stays"]);
      await drainMatching();
      const { rows: [opp2] } = await app.admin.query<{ id: string }>(
        `SELECT id FROM supplier_opportunity WHERE request_id = $1 AND organization_id = $2`,
        [req2.requestId, orgId],
      );
      await runNotificationWorkerPass({
        adapters: { email: new SimulatedResendEmailAdapter(), sms: new SimulatedSparrowSmsAdapter() },
        now: () => policyDay(10, 45),
      });
      const opp2Jobs = await inspectNotificationJobs({ opportunityId: opp2!.id });
      expect(opp2Jobs.filter((j) => j.channel === "sms")).toHaveLength(1);
      expect(opp2Jobs.find((j) => j.channel === "sms")?.state).toBe("PROVIDER_ACCEPTED");
      const { rows: [res2] } = await app.admin.query<{ recipient_id: string }>(
        `SELECT recipient_id FROM supplier_opportunity_sms_reservation WHERE opportunity_id = $1 AND organization_id = $2`,
        [opp2!.id, orgId],
      );
      expect(res2!.recipient_id).toBe(admin.id);
    } finally {
      await app.admin.query(
        `UPDATE supplier_operating_location SET revoked_at = coalesce(revoked_at, clock_timestamp()) WHERE id = ANY($1::uuid[])`,
        [[branch1.id, branch2.id]],
      );
    }
  });

  test("3. Revocation triggers: consent withdrawal, role downgrade, membership revocation, personal mobile replacement, and concurrent race safety", async () => {
    const customer = await identity("Revocation Customer", { verifiedPhone: nextPhone() });
    const owner = await identity("Revocation Owner", { verifiedPhone: nextPhone() });
    const adminA = await identity("Revocation Admin A", { verifiedPhone: nextPhone() });
    const adminB = await identity("Revocation Admin B", { verifiedPhone: nextPhone() });

    const orgId = await approveFixtureSupplier(app.admin, owner.id, "Revocation Hotel", [
      { category: "hotels-stays", destinations: ["pokhara"] },
    ]);
    createdOrgs.push(orgId);
    await app.admin.query(
      `INSERT INTO organization_membership (organization_id, user_id, role, status)
       VALUES ($1, $2, 'admin', 'active'), ($1, $3, 'admin', 'active')`,
      [orgId, adminA.id, adminB.id],
    );

    const branch = await createApprovedBranch({
      organizationId: orgId,
      ownerId: owner.id,
      placeKey: "pokhara",
      branchName: "Revocation Branch",
      lat: POKHARA.lat,
      lon: POKHARA.lon,
      scopes: [{ category: "hotels-stays", localities: ["pokhara"], unitCapacity: 10, partyCapacity: 20, capabilities: ["subtype:Hotel"] }],
    });

    const createAndIngestOpp = async () => {
      const req = await submitRealRequest(customer, ["hotels-stays"]);
      await drainMatching();
      const { rows: [opp] } = await app.admin.query<{ id: string }>(
        `SELECT id FROM supplier_opportunity WHERE request_id = $1 AND organization_id = $2`,
        [req.requestId, orgId],
      );
      await ingestPendingNotificationIntents();
      return opp!.id;
    };

    try {
      // A) Consent withdrawal immediately before dispatch
      await authorizePersonalSmsConsent(mut(owner), orgId);
      await designatePrimarySmsRecipient(mut(owner), orgId, { targetUserId: owner.id, enableOrgSms: true });
      const oppA = await createAndIngestOpp();
      const waitingSms = await deferredSms(oppA);
      await withdrawPersonalSmsConsent(mut(owner), orgId);
      const afterWithdraw = await readSupplierNotificationManagement(mut(owner), orgId);
      expect(afterWithdraw.organizationSms.primaryRecipientId).toBeNull();
      await makeDue(waitingSms);
      await runNotificationWorkerPass({
        adapters: { email: new SimulatedResendEmailAdapter(), sms: new SimulatedSparrowSmsAdapter() },
        now: () => policyDay(10, 45),
      });
      expect(
        (await inspectNotificationJobs({ opportunityId: oppA })).find((j) => j.channel === "sms"),
      ).toMatchObject({ state: "SUPPRESSED", suppressionReason: "recipient_sms_consent_missing" });

      // B) Role downgrade (admin -> member) automatically revokes consent & clears primary
      await authorizePersonalSmsConsent(mut(adminA), orgId);
      await designatePrimarySmsRecipient(mut(owner), orgId, { targetUserId: adminA.id, enableOrgSms: true });
      const oppB = await createAndIngestOpp();
      await updateMembership(mut(owner), orgId, { userId: adminA.id, change: "member" });
      const { rows: [orgAfterDemote] } = await app.admin.query<{ primary_sms_recipient_id: string | null }>(
        `SELECT primary_sms_recipient_id FROM supplier_notification_org_settings WHERE organization_id = $1`,
        [orgId],
      );
      expect(orgAfterDemote!.primary_sms_recipient_id).toBeNull();
      await runNotificationWorkerPass({
        adapters: { email: new SimulatedResendEmailAdapter(), sms: new SimulatedSparrowSmsAdapter() },
        now: () => policyDay(10, 45),
      });
      expect(
        (await inspectNotificationJobs({ opportunityId: oppB })).find((j) => j.channel === "sms"),
      ).toMatchObject({ state: "SUPPRESSED", suppressionReason: "recipient_unauthorized_role" });

      // C) Membership revocation automatically revokes consent & clears primary
      await authorizePersonalSmsConsent(mut(adminB), orgId);
      await designatePrimarySmsRecipient(mut(owner), orgId, { targetUserId: adminB.id, enableOrgSms: true });
      const oppC = await createAndIngestOpp();
      await updateMembership(mut(owner), orgId, { userId: adminB.id, change: "revoke" });
      await runNotificationWorkerPass({
        adapters: { email: new SimulatedResendEmailAdapter(), sms: new SimulatedSparrowSmsAdapter() },
        now: () => policyDay(10, 45),
      });
      expect(
        (await inspectNotificationJobs({ opportunityId: oppC })).find((j) => j.channel === "sms"),
      ).toMatchObject({ state: "SUPPRESSED", suppressionReason: "recipient_membership_revoked" });

      // D) Personal mobile replacement via OTP atomically invalidates supplier_notification_contact,
      //    revokes org SMS consent (`personal_phone_changed`), clears primary, and suppresses pending SMS!
      await authorizePersonalSmsConsent(mut(owner), orgId);
      await designatePrimarySmsRecipient(mut(owner), orgId, { targetUserId: owner.id, enableOrgSms: true });
      const oppD = await createAndIngestOpp();

      const parsedNew = parseMobileNumber(nextPhone(), "NP");
      if (!parsedNew.ok) throw new Error(parsedNew.message);
      const changeReq = await startPhoneChange(
        mut(owner),
        { password: fixturePassword, phone: parsedNew.value },
        "127.0.0.1",
      );
      expect(changeReq.ok).toBe(true);
      if (!changeReq.ok) throw new Error(changeReq.message);
      const changeOtp = await readSimulatedOtp(changeReq.challengeId);

      // Run personal mobile replacement concurrently with worker pass to prove ZERO deadlocks!
      const [verifyRes] = await Promise.all([
        verifyPhoneOtp(mut(owner), { purpose: "verify_phone_change", code: changeOtp }, "127.0.0.1"),
        runNotificationWorkerPass({
          adapters: { email: new SimulatedResendEmailAdapter(), sms: new SimulatedSparrowSmsAdapter() },
          now: () => policyDay(10, 45),
        }),
      ]);
      expect(verifyRes.ok).toBe(true);

      // Post-replacement state MUST show revoked consent (`personal_phone_changed`) and cleared primary!
      const postReplace = await readSupplierNotificationManagement(mut(owner), orgId);
      expect(postReplace.actor.consentStatus).toBe("revoked");
      expect(postReplace.actor.consentRevocationReason).toBe("personal_phone_changed");
      expect(postReplace.organizationSms.primaryRecipientId).toBeNull();
      const jobsD = await inspectNotificationJobs({ opportunityId: oppD });
      expect(["SUPPRESSED", "PROVIDER_ACCEPTED"]).toContain(jobsD.find((j) => j.channel === "sms")?.state);
    } finally {
      await app.admin.query(
        `UPDATE supplier_operating_location SET revoked_at = coalesce(revoked_at, clock_timestamp()) WHERE id = $1`,
        [branch.id],
      );
    }
  });

  test("4. Routine SMS quiet-hour deferral (06:50/22:00 NPT), expiration suppression, revalidation at 07:00 NPT, and 24/7 OTP independence", async () => {
    const customer = await identity("Quiet Customer", { verifiedPhone: nextPhone() });
    const owner = await identity("Quiet Owner", { verifiedPhone: nextPhone() });
    const orgId = await approveFixtureSupplier(app.admin, owner.id, "Quiet Hours Hotel", [
      { category: "hotels-stays", destinations: ["pokhara"] },
    ]);
    createdOrgs.push(orgId);
    await authorizePersonalSmsConsent(mut(owner), orgId);
    await designatePrimarySmsRecipient(mut(owner), orgId, { targetUserId: owner.id, enableOrgSms: true });

    const branch = await createApprovedBranch({
      organizationId: orgId,
      ownerId: owner.id,
      placeKey: "pokhara",
      branchName: "Quiet Branch",
      lat: POKHARA.lat,
      lon: POKHARA.lon,
      scopes: [{ category: "hotels-stays", localities: ["pokhara"], unitCapacity: 10, partyCapacity: 20, capabilities: ["subtype:Hotel"] }],
    });

    try {
      // A) 06:50 NPT -> SMS deferred to 07:00 NPT (0 attempts consumed!), Email accepted immediately!
      const req1 = await submitRealRequest(customer, ["hotels-stays"]);
      await drainMatching();
      const { rows: [opp1] } = await app.admin.query<{ id: string }>(
        `SELECT id FROM supplier_opportunity WHERE request_id = $1 AND organization_id = $2`,
        [req1.requestId, orgId],
      );
      await ingestPendingNotificationIntents();

      const npt0650 = policyDay(6, 50); // 06:50 NPT
      const npt0700 = policyDay(7, 0); // 07:00 NPT
      await runNotificationWorkerPass({
        adapters: { email: new SimulatedResendEmailAdapter(), sms: new SimulatedSparrowSmsAdapter() },
        now: () => npt0650,
      });

      let jobs1 = await inspectNotificationJobs({ opportunityId: opp1!.id });
      const sms1 = jobs1.find((j) => j.channel === "sms")!;
      expect(sms1.state).toBe("RETRY_SCHEDULED");
      expect(sms1.lastFailureCode).toBe("quiet_hours");
      expect(sms1.attemptCount).toBe(0); // Quiet-hour deferral does NOT consume attempt budget!
      expect(sms1.nextAttemptAt.toISOString()).toBe(npt0700.toISOString());
      expect(jobs1.find((j) => j.channel === "email")?.state).toBe("PROVIDER_ACCEPTED");

      // Advance due timestamp to simulate reaching 07:00 NPT -> deferred SMS revalidates & dispatches!
      await app.admin.query(
        `UPDATE supplier_notification_job SET next_attempt_at = clock_timestamp() - interval '1 second' WHERE id = $1`,
        [sms1.id],
      );
      await runNotificationWorkerPass({
        adapters: { email: new SimulatedResendEmailAdapter(), sms: new SimulatedSparrowSmsAdapter() },
        now: () => npt0700,
      });
      jobs1 = await inspectNotificationJobs({ opportunityId: opp1!.id });
      expect(jobs1.find((j) => j.channel === "sms")?.state).toBe("PROVIDER_ACCEPTED");
      expect(jobs1.find((j) => j.channel === "sms")?.attemptCount).toBe(1);

      // B) 22:00 NPT when opportunity expires BEFORE 07:00 NPT next day -> SUPPRESSED (`opportunity_expired`), never sent late!
      for (const expiry of [policyDay(3, 0, 1), policyDay(7, 0, 1)]) {
        const req2 = await submitRealRequest(customer, ["hotels-stays"]);
        await drainMatching();
        const { rows: [opp2] } = await app.admin.query<{ id: string }>(
          `SELECT id FROM supplier_opportunity WHERE request_id = $1 AND organization_id = $2`,
          [req2.requestId, orgId],
        );
        await ingestPendingNotificationIntents();

        const npt2200 = policyDay(22, 0); // 22:00 NPT
        await app.admin.query(
          `UPDATE supplier_opportunity SET expires_at = $2 WHERE id = $1`,
          [opp2!.id, expiry],
        );
        await runNotificationWorkerPass({
          adapters: { email: new SimulatedResendEmailAdapter(), sms: new SimulatedSparrowSmsAdapter() },
          now: () => npt2200,
        });
        const jobs2 = await inspectNotificationJobs({ opportunityId: opp2!.id });
        expect(jobs2.find((j) => j.channel === "sms")).toMatchObject({
          state: "SUPPRESSED",
          suppressionReason: "opportunity_expired",
          attemptCount: 0,
        });
        expect(jobs2.find((j) => j.channel === "email")?.state).toBe("PROVIDER_ACCEPTED");
      }

      // C) Account verification OTP remains available 24/7 independently of marketplace quiet hours!
      const unverifiedUser = await identity("Quiet Night OTP User", { verifiedPhone: null });
      const parsedNightPhone = parseMobileNumber(nextPhone(), "NP");
      if (!parsedNightPhone.ok) throw new Error(parsedNightPhone.message);
      const otpRes = await requestPhoneOtp(
        mut(unverifiedUser),
        { purpose: "verify_account_phone", phone: parsedNightPhone.value },
        "127.0.0.1",
      );
      expect(otpRes.ok).toBe(true);
    } finally {
      await app.admin.query(
        `UPDATE supplier_operating_location SET revoked_at = coalesce(revoked_at, clock_timestamp()) WHERE id = $1`,
        [branch.id],
      );
    }
  });

  test("5. Operator capability separation, privacy-safe dashboard, WebAuthn assurance, COI denial, ambiguous SMS safety, and fencing guard", async () => {
    const customer = await identity("Op Sec Customer", { verifiedPhone: nextPhone() });
    const owner = await identity("Op Sec Owner", { verifiedPhone: nextPhone() });
    const orgId = await approveFixtureSupplier(app.admin, owner.id, "Op Sec Hotel", [
      { category: "hotels-stays", destinations: ["pokhara"] },
    ]);
    createdOrgs.push(orgId);
    await authorizePersonalSmsConsent(mut(owner), orgId);
    await designatePrimarySmsRecipient(mut(owner), orgId, { targetUserId: owner.id, enableOrgSms: true });

    const branch = await createApprovedBranch({
      organizationId: orgId,
      ownerId: owner.id,
      placeKey: "pokhara",
      branchName: "Op Sec Branch",
      lat: POKHARA.lat,
      lon: POKHARA.lon,
      scopes: [{ category: "hotels-stays", localities: ["pokhara"], unitCapacity: 10, partyCapacity: 20, capabilities: ["subtype:Hotel"] }],
    });

    try {
      const req = await submitRealRequest(customer, ["hotels-stays"]);
      await drainMatching();
      const { rows: [opp] } = await app.admin.query<{ id: string }>(
        `SELECT id FROM supplier_opportunity WHERE request_id = $1 AND organization_id = $2`,
        [req.requestId, orgId],
      );
      await ingestPendingNotificationIntents();

      // Produce an AMBIGUOUS SMS job via simulated timeout after possible acceptance.
      const ambigSms = new SimulatedSparrowSmsAdapter({
        defaultFault: { mode: "timeout_after_possible_acceptance", recordAccepted: true },
      });
      await runNotificationWorkerPass({
        adapters: { email: new SimulatedResendEmailAdapter(), sms: ambigSms },
        now: () => policyDay(10, 45),
      });
      const oppJobs = await inspectNotificationJobs({ opportunityId: opp!.id });
      const smsJob = oppJobs.find((j) => j.channel === "sms")!;
      expect(smsJob.state).toBe("AMBIGUOUS");

      // 1) Outsider & plain platform admin (without notification_operator capability) are DENIED!
      await expect(readOperatorNotificationDashboard(mut(outsider))).rejects.toMatchObject({ code: "forbidden" });
      await expect(readOperatorNotificationDashboard(mut(operatorPlainAdmin))).rejects.toMatchObject({
        code: "forbidden",
      });

      // 2) Inspect-only operator can view dashboard & job detail (privacy-safe), DENIED on resolution!
      const inspectDash = await readOperatorNotificationDashboard(mut(operatorInspectOnly), {
        channel: "sms",
        state: "AMBIGUOUS",
        opportunityId: opp!.id,
      });
      expect(inspectDash.capabilities).toEqual({ canInspect: true, canResolveAmbiguous: false });
      expect(inspectDash.jobs.some((j) => j.id === smsJob.id)).toBe(true);
      const inspectDetail = await readOperatorNotificationJobDetail(mut(operatorInspectOnly), smsJob.id);
      expect(inspectDetail.job.canAbandonAmbiguous).toBe(false);
      // Privacy check: zero raw phone/email/customer details in operator dashboard or job detail!
      const opSerialized = JSON.stringify({ inspectDash, inspectDetail });
      expect(opSerialized).not.toContain(customer.email);
      expect(opSerialized).not.toContain(owner.email);
      expect(opSerialized).not.toContain("PRIVATE_CUSTOMER_NOTES_MGMT");

      await expect(
        resolveAmbiguousNotification(mut(operatorInspectOnly), {
          jobId: smsJob.id,
          decision: "mark_failed_terminal",
          note: "Inspect-only operator should be denied",
          expectedFencingToken: smsJob.fencingToken,
        }),
      ).rejects.toMatchObject({ code: "forbidden" });

      // 3) Full operator with stale (>5m) WebAuthn assurance is DENIED (`operator_mfa`).
      await grantWebAuthnAssurance(operatorFull.id, 360);
      await expect(
        resolveAmbiguousNotification(mut(operatorFull), {
          jobId: smsJob.id,
          decision: "mark_failed_terminal",
          note: "Stale WebAuthn should fail closed",
          expectedFencingToken: smsJob.fencingToken,
        }),
      ).rejects.toMatchObject({ code: "operator_mfa", reason: "recent" });

      // Refresh recent WebAuthn (<5m)
      await grantWebAuthnAssurance(operatorFull.id, 10);

      // 4) Prohibited ambiguous SMS resend is DENIED (409 conflict) AND DB trigger rejects re-queue (23514).
      await expect(
        resolveAmbiguousNotification(mut(operatorFull), {
          jobId: smsJob.id,
          decision: "authorize_resend",
          note: "Attempting prohibited SMS resend",
          expectedFencingToken: smsJob.fencingToken,
        }),
      ).rejects.toMatchObject({ code: "conflict" });
      await expect(
        app.admin.query(`UPDATE supplier_notification_job SET state = 'PENDING' WHERE id = $1`, [smsJob.id]),
      ).rejects.toMatchObject({ code: "23514" });

      // 5) Stale fencing token is rejected (409 conflict).
      await expect(
        resolveAmbiguousNotification(mut(operatorFull), {
          jobId: smsJob.id,
          decision: "mark_failed_terminal",
          note: "Stale fencing token test",
          expectedFencingToken: smsJob.fencingToken + 99,
        }),
      ).rejects.toMatchObject({ code: "conflict" });

      // 6) Conflict-of-interest operator (affiliated with supplier org) is DENIED (403 forbidden).
      await app.admin.query(
        `INSERT INTO organization_membership (organization_id, user_id, role, status) VALUES ($1, $2, 'member', 'active')`,
        [orgId, operatorFull.id],
      );
      await expect(
        resolveAmbiguousNotification(mut(operatorFull), {
          jobId: smsJob.id,
          decision: "mark_failed_terminal",
          note: "Conflicted operator should be denied",
          expectedFencingToken: smsJob.fencingToken,
        }),
      ).rejects.toMatchObject({ code: "forbidden" });
      await app.admin.query(
        `DELETE FROM organization_membership WHERE organization_id = $1 AND user_id = $2`,
        [orgId, operatorFull.id],
      );

      // 7) Authorized abandonment with recent WebAuthn & exact fencing token SUCCEEDS and records immutable audit!
      const resolved = await resolveAmbiguousNotification(mut(operatorFull), {
        jobId: smsJob.id,
        decision: "mark_failed_terminal",
        note: "Verified attempt timeout; permanently abandoning ambiguous SMS job.",
        expectedFencingToken: smsJob.fencingToken,
      });
      expect(resolved).toEqual({ jobId: smsJob.id, decision: "mark_failed_terminal" });

      // Repeated resolution rejected!
      await expect(
        resolveAmbiguousNotification(mut(operatorFull), {
          jobId: smsJob.id,
          decision: "mark_failed_terminal",
          note: "Duplicate resolution must be rejected",
          expectedFencingToken: smsJob.fencingToken,
        }),
      ).rejects.toMatchObject({ code: "conflict" });

      const auditCheck = await app.admin.query(
        `SELECT action, metadata FROM audit_event WHERE resource_type = 'supplier_notification' AND resource_id = $1 AND action = 'supplier_notification.ambiguous_resolved'`,
        [smsJob.id],
      );
      expect(auditCheck.rowCount).toBe(1);
    } finally {
      await app.admin.query(
        `UPDATE supplier_operating_location SET revoked_at = coalesce(revoked_at, clock_timestamp()) WHERE id = $1`,
        [branch.id],
      );
    }
  });

  test("6. Competing workers claim without duplicate dispatch", async () => {
    // Part A: Two competing workers claiming the same due jobs
    const customer = await identity("Race Worker Customer", { verifiedPhone: nextPhone() });
    const owner = await identity("Race Worker Owner", { verifiedPhone: nextPhone() });
    const orgId = await approveFixtureSupplier(app.admin, owner.id, "Race Worker Hotel", [
      { category: "hotels-stays", destinations: ["pokhara"] },
    ]);
    createdOrgs.push(orgId);
    await authorizePersonalSmsConsent(mut(owner), orgId);
    await designatePrimarySmsRecipient(mut(owner), orgId, { targetUserId: owner.id, enableOrgSms: true });
    const branch = await createApprovedBranch({
      organizationId: orgId,
      ownerId: owner.id,
      placeKey: "pokhara",
      branchName: "Race Branch",
      lat: POKHARA.lat,
      lon: POKHARA.lon,
      scopes: [{ category: "hotels-stays", localities: ["pokhara"], unitCapacity: 10, partyCapacity: 20, capabilities: ["subtype:Hotel"] }],
    });

    try {
      const req = await submitRealRequest(customer, ["hotels-stays"]);
      await drainMatching();
      await ingestPendingNotificationIntents();
      const { rows: [opp] } = await app.admin.query<{ id: string }>(
        `SELECT id FROM supplier_opportunity WHERE request_id = $1 AND organization_id = $2`,
        [req.requestId, orgId],
      );
      const emailAdapter = new SimulatedResendEmailAdapter();
      const smsAdapter = new SimulatedSparrowSmsAdapter();
      const [claimA, claimB] = await Promise.all([
        claimDueNotificationJobs({
          workerId: "race-worker-a",
          batchSize: 25,
          concurrency: 5,
          maxAttempts: 5,
          initialRetryDelaySeconds: 30,
          maxRetryDelaySeconds: 1800,
          leaseSeconds: 30,
          providerTimeoutMs: 5000,
          pollIntervalMs: 2000,
          emailEnabled: true,
          smsEnabled: true,
          rateLimits: {
            globalPerMinute: { email: 120, sms: 60 },
            orgPerHour: { email: 60, sms: 30 },
            recipientPerMinute: { email: 15, sms: 10 },
          },
          quietHours: { enabled: true, startHourNpt: 22, endHourNpt: 7, channels: ["sms"] },
        }),
        claimDueNotificationJobs({
          workerId: "race-worker-b",
          batchSize: 25,
          concurrency: 5,
          maxAttempts: 5,
          initialRetryDelaySeconds: 30,
          maxRetryDelaySeconds: 1800,
          leaseSeconds: 30,
          providerTimeoutMs: 5000,
          pollIntervalMs: 2000,
          emailEnabled: true,
          smsEnabled: true,
          rateLimits: {
            globalPerMinute: { email: 120, sms: 60 },
            orgPerHour: { email: 60, sms: 30 },
            recipientPerMinute: { email: 15, sms: 10 },
          },
          quietHours: { enabled: true, startHourNpt: 22, endHourNpt: 7, channels: ["sms"] },
        }),
      ]);
      const claimedIds = [...claimA, ...claimB].map((j) => j.id);
      expect(new Set(claimedIds).size).toBe(claimedIds.length); // Zero double-claims!
      const cfg = {
        workerId: "race-worker-a",
        batchSize: 25,
        concurrency: 5,
        maxAttempts: 5,
        initialRetryDelaySeconds: 30,
        maxRetryDelaySeconds: 1800,
        leaseSeconds: 30,
        providerTimeoutMs: 5000,
        pollIntervalMs: 2000,
        emailEnabled: true,
        smsEnabled: true,
        rateLimits: {
          globalPerMinute: { email: 120, sms: 60 },
          orgPerHour: { email: 60, sms: 30 },
          recipientPerMinute: { email: 15, sms: 10 },
        },
        quietHours: { enabled: true, startHourNpt: 22, endHourNpt: 7, channels: ["sms"] as const },
      };
      for (const j of [...claimA, ...claimB]) {
        await processClaimedNotificationJob(j, cfg, { email: emailAdapter, sms: smsAdapter }, { now: () => policyDay(10, 45) });
      }
      const oppJobs = await inspectNotificationJobs({ opportunityId: opp!.id });
      expect(oppJobs.filter((j) => j.channel === "sms" && j.state === "PROVIDER_ACCEPTED")).toHaveLength(1);
      expect(smsAdapter.totalCalls).toBe(1);
    } finally {
      await app.admin.query(
        `UPDATE supplier_operating_location SET revoked_at = coalesce(revoked_at, clock_timestamp()) WHERE id = $1`,
        [branch.id],
      );
    }

  });

  test("Migration 032 through 034 preserves legacy accounts and safely recovers historical SMS jobs", async () => {
    await withUpgradeDatabase(async (upgPool, upgRuntimePool, upgMigUrl, runtimeName) => {
      const migrate = (count?: number) => runner({ databaseUrl: upgMigUrl.href, direction: "up", count,
        dir: "db/migrations", migrationsTable: "ghumioo_migrations", checkOrder: true, log: () => {} });

      await migrate(32);
      await upgPool.query(`INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt", status)
        VALUES ('legacy32', 'Legacy', 'legacy32@example.test', true, now(), now(), 'active')`);
      await migrate(1);

      // Seed historical pre-034 users, verified user_contact, org, opportunity, and TWO multi-recipient SMS jobs:
      // 1) acceptedJob (PROVIDER_ACCEPTED) + pendingDup (PENDING) on oppA
      // 2) ambiguousJob (AMBIGUOUS) + pendingDupB (PENDING) on oppB
      const u1 = "hist-u1";
      const u2 = "hist-u2";
      const cust = "hist-cust";
      const org = randomUUID();
      const reqId = randomUUID();
      const oppA = randomUUID();
      const oppB = randomUUID();
      const accJobId = randomUUID();
      const pendDupA = randomUUID();
      const ambJobId = randomUUID();
      const pendDupB = randomUUID();
      const appId = randomUUID();

      await upgPool.query(
        `INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt", status)
         VALUES ($1, 'Hist Owner', 'hist-o@example.test', true, now(), now(), 'active'),
                ($2, 'Hist Admin', 'hist-a@example.test', true, now(), now(), 'active'),
                ($3, 'Hist Cust', 'hist-c@example.test', true, now(), now(), 'active')`,
        [u1, u2, cust],
      );
      await upgPool.query(
        `INSERT INTO user_contact (user_id, phone_e164, phone_country, phone_verified_at, phone_verification_generation, phone_provenance)
         VALUES ($1, '+9779800009001', 'NP', clock_timestamp(), 1, 'registration'),
                ($2, '+9779800009002', 'NP', clock_timestamp(), 1, 'registration')`,
        [u1, u2],
      );
      await upgPool.query(
        `INSERT INTO organization (id, type, display_name, status) VALUES ($1, 'supplier', 'Hist Hotel', 'active')`,
        [org],
      );
      await upgPool.query(
        `INSERT INTO supplier_profile (organization_id, business_name, verification_status, eligibility_status)
         VALUES ($1, 'Hist Hotel', 'verified', 'eligible')`,
        [org],
      );
      await upgPool.query(
        `INSERT INTO organization_membership (organization_id, user_id, role, status)
         VALUES ($1, $2, 'owner', 'active'), ($1, $3, 'admin', 'active')`,
        [org, u1, u2],
      );
      const seedClient = await upgPool.connect();
      try {
        await seedClient.query("BEGIN");
        await seedClient.query(
          `INSERT INTO supplier_application (id, applicant_id, organization_id, status, revision, version)
           VALUES ($1, $2, $3, 'approved', 1, 1)`,
          [appId, u1, org],
        );
        await seedClient.query(
          `INSERT INTO supplier_application_revision (application_id, revision, business_name, content)
           VALUES ($1, 1, 'Hist Hotel', '{}'::jsonb)`,
          [appId],
        );
        await seedClient.query(
          `INSERT INTO supplier_application_scope (application_id, revision, kind, value)
           VALUES ($1, 1, 'category', 'hotels-stays'), ($1, 1, 'category', 'bus-rentals')`,
          [appId],
        );
        await seedClient.query(
          `INSERT INTO travel_request (id, customer_id, creation_key, status, revision, source)
           VALUES ($1, $2, $3, 'submitted', 1, 'planner')`,
          [reqId, cust, randomUUID()],
        );
        await seedClient.query(
          `INSERT INTO travel_request_revision (
             request_id, revision, destination, destination_id, starting_location, starting_location_id,
             date_mode, departure_date, return_date, duration, adults, children, budget_mode, preferences, editor_step
           )
           VALUES ($1, 1, '', 'pokhara', '', 'kathmandu',
                   'exact', current_date + 30, current_date + 32, NULL, 2, 0, 'flexible', '{"additionalDestinations":[]}'::jsonb, 4)`,
          [reqId],
        );
        await seedClient.query(
          `INSERT INTO travel_request_service (
             request_id, revision, position, category_id, quantity, required, preference, details, locations, attributes, matching_location
           )
           VALUES
             ($1, 1, 1, 'hotels-stays', 1, true, '', '', '[{"known":"pokhara","custom":""}]'::jsonb, '{"subtype":"Hotel"}'::jsonb, '{"known":"pokhara","custom":""}'::jsonb),
             ($1, 1, 2, 'bus-rentals', 1, true, '', '', '[{"known":"pokhara","custom":""}]'::jsonb, '{"subtype":"Coach","route":"One way"}'::jsonb, '{"known":"kathmandu","custom":""}'::jsonb)`,
          [reqId],
        );
        await seedClient.query(
          `INSERT INTO travel_opportunity_consent (request_id, revision, policy_version, granted_by, expires_at)
           VALUES ($1, 1, $2, $3, clock_timestamp() + interval '5 days')`,
          [reqId, serviceOpportunityPolicy, cust],
        );
        await seedClient.query("COMMIT");
      } catch (err) {
        await seedClient.query("ROLLBACK").catch(() => {});
        throw err;
      } finally {
        seedClient.release();
      }
      await upgPool.query(
        `INSERT INTO supplier_opportunity (
           id, request_id, revision, category_id, organization_id, application_id, application_revision,
           policy_version, projection, created_by, expires_at
         )
         VALUES
           ($1, $3, 1, 'hotels-stays', $4, $5, 1, $6, '{}'::jsonb, $7, clock_timestamp() + interval '1 day'),
           ($2, $3, 1, 'bus-rentals', $4, $5, 1, $6, '{}'::jsonb, $7, clock_timestamp() + interval '1 day')`,
        [oppA, oppB, reqId, org, appId, serviceOpportunityPolicy, u1],
      );

      // Pre-034 allows inserting 2 SMS jobs per opportunity (different recipients)
      await upgPool.query(
        `INSERT INTO supplier_notification_job (
           id, opportunity_id, organization_id, recipient_id, channel, purpose,
           match_policy, template_key, recipient_generation, membership_generation,
           idempotency_key, correlation_id, state, max_attempts, next_attempt_at, expires_at, delivery_mode
         )
         VALUES
           ($1, $5, $7, $8, 'sms', 'opportunity_issued', 'service-50000-wgs84-real-v1', 'supplier-opportunity-v1', 0, 0, $10, gen_random_uuid(), 'PENDING', 5, clock_timestamp(), clock_timestamp() + interval '1 day', 'local_simulated'),
           ($2, $5, $7, $9, 'sms', 'opportunity_issued', 'service-50000-wgs84-real-v1', 'supplier-opportunity-v1', 0, 0, $11, gen_random_uuid(), 'PENDING', 5, clock_timestamp(), clock_timestamp() + interval '1 day', 'local_simulated'),
           ($3, $6, $7, $8, 'sms', 'opportunity_issued', 'service-50000-wgs84-real-v1', 'supplier-opportunity-v1', 0, 0, $12, gen_random_uuid(), 'PENDING', 5, clock_timestamp(), clock_timestamp() + interval '1 day', 'local_simulated'),
           ($4, $6, $7, $9, 'sms', 'opportunity_issued', 'service-50000-wgs84-real-v1', 'supplier-opportunity-v1', 0, 0, $13, gen_random_uuid(), 'PENDING', 5, clock_timestamp(), clock_timestamp() + interval '1 day', 'local_simulated')`,
        [
          accJobId, pendDupA, ambJobId, pendDupB,
          oppA, oppB, org, u1, u2,
          `ghm-notif-v1:${"1".repeat(40)}`,
          `ghm-notif-v1:${"2".repeat(40)}`,
          `ghm-notif-v1:${"3".repeat(40)}`,
          `ghm-notif-v1:${"4".repeat(40)}`,
        ],
      );
      // Advance accJobId -> CLAIMED -> DISPATCHING -> PROVIDER_ACCEPTED, and ambJobId -> CLAIMED -> DISPATCHING -> AMBIGUOUS
      for (const [jid, finalState] of [[accJobId, "PROVIDER_ACCEPTED"], [ambJobId, "AMBIGUOUS"]] as const) {
        const tok = randomUUID();
        await upgPool.query(
          `UPDATE supplier_notification_job SET state = 'CLAIMED', fencing_token = 1, claim_token = $2, claimed_by = 'w1', claimed_at = clock_timestamp(), lease_expires_at = clock_timestamp() + interval '30s' WHERE id = $1`,
          [jid, tok],
        );
        await upgPool.query(
          `UPDATE supplier_notification_job SET state = 'DISPATCHING', attempt_count = 1, last_dispatch_started_at = clock_timestamp() WHERE id = $1`,
          [jid],
        );
        if (finalState === "PROVIDER_ACCEPTED") {
          await upgPool.query(
            `UPDATE supplier_notification_job SET state = 'PROVIDER_ACCEPTED', provider_ref = 'sim-hist-1', accepted_at = clock_timestamp(), terminal_outcome = 'PROVIDER_ACCEPTED', terminal_at = clock_timestamp(), claim_token = NULL, claimed_by = NULL, claimed_at = NULL, lease_expires_at = NULL WHERE id = $1`,
            [jid],
          );
        } else {
          await upgPool.query(
            `UPDATE supplier_notification_job SET state = 'AMBIGUOUS', last_failure_code = 'timeout_unknown_acceptance', claim_token = NULL, claimed_by = NULL, claimed_at = NULL, lease_expires_at = NULL WHERE id = $1`,
            [jid],
          );
        }
      }

      const historic = new Map<string, string>();
      for (const state of ["CLAIMED", "RETRY_SCHEDULED", "DISPATCHING"]) {
        const recipient = "historical-" + state.toLowerCase();
        const id = randomUUID();
        await upgPool.query(`INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt", status)
          VALUES ($1, 'Historical recipient', $2, true, now(), now(), 'active')`, [recipient, recipient + "@example.test"]);
        await upgPool.query(`INSERT INTO organization_membership (organization_id,user_id,role,status)
          VALUES ($1,$2,'admin','active')`, [org, recipient]);
        await upgPool.query(`INSERT INTO supplier_notification_job
          (id, opportunity_id, organization_id, recipient_id, channel, purpose, match_policy, template_key,
           recipient_generation, membership_generation, idempotency_key, correlation_id, state, max_attempts,
           next_attempt_at, expires_at, delivery_mode)
          SELECT $1, opportunity_id, organization_id, $2, channel, purpose, match_policy, template_key,
            0, 0, $3, gen_random_uuid(), 'PENDING', 5, next_attempt_at, expires_at, delivery_mode
          FROM supplier_notification_job WHERE id = $4`,
          [id, recipient, "ghm-notif-v1:" + id.replaceAll("-", "") + "a".repeat(8), pendDupB]);
        await upgPool.query(`UPDATE supplier_notification_job SET state='CLAIMED', claim_token=gen_random_uuid(),
          fencing_token=1, claimed_by='historical-worker', claimed_at=now()-interval '2 minutes',
          lease_expires_at=now()-interval '1 minute' WHERE id=$1`, [id]);
        if (state === "RETRY_SCHEDULED") {
          await upgPool.query(`UPDATE supplier_notification_job SET state='RETRY_SCHEDULED', last_failure_code='rate_limited',
            claimed_at=NULL, lease_expires_at=NULL, claim_token=NULL, claimed_by=NULL WHERE id=$1`, [id]);
        }
        if (state === "DISPATCHING") {
          await upgPool.query(`UPDATE supplier_notification_job SET state='DISPATCHING', attempt_count=1,
            last_dispatch_started_at=now()-interval '90 seconds' WHERE id=$1`, [id]);
        }
        historic.set(state, id);
      }
      const history = () => upgPool.query("SELECT * FROM supplier_notification_job WHERE id=ANY($1::uuid[]) ORDER BY id",
        [[accJobId, ambJobId]]);
      const retained = (await history()).rows;

      // Apply 034 and later forward migrations, then apply current runtime grants.
      execFileSync("node", ["scripts/migrate.mjs"], {
        env: { ...process.env, MIGRATION_DATABASE_URL: upgMigUrl.href },
        stdio: "pipe",
      });
      execFileSync(
        "psql",
        [
          "-X", "-q", "-h", upgMigUrl.hostname.replace(/^\[|\]$/g, ""), "-p", upgMigUrl.port || "5432",
          "-U", decodeURIComponent(upgMigUrl.username), "-d", upgMigUrl.pathname.slice(1),
          "-v", "ON_ERROR_STOP=1", "-v", `runtime_role=${runtimeName}`,
          "-f", "db/runtime-grants.sql",
        ],
        { env: { ...process.env, PGPASSWORD: decodeURIComponent(upgMigUrl.password) }, stdio: "pipe" },
      );

      await migrate();
      expect((await history()).rows).toEqual(retained);
      const ledger = await upgPool.query<{ name: string }>("SELECT name FROM ghumioo_migrations ORDER BY id");
      expect(ledger.rows.slice(31).map(({ name }) => name)).toEqual([
        "032_notification_closeout_hardening", "033_mandatory_contact_verification",
        "034_supplier_notification_management", "035_local_otp_dispatch", "036_sparrow_mock_otp",
        "037_hosted_otp_contract",
      ]);
      expect((await upgPool.query(`SELECT "emailVerified" FROM "user" WHERE id='legacy32'`)).rows)
        .toEqual([{ emailVerified: true }]);
      expect((await upgPool.query("SELECT DISTINCT delivery_mode FROM supplier_notification_job")).rows)
        .toEqual([{ delivery_mode: "local_simulated" }]);
      const runtimeUrl = new URL(process.env.TEST_DATABASE_URL!);
      runtimeUrl.pathname = upgMigUrl.pathname;
      execFileSync(process.execPath, ["--import", "./scripts/register-ts-alias.mjs", "scripts/notification-worker.mjs", "--once"], {
        env: { ...process.env, DATABASE_URL: runtimeUrl.href }, stdio: "pipe",
      });
      for (const [before, id] of historic) {
        const { rows } = await upgPool.query("SELECT state, attempt_count FROM supplier_notification_job WHERE id=$1", [id]);
        expect(rows[0]).toEqual(before === "DISPATCHING" ? { state: "AMBIGUOUS", attempt_count: 1 }
          : { state: "SUPPRESSED", attempt_count: 0 });
      }

      // Verify historical accepted & ambiguous preserved intact; pending duplicates suppressed; reservations backfilled; contacts preserved!
      const { rows: jobsAfter } = await upgPool.query<{ id: string; state: string; suppression_reason: string | null }>(
        `SELECT id, state, suppression_reason FROM supplier_notification_job WHERE id = ANY($1::uuid[])`,
        [[accJobId, pendDupA, ambJobId, pendDupB]],
      );
      const byId = new Map(jobsAfter.map((r) => [r.id, r]));
      expect(byId.get(accJobId)?.state).toBe("PROVIDER_ACCEPTED");
      expect(byId.get(ambJobId)?.state).toBe("AMBIGUOUS");
      expect(byId.get(pendDupA)).toMatchObject({ state: "SUPPRESSED", suppression_reason: "duplicate_organization_sms_policy" });
      expect(byId.get(pendDupB)).toMatchObject({ state: "SUPPRESSED", suppression_reason: "duplicate_organization_sms_policy" });

      const { rows: reservations } = await upgPool.query<{ opportunity_id: string; job_id: string }>(
        `SELECT opportunity_id, job_id FROM supplier_opportunity_sms_reservation WHERE organization_id = $1`,
        [org],
      );
      expect(reservations).toHaveLength(2);
      expect(reservations.find((r) => r.opportunity_id === oppA)?.job_id).toBe(accJobId);
      expect(reservations.find((r) => r.opportunity_id === oppB)?.job_id).toBe(ambJobId);

      // Verified personal contacts preserved intact
      const { rows: contacts } = await upgPool.query(`SELECT user_id FROM user_contact WHERE phone_verified_at IS NOT NULL`);
      expect(contacts).toHaveLength(2);

      // Runtime least-privilege blocks (42501)
      await expect(
        upgRuntimePool.query(`INSERT INTO notification_operator (user_id, auth_generation) VALUES ($1, 0)`, [u1]),
      ).rejects.toMatchObject({ code: "42501" });
      await expect(upgRuntimePool.query(`DELETE FROM supplier_opportunity_sms_reservation`)).rejects.toMatchObject({
        code: "42501",
      });
    });
  });
});
