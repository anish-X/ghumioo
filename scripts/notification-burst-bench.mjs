import { randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { realWorldServiceMatchingPolicy } from "@/features/geographic-matching/policy";
import { buildNotificationIdempotencyKey } from "@/features/notifications/contract";
import { buildNotificationWorkerConfig } from "@/features/notifications/policy";
import { serviceOpportunityPolicy } from "@/features/opportunities/contract";
import { database } from "@/server/database/connection";
import { SimulatedResendEmailAdapter } from "@/server/notifications/adapters/simulated-resend";
import { SimulatedSparrowSmsAdapter } from "@/server/notifications/adapters/simulated-sparrow-sms";
import { ingestPendingNotificationIntents } from "@/server/notifications/ingestion";
import { recoverExpiredNotificationLeases, runNotificationWorkerPass } from "@/server/notifications/worker";

/**
 * Reproducible Stage 1 Synthetic Notification Burst Benchmark (Phase 6.3B.3A).
 * Runs strictly against an isolated loopback *_test PostgreSQL database with
 * simulated adapters only (zero live email/SMS calls).
 */
const runtimeUrl = process.env.TEST_DATABASE_URL;
const adminUrl = process.env.TEST_MIGRATION_DATABASE_URL;
if (!runtimeUrl || !adminUrl) {
  throw new Error("Set TEST_DATABASE_URL and TEST_MIGRATION_DATABASE_URL.");
}
const parsedRuntime = new URL(runtimeUrl);
if (!["127.0.0.1", "localhost", "[::1]"].includes(parsedRuntime.hostname) || !/^\/[a-z0-9_]+_test$/i.test(parsedRuntime.pathname)) {
  throw new Error("Burst benchmark requires a dedicated loopback *_test database.");
}

const simEnv = {
  ...process.env,
  DATABASE_URL: runtimeUrl,
  BETTER_AUTH_URL: "http://127.0.0.1:3000",
  BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
  SMTP_URL: "smtp://127.0.0.1:1025",
  AUTH_FROM_EMAIL: "bench@example.test",
  AUTH_LOCAL_TEST_MODE: "true",
  OPPORTUNITY_ISOLATED_TEST_ENABLED: "true",
  TRAVEL_REQUEST_SUBMISSION_ENABLED: "true",
  GHUMIOO_LOCAL_DEMO: "false",
  GHUMIOO_REAL_WORLD_MATCHING_TEST: "automatic",
  GHUMIOO_NOTIFICATION_WORKER_LOCAL_SIMULATION: "true",
  GHUMIOO_NOTIFICATION_PROVIDER: "simulated",
  GHUMIOO_NOTIFICATION_QUIET_HOURS_ENABLED: "false",
  // Raise local synthetic rate limits for burst throughput measurement while keeping global window writes active.
  GHUMIOO_NOTIFICATION_GLOBAL_EMAIL_PER_MIN: "100000",
  GHUMIOO_NOTIFICATION_GLOBAL_SMS_PER_MIN: "100000",
  GHUMIOO_NOTIFICATION_ORG_EMAIL_PER_HOUR: "100000",
  GHUMIOO_NOTIFICATION_ORG_SMS_PER_HOUR: "100000",
  GHUMIOO_NOTIFICATION_RECIPIENT_EMAIL_PER_MIN: "10000",
  GHUMIOO_NOTIFICATION_RECIPIENT_SMS_PER_MIN: "10000",
};
Object.assign(process.env, simEnv);

const requestedScenarios = process.argv
  .slice(2)
  .map((arg) => Number(arg))
  .filter((n) => Number.isInteger(n) && n > 0);
const scenarios = requestedScenarios.length > 0 ? requestedScenarios : [100, 500, 1000, 5000];

const admin = new Pool({ connectionString: adminUrl, max: 4 });
const runTag = randomUUID().slice(0, 8);
const createdOrgIds = [];
const temporarilyRetiredPlaces = [];
let createdPokharaRev = null;

async function ensurePokharaPlace() {
  const { rows: [existing] } = await admin.query(
    `SELECT revision FROM geographic_place
      WHERE place_key = 'pokhara' AND verification_status = 'verified' AND retired_at IS NULL AND provenance <> 'reviewed-synthetic-fixture'
      ORDER BY revision DESC LIMIT 1`,
  );
  if (existing) return existing.revision;
  const { rows: [maxRev] } = await admin.query(
    `SELECT coalesce(max(revision), 0)::int AS max_rev FROM geographic_place WHERE place_key = 'pokhara'`,
  );
  const { rows: prevActive } = await admin.query(
    `UPDATE geographic_place
        SET retired_at = GREATEST(clock_timestamp(), coalesce(verified_at, clock_timestamp()))
      WHERE place_key = 'pokhara' AND verified_at IS NOT NULL AND retired_at IS NULL
      RETURNING place_key, revision`,
  );
  for (const row of prevActive) {
    temporarilyRetiredPlaces.push({ key: row.place_key, revision: row.revision });
  }
  const rev = (maxRev?.max_rev ?? 0) + 1;
  createdPokharaRev = rev;
  await admin.query(
    `INSERT INTO geographic_place (
       place_key, revision, locality, province, district, latitude, longitude,
       precision_metres, provenance, verification_status, accuracy_basis, is_broad_centroid, verified_at
     )
     VALUES ('pokhara', $1, 'Pokhara', 'Gandaki', 'Kaski', 28.26689, 83.96851,
             100, 'geonames-cc-by-4', 'verified', 'operator_field_verification', false, clock_timestamp() - interval '2 minutes')`,
    [rev],
  );
  return rev;
}

async function seedFixtureBase(placeRev, supplierCount) {
  const customerId = `bench-${runTag}-customer`;
  await admin.query(
    `INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt", status)
     VALUES ($1, 'Bench Customer', $2, true, now(), now(), 'active')`,
    [customerId, `bench-${runTag}-cust@example.test`],
  );

  const suppliers = [];
  for (let i = 0; i < supplierCount; i++) {
    const userId = `bench-${runTag}-sup-${i}`;
    const phone = `+977980000${String(2000 + i).padStart(4, "0")}`;
    await admin.query(
      `INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt", status)
       VALUES ($1, $2, $3, true, now(), now(), 'active')`,
      [userId, `Bench Supplier ${i}`, `bench-${runTag}-sup-${i}@supplier.test`],
    );
    await admin.query(
      `INSERT INTO user_contact (user_id, phone_e164, phone_country, phone_verified_at, phone_verification_generation, phone_provenance)
       VALUES ($1, $2, 'NP', clock_timestamp(), 1, 'fixture')`,
      [userId, phone],
    );
    await admin.query(
      `INSERT INTO supplier_notification_contact (
         user_id, sms_phone_e164, sms_verified_at, sms_verification_generation,
         personal_contact_source, personal_phone_verification_generation
       )
       SELECT id, $2, clock_timestamp(), decision_auth_generation, 'personal_account', 1 FROM "user" WHERE id = $1`,
      [userId, phone],
    );
    const orgId = randomUUID();
    const appId = randomUUID();
    const displayName = `Bench Org ${runTag}-${i}`;
    const client = await admin.connect();
    let branchId;
    try {
      await client.query("BEGIN");
      await client.query(`INSERT INTO organization (id, type, display_name, status) VALUES ($1, 'supplier', $2, 'active')`, [orgId, displayName]);
      createdOrgIds.push(orgId);
      await client.query(
        `INSERT INTO supplier_profile (organization_id, business_name, verification_status, eligibility_status, updated_at)
         VALUES ($1, $2, 'verified', 'eligible', clock_timestamp() - interval '5 minutes')`,
        [orgId, displayName],
      );
      await client.query(
        `INSERT INTO organization_membership (organization_id, user_id, role, status) VALUES ($1, $2, 'owner', 'active')`,
        [orgId, userId],
      );
      await client.query(
        `INSERT INTO supplier_sms_recipient_consent (
           organization_id, user_id, status, authorized_at, phone_verification_generation,
           auth_generation, membership_generation, consent_generation
         )
         VALUES ($1, $2, 'authorized', clock_timestamp(), 1, 0, 0, 1)`,
        [orgId, userId],
      );
      await client.query(
        `INSERT INTO supplier_notification_org_settings (
           organization_id, sms_enabled, primary_sms_recipient_id, designation_generation,
           designated_at, designated_by, updated_by
         )
         VALUES ($1, true, $2, 1, clock_timestamp(), $2, $2)`,
        [orgId, userId],
      );
      await client.query(
        `INSERT INTO supplier_application (id, applicant_id, organization_id, status, revision, version)
         VALUES ($1, $2, $3, 'approved', 1, 4)`,
        [appId, userId, orgId],
      );
      await client.query(
        `INSERT INTO supplier_application_revision (application_id, revision, business_name, content)
         VALUES ($1, 1, $2, '{"profiles":[{"category":"hotels-stays","destinations":["pokhara"],"coverage":"","attributes":{}}]}'::jsonb)`,
        [appId, displayName],
      );
      await client.query(
        `INSERT INTO supplier_application_scope (application_id, revision, kind, value)
         VALUES ($1, 1, 'category', 'hotels-stays')`,
        [appId],
      );
      await client.query(
        `INSERT INTO supplier_application_event (application_id, version, revision, actor_id, action, from_status, to_status, feedback)
         VALUES ($1, 4, 1, $2, 'approve', 'under_review', 'approved', 'Synthetic bench supplier')`,
        [appId, userId],
      );
      const { rows: [branch] } = await client.query(
        `INSERT INTO supplier_operating_location (
           revision, organization_id, place_key, place_revision, branch_name, business_address,
           latitude, longitude, coordinate_precision_metres, coordinate_source,
           location_provenance, status, submitted_by, submitted_at, created_by
         )
         VALUES (1, $1, 'pokhara', $2, $3, 'Bench Pokhara Office', 28.26689, 83.96851, 50, 'map_selection', 'supplier-submitted-reviewed', 'submitted', $4, clock_timestamp() - interval '6 minutes', $4)
         RETURNING id`,
        [orgId, placeRev, `Bench Branch ${i}`, userId],
      );
      branchId = branch.id;
      await client.query(
        `INSERT INTO supplier_operating_scope (location_id, category_id, locality_keys, unit_capacity, party_capacity, capabilities, approved_at)
         VALUES ($1, 'hotels-stays', ARRAY['pokhara'], 10, 40, ARRAY['subtype:Hotel'], clock_timestamp() - interval '5 minutes')`,
        [branchId],
      );
      await client.query(
        `UPDATE supplier_operating_location
            SET status = 'approved', approved_at = clock_timestamp() - interval '5 minutes', reviewed_at = clock_timestamp() - interval '5 minutes'
          WHERE id = $1`,
        [branchId],
      );
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
    suppliers.push({ userId, orgId, appId, branchId });
  }
  return { customerId, suppliers };
}

async function seedOpportunitiesForJobs(customerId, suppliers, placeRev, targetLogicalJobs) {
  // Each opportunity with 1 owner/admin creates 2 logical jobs (email + sms).
  const targetOpps = Math.ceil(targetLogicalJobs / 2);
  const requestsNeeded = Math.ceil(targetOpps / suppliers.length);
  const opportunityIds = [];

  for (let r = 0; r < requestsNeeded; r++) {
    const client = await admin.connect();
    try {
      await client.query("BEGIN");
      const { rows: [req] } = await client.query(
        `INSERT INTO travel_request (customer_id, creation_key, status, revision, source)
         VALUES ($1, $2, 'submitted', 1, 'planner') RETURNING id`,
        [customerId, randomUUID()],
      );
      await client.query(
        `INSERT INTO travel_request_revision (
           request_id, revision, destination, destination_id, starting_location, starting_location_id,
           date_mode, departure_date, return_date, duration, adults, children, budget_mode, preferences, editor_step
         )
         VALUES ($1, 1, '', 'pokhara', '', 'kathmandu',
                 'exact', current_date + 30, current_date + 32, NULL, 2, 0, 'flexible', '{"additionalDestinations":[]}'::jsonb, 4)`,
        [req.id],
      );
      const { rows: [svc] } = await client.query(
        `INSERT INTO travel_request_service (
           request_id, revision, position, category_id, quantity, required, preference, details, locations, attributes, matching_location
         )
         VALUES ($1, 1, 1, 'hotels-stays', 2, true, '', '', '[{"known":"pokhara","custom":""}]'::jsonb, '{"subtype":"Hotel"}'::jsonb, '{"known":"pokhara","custom":""}'::jsonb)
         RETURNING line_id`,
        [req.id],
      );
      await client.query(
        `INSERT INTO travel_opportunity_consent (request_id, revision, policy_version, granted_by, expires_at)
         VALUES ($1, 1, $2, $3, clock_timestamp() + interval '5 days')`,
        [req.id, serviceOpportunityPolicy, customerId],
      );
      const { rows: [matchJob] } = await client.query(
        `INSERT INTO geographic_match_job (
           request_id, request_revision, service_line_id, category_id, consent_policy,
           owner_generation, mode, deadline, policy, anchor_key, anchor_revision, cohort_at, status
         )
         SELECT $1, 1, $2, 'hotels-stays', $3, u.decision_auth_generation, 'automatic',
                clock_timestamp() + interval '5 days', $4, 'pokhara', $5, clock_timestamp(), 'matched'
           FROM "user" u WHERE u.id = $6
         RETURNING id`,
        [req.id, svc.line_id, serviceOpportunityPolicy, realWorldServiceMatchingPolicy, placeRev, customerId],
      );

      const remaining = targetOpps - opportunityIds.length;
      const batchSuppliers = suppliers.slice(0, Math.min(suppliers.length, remaining));
      for (const sup of batchSuppliers) {
        await client.query(
          `INSERT INTO geographic_match_candidate (job_id, organization_id, location_id, anchor, distance_metres, status)
           VALUES ($1, $2, $3, 'service', 0, 'issued')`,
          [matchJob.id, sup.orgId, sup.branchId],
        );
        const { rows: [opp] } = await client.query(
          `INSERT INTO supplier_opportunity (
             organization_id, request_id, revision, category_id, application_id, application_revision,
             policy_version, projection, issuer, match_job_id, operating_location_id, match_anchor, created_at, expires_at
           )
           VALUES (
             $1, $2, 1, 'hotels-stays', $3, 1, $4,
             '{"category":"hotels-stays","quantity":2,"destinations":["pokhara"],"travellers":2,"dates":{"mode":"exact","start":"2027-01-10","end":"2027-01-12"}}'::jsonb,
             'geographic_worker', $5, $6, 'service', clock_timestamp(), clock_timestamp() + interval '5 days'
           )
           RETURNING id`,
          [sup.orgId, req.id, sup.appId, serviceOpportunityPolicy, matchJob.id, sup.branchId],
        );
        await client.query(
          `INSERT INTO supplier_notification_intent (opportunity_id, organization_id, match_job_id, match_policy)
           VALUES ($1, $2, $3, $4)`,
          [opp.id, sup.orgId, matchJob.id, realWorldServiceMatchingPolicy],
        );
        opportunityIds.push(opp.id);
      }
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }
  return opportunityIds;
}

try {
  console.log("=== Phase 6.3B.3A Synthetic Notification Burst Benchmark (Simulated Adapters Only) ===");
  const placeRev = await ensurePokharaPlace();
  const { customerId, suppliers } = await seedFixtureBase(placeRev, 20);
  const results = [];

  for (const targetJobs of scenarios) {
    // Isolate exact date projection for current_date + 30 so lockLiveOpportunity matches projection cleanly.
    const { rows: [dates] } = await admin.query(
      `SELECT to_char(current_date + 30, 'YYYY-MM-DD') AS dep, to_char(current_date + 32, 'YYYY-MM-DD') AS ret`,
    );
    const oppIds = await seedOpportunitiesForJobs(customerId, suppliers, placeRev, targetJobs);
    await admin.query(
      `UPDATE supplier_opportunity
          SET projection = jsonb_set(jsonb_set(projection, '{dates,start}', to_jsonb($2::text)), '{dates,end}', to_jsonb($3::text))
        WHERE id = ANY($1::uuid[])`,
      [oppIds, dates.dep, dates.ret],
    );

    const ingestStart = performance.now();
    let totalIngestedJobs = 0;
    while (true) {
      const res = await ingestPendingNotificationIntents({ batchSize: 100 });
      totalIngestedJobs += res.jobsCreated;
      if (res.intentsProcessed === 0) break;
    }
    const ingestMs = performance.now() - ingestStart;

    const emailAdapter = new SimulatedResendEmailAdapter();
    const smsAdapter = new SimulatedSparrowSmsAdapter();
    const adapters = { email: emailAdapter, sms: smsAdapter };

    // Run 2 concurrent competing workers (batchSize=25, concurrency=5 each) to exercise SKIP LOCKED contention.
    const drainStart = performance.now();
    let totalFencedOut = 0;
    let interruptionRecovered = 0;
    const workerA = buildNotificationWorkerConfig(simEnv, { workerId: `bench-${runTag}-w1`, batchSize: 25, concurrency: 5 });
    const workerB = buildNotificationWorkerConfig(simEnv, { workerId: `bench-${runTag}-w2`, batchSize: 25, concurrency: 5 });

    // Inject one expired pre-dispatch lease mid-benchmark on the smallest burst to verify recovery under load.
    if (targetJobs === scenarios[0]) {
      await admin.query(
        `UPDATE supplier_notification_job
            SET state = 'CLAIMED', fencing_token = fencing_token + 1, claim_token = gen_random_uuid(),
                claimed_by = 'bench-interrupted', claimed_at = clock_timestamp() - interval '2 minutes',
                lease_expires_at = clock_timestamp() - interval '1 minute'
          WHERE id = (SELECT id FROM supplier_notification_job WHERE opportunity_id = $1 AND state = 'PENDING' LIMIT 1)`,
        [oppIds[0]],
      );
      const rec = await recoverExpiredNotificationLeases(`bench-${runTag}-recovery`);
      interruptionRecovered = rec.reclaimedPreDispatch;
    }

    while (true) {
      const [p1, p2] = await Promise.all([
        runNotificationWorkerPass({ config: workerA, adapters, skipReconcile: true, skipIngest: true }),
        runNotificationWorkerPass({ config: workerB, adapters, skipReconcile: true, skipIngest: true }),
      ]);
      totalFencedOut += p1.fencedOut + p2.fencedOut;
      if (p1.claimed === 0 && p2.claimed === 0) break;
    }
    const drainMs = performance.now() - drainStart;

    const { rows: [stats] } = await admin.query(
      `SELECT count(*)::int AS total,
              count(*) FILTER (WHERE state = 'PROVIDER_ACCEPTED')::int AS accepted,
              count(*) FILTER (WHERE state IN ('PENDING','CLAIMED','DISPATCHING','RETRY_SCHEDULED'))::int AS backlog,
              count(DISTINCT (opportunity_id, recipient_id, channel))::int AS distinct_logical
         FROM supplier_notification_job
        WHERE opportunity_id = ANY($1::uuid[])`,
      [oppIds],
    );

    const row = {
      scenarioJobs: targetJobs,
      actualLogicalJobs: stats.total,
      duplicateLogicalJobs: stats.total - stats.distinct_logical,
      duplicateDispatches:
        emailAdapter.totalCalls + smsAdapter.totalCalls - stats.accepted,
      ingestMs: Math.round(ingestMs),
      ingestJobsPerSec: Math.round((totalIngestedJobs / Math.max(ingestMs, 1)) * 1000),
      drainMs: Math.round(drainMs),
      processJobsPerSec: Math.round((stats.accepted / Math.max(drainMs, 1)) * 1000),
      accepted: stats.accepted,
      backlog: stats.backlog,
      fencedOut: totalFencedOut,
      interruptionRecovered,
      idempotencySampleKey: buildNotificationIdempotencyKey({
        opportunityId: oppIds[0],
        recipientId: suppliers[0].userId,
        channel: "email",
      }).slice(0, 24),
    };
    results.push(row);
    console.log(JSON.stringify(row));
  }

  console.log("\nSummary table:");
  console.table(results);
} finally {
  if (createdOrgIds.length > 0) {
    await admin.query(
      `UPDATE supplier_operating_location SET revoked_at = coalesce(revoked_at, clock_timestamp()) WHERE organization_id = ANY($1::uuid[])`,
      [createdOrgIds],
    );
  }
  if (createdPokharaRev !== null) {
    await admin.query(
      `UPDATE geographic_place SET retired_at = GREATEST(clock_timestamp(), coalesce(verified_at, clock_timestamp()))
        WHERE place_key = 'pokhara' AND revision = $1 AND retired_at IS NULL`,
      [createdPokharaRev],
    );
  }
  for (const prev of temporarilyRetiredPlaces) {
    await admin.query(
      `UPDATE geographic_place SET retired_at = NULL WHERE place_key = $1 AND revision = $2`,
      [prev.key, prev.revision],
    );
  }
  await admin.query(`DELETE FROM supplier_notification_rate_window`);
  await admin.end();
  await database().end().catch(() => {});
}
