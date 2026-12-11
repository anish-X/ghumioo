import { randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { realWorldServiceMatchingPolicy } from "@/features/geographic-matching/policy";
import { serviceOpportunityPolicy } from "@/features/opportunities/contract";
import { database } from "@/server/database/connection";
import { runGeographicMatch } from "@/server/geographic-matching/matcher";
import {
  SimulatedResendEmailAdapter,
  SimulatedWorkerCrashError,
} from "@/server/notifications/adapters/simulated-resend";
import { SimulatedSparrowSmsAdapter } from "@/server/notifications/adapters/simulated-sparrow-sms";
import { inspectNotificationJobs, readNotificationDiagnostics } from "@/server/notifications/diagnostics";
import {
  ingestPendingNotificationIntents,
  replayOpportunityIngestion,
} from "@/server/notifications/ingestion";
import {
  claimDueNotificationJobs,
  processClaimedNotificationJob,
  reconcileAmbiguousNotification,
  recoverExpiredNotificationLeases,
  runNotificationWorkerPass,
} from "@/server/notifications/worker";
import { buildNotificationWorkerConfig } from "@/features/notifications/policy";

/**
 * Reproducible 15-step Stage 1 Local Owner Walkthrough (Phase 6.3B.3A).
 * Runs strictly against the isolated loopback `TEST_DATABASE_URL` (`*_test`)
 * without touching `.local-demo` or `ghumioo_dev`. Zero live delivery occurs.
 */
const runtimeUrl = process.env.TEST_DATABASE_URL;
const adminUrl = process.env.TEST_MIGRATION_DATABASE_URL;
if (!runtimeUrl || !adminUrl) {
  throw new Error("Set TEST_DATABASE_URL and TEST_MIGRATION_DATABASE_URL (e.g. via .env.database.local).");
}
const parsedRuntime = new URL(runtimeUrl);
if (!["127.0.0.1", "localhost", "[::1]"].includes(parsedRuntime.hostname) || !/^\/[a-z0-9_]+_test$/i.test(parsedRuntime.pathname)) {
  throw new Error("Walkthrough requires a dedicated loopback *_test database.");
}

const simEnv = {
  ...process.env,
  DATABASE_URL: runtimeUrl,
  BETTER_AUTH_URL: "http://127.0.0.1:3000",
  BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
  SMTP_URL: "smtp://127.0.0.1:1025",
  AUTH_FROM_EMAIL: "notifications@example.test",
  AUTH_LOCAL_TEST_MODE: "true",
  OPPORTUNITY_ISOLATED_TEST_ENABLED: "true",
  TRAVEL_REQUEST_SUBMISSION_ENABLED: "true",
  GHUMIOO_LOCAL_DEMO: "false",
  GHUMIOO_REAL_WORLD_MATCHING_TEST: "automatic",
  GHUMIOO_NOTIFICATION_WORKER_LOCAL_SIMULATION: "true",
  GHUMIOO_NOTIFICATION_PROVIDER: "simulated",
  GHUMIOO_NOTIFICATION_QUIET_HOURS_ENABLED: "false",
};
Object.assign(process.env, simEnv);

const admin = new Pool({ connectionString: adminUrl, max: 4 });
const runTag = randomUUID().slice(0, 8);
const createdOrgIds = [];
const temporarilyRetiredPlaces = [];
let createdPokharaRev = null;

async function seedSyntheticUser(label, smsPhone) {
  const id = `walkthrough-${runTag}-${label}`;
  const email = `wt-${runTag}-${label}@supplier.test`;
  await admin.query(
    `INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt", status)
     VALUES ($1, $2, $3, true, now(), now(), 'active')`,
    [id, `Synthetic ${label}`, email],
  );
  if (smsPhone) {
    await admin.query(
      `INSERT INTO user_contact (user_id, phone_e164, phone_country, phone_verified_at, phone_verification_generation, phone_provenance)
       VALUES ($1, $2, 'NP', clock_timestamp(), 1, 'fixture')`,
      [id, smsPhone],
    );
    await admin.query(
      `INSERT INTO supplier_notification_contact (
         user_id, sms_phone_e164, sms_verified_at, sms_verification_generation,
         personal_contact_source, personal_phone_verification_generation
       )
       SELECT id, $2, clock_timestamp(), decision_auth_generation, 'personal_account', 1 FROM "user" WHERE id = $1`,
      [id, smsPhone],
    );
  }
  return { id, email };
}

async function seedRealWorldSupplier(label, smsPhone, placeKey, placeRev) {
  const user = await seedSyntheticUser(label, smsPhone);
  const orgId = randomUUID();
  const appId = randomUUID();
  const displayName = `Walkthrough ${label} ${runTag}`;
  const client = await admin.connect();
  let branchId;
  try {
    await client.query("BEGIN");
    await client.query(`INSERT INTO organization (id, type, display_name, status) VALUES ($1, 'supplier', $2, 'active')`, [orgId, displayName]);
    createdOrgIds.push(orgId);
    await client.query(
      `INSERT INTO supplier_profile (organization_id, business_name, verification_status, eligibility_status, updated_at)
       VALUES ($1, $2, 'verified', 'eligible', clock_timestamp() - interval '2 minutes')`,
      [orgId, displayName],
    );
    await client.query(
      `INSERT INTO organization_membership (organization_id, user_id, role, status) VALUES ($1, $2, 'owner', 'active')`,
      [orgId, user.id],
    );
    if (smsPhone) {
      await client.query(
        `INSERT INTO supplier_sms_recipient_consent (
           organization_id, user_id, status, authorized_at, phone_verification_generation,
           auth_generation, membership_generation, consent_generation
         )
         VALUES ($1, $2, 'authorized', clock_timestamp(), 1, 0, 0, 1)`,
        [orgId, user.id],
      );
      await client.query(
        `INSERT INTO supplier_notification_org_settings (
           organization_id, sms_enabled, primary_sms_recipient_id, designation_generation,
           designated_at, designated_by, updated_by
         )
         VALUES ($1, true, $2, 1, clock_timestamp(), $2, $2)`,
        [orgId, user.id],
      );
    }
    await client.query(
      `INSERT INTO supplier_application (id, applicant_id, organization_id, status, revision, version)
       VALUES ($1, $2, $3, 'approved', 1, 4)`,
      [appId, user.id, orgId],
    );
    await client.query(
      `INSERT INTO supplier_application_revision (application_id, revision, business_name, content)
       VALUES ($1, 1, $2, $3::jsonb)`,
      [
        appId,
        displayName,
        JSON.stringify({
          profiles: [
            { category: "hotels-stays", destinations: ["pokhara", "kathmandu"], coverage: "", attributes: {} },
          ],
        }),
      ],
    );
    await client.query(
      `INSERT INTO supplier_application_scope (application_id, revision, kind, value)
       VALUES ($1, 1, 'category', 'hotels-stays')`,
      [appId],
    );
    await client.query(
      `INSERT INTO supplier_application_event (application_id, version, revision, actor_id, action, from_status, to_status, feedback)
       VALUES ($1, 4, 1, $2, 'approve', 'under_review', 'approved', 'Synthetic walkthrough supplier')`,
      [appId, user.id],
    );
    const { rows: [branch] } = await client.query(
      `INSERT INTO supplier_operating_location (
         revision, organization_id, place_key, place_revision, branch_name, business_address,
         latitude, longitude, coordinate_precision_metres, coordinate_source,
         location_provenance, status, submitted_by, submitted_at, created_by
       )
       VALUES (1, $1, $2, $3, $4, 'Walkthrough Pokhara Office', 28.26689, 83.96851, 50, 'map_selection', 'supplier-submitted-reviewed', 'submitted', $5, clock_timestamp() - interval '2 minutes', $5)
       RETURNING id`,
      [orgId, placeKey, placeRev, `Pokhara Branch ${label}`, user.id],
    );
    branchId = branch.id;
    await client.query(
      `INSERT INTO supplier_operating_scope (location_id, category_id, locality_keys, unit_capacity, party_capacity, capabilities, approved_at)
       VALUES ($1, 'hotels-stays', ARRAY['pokhara'], 10, 40, ARRAY['subtype:Hotel'], clock_timestamp() - interval '1 minute')`,
      [branchId],
    );
    await client.query(
      `UPDATE supplier_operating_location
          SET status = 'approved', approved_at = clock_timestamp() - interval '1 minute', reviewed_at = clock_timestamp() - interval '1 minute'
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
  return { user, orgId, branchId };
}

async function seedSubmittedHotelRequest(customerId, placeKey, placeRev) {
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
               'exact', current_date + 20, current_date + 23, NULL, 2, 0, 'flexible', '{"additionalDestinations":[]}'::jsonb, 4)`,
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
    const { rows: [job] } = await client.query(
      `INSERT INTO geographic_match_job (
         request_id, request_revision, service_line_id, category_id, consent_policy,
         owner_generation, mode, deadline, policy, anchor_key, anchor_revision
       )
       SELECT $1, 1, $2, 'hotels-stays', $3, u.decision_auth_generation, 'automatic',
              clock_timestamp() + interval '5 days', $4, $5, $6
         FROM "user" u WHERE u.id = $7
       RETURNING id`,
      [req.id, svc.line_id, serviceOpportunityPolicy, realWorldServiceMatchingPolicy, placeKey, placeRev, customerId],
    );
    await client.query("COMMIT");
    return { requestId: req.id, matchJobId: job.id };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

try {
  console.log("=== Phase 6.3B.3A Local Owner Walkthrough (Stage 1 — Simulated Only) ===");

  // Ensure verified real-world Pokhara place revision exists.
  const placeKey = "pokhara";
  const { rows: [existingPlace] } = await admin.query(
    `SELECT revision FROM geographic_place
      WHERE place_key = $1 AND verification_status = 'verified' AND retired_at IS NULL AND provenance <> 'reviewed-synthetic-fixture'
      ORDER BY revision DESC LIMIT 1`,
    [placeKey],
  );
  let placeRev = existingPlace?.revision;
  if (!placeRev) {
    const { rows: [maxRev] } = await admin.query(
      `SELECT coalesce(max(revision), 0)::int AS max_rev FROM geographic_place WHERE place_key = $1`,
      [placeKey],
    );
    const { rows: prevActive } = await admin.query(
      `UPDATE geographic_place
          SET retired_at = GREATEST(clock_timestamp(), coalesce(verified_at, clock_timestamp()))
        WHERE place_key = $1 AND verified_at IS NOT NULL AND retired_at IS NULL
        RETURNING place_key, revision`,
      [placeKey],
    );
    for (const row of prevActive) {
      temporarilyRetiredPlaces.push({ key: row.place_key, revision: row.revision });
    }
    placeRev = Math.max((maxRev?.max_rev ?? 0) + 1, 2);
    createdPokharaRev = placeRev;
    await admin.query(
      `INSERT INTO geographic_place (
         place_key, revision, locality, province, district, latitude, longitude,
         precision_metres, provenance, verification_status, accuracy_basis, is_broad_centroid, verified_at
       )
       VALUES ($1, $2, 'Pokhara', 'Gandaki', 'Kaski', 28.26689, 83.96851,
               100, 'geonames-cc-by-4', 'verified', 'operator_field_verification', false, clock_timestamp() - interval '2 minutes')`,
      [placeKey, placeRev],
    );
  }

  // Step 1: Create eligible synthetic travel request + suppliers.
  const customer = await seedSyntheticUser("customer", null);
  const supplierA = await seedRealWorldSupplier("hotel-a", "+9779800001001", placeKey, placeRev);
  const supplierB = await seedRealWorldSupplier("hotel-b", "+9779800001002", placeKey, placeRev);
  const req1 = await seedSubmittedHotelRequest(customer.id, placeKey, placeRev);
  console.log(`1. Created eligible synthetic travel request ${req1.requestId} (matchJob=${req1.matchJobId}).`);

  // Step 2: Run existing real-world geographic matching worker.
  while (await runGeographicMatch()) {
    // Drain match queue.
  }
  console.log("2. Executed real-world geographic matching worker.");

  // Step 3: Confirm authorized opportunities and durable notification intents exist.
  const { rows: opps1 } = await admin.query(
    `SELECT g.id, g.organization_id, i.correlation_id
       FROM supplier_opportunity g
       JOIN supplier_notification_intent i ON i.opportunity_id = g.id
      WHERE g.request_id = $1
      ORDER BY g.created_at, g.id`,
    [req1.requestId],
  );
  console.log(`3. Confirmed ${opps1.length} authorized opportunities issued with transactional notification intents.`);

  // Step 4: Ingest intents and inspect durable notification jobs.
  const ingest1 = await ingestPendingNotificationIntents();
  console.log(`4. Ingested ${ingest1.intentsProcessed} intents -> created ${ingest1.jobsCreated} logical jobs (email + sms) & ${ingest1.inAppNoticesCreated} in-app notices.`);

  // Step 5–7: Run local notification worker with simulated email and SMS adapters and confirm outcomes.
  const emailAdapter = new SimulatedResendEmailAdapter();
  const smsAdapter = new SimulatedSparrowSmsAdapter();
  const pass1 = await runNotificationWorkerPass({ adapters: { email: emailAdapter, sms: smsAdapter } });
  console.log(`5-7. Worker processed claimed=${pass1.claimed} -> accepted=${pass1.accepted} (simulated email=${emailAdapter.acceptedRecords.length}, simulated sms=${smsAdapter.acceptedRecords.length}).`);
  const inspected1 = await inspectNotificationJobs({ opportunityId: opps1[0].id });
  console.log(
    `     Channel states for opp ${opps1[0].id}: ` +
      inspected1.map((j) => `${j.channel}=${j.state} (${j.providerRef})`).join(", "),
  );
  console.log(`     Authenticated portal route (requires sign-in): http://127.0.0.1:3000/supplier/${opps1[0].organization_id}/requests/customer/${opps1[0].id}`);

  // Step 8: Replay ingestion and demonstrate database-enforced deduplication.
  const replay = await replayOpportunityIngestion(opps1[0].id);
  console.log(`8. Replayed ingestion -> jobsCreated=${replay.jobsCreated}, duplicatesAvoided=${replay.duplicatesAvoided}.`);

  // Step 9–10: Simulate temporary provider failure, demonstrate retry and backoff, then accept on retry.
  const req2 = await seedSubmittedHotelRequest(customer.id, placeKey, placeRev);
  while (await runGeographicMatch()) {}
  const { rows: opps2 } = await admin.query(
    `SELECT id FROM supplier_opportunity WHERE request_id = $1 AND organization_id = $2`,
    [req2.requestId, supplierA.orgId],
  );
  await ingestPendingNotificationIntents();
  const opp2Jobs = await inspectNotificationJobs({ opportunityId: opps2[0].id });
  const retryEmail = new SimulatedResendEmailAdapter();
  retryEmail.enqueueFault({ mode: "retryable_rejection" }, opp2Jobs.find((j) => j.channel === "email").idempotencyKey);
  retryEmail.enqueueFault({ mode: "accept" }, opp2Jobs.find((j) => j.channel === "email").idempotencyKey);
  const retrySms = new SimulatedSparrowSmsAdapter();
  retrySms.enqueueFault({ mode: "throttled", retryAfterSeconds: 45 }, opp2Jobs.find((j) => j.channel === "sms").idempotencyKey);
  retrySms.enqueueFault({ mode: "accept" }, opp2Jobs.find((j) => j.channel === "sms").idempotencyKey);
  await runNotificationWorkerPass({
    adapters: { email: retryEmail, sms: retrySms },
    config: { initialRetryDelaySeconds: 10 },
    random: () => 0.5,
  });
  const afterFail = await inspectNotificationJobs({ opportunityId: opps2[0].id });
  console.log(
    `9-10. Temporary failure scheduled retry: ` +
      afterFail.map((j) => `${j.channel}=${j.state} (code=${j.lastFailureCode}, attempts=${j.attemptCount})`).join(", "),
  );
  await admin.query(
    `UPDATE supplier_notification_job SET next_attempt_at = clock_timestamp() - interval '1 second' WHERE opportunity_id = $1 AND state = 'RETRY_SCHEDULED'`,
    [opps2[0].id],
  );
  await runNotificationWorkerPass({ adapters: { email: retryEmail, sms: retrySms } });
  const afterRetry = await inspectNotificationJobs({ opportunityId: opps2[0].id });
  console.log(
    `      After due retry pass: ` +
      afterRetry.map((j) => `${j.channel}=${j.state} (attempts=${j.attemptCount})`).join(", "),
  );

  // Step 11–12: Simulate ambiguous delivery outcome and confirm quarantine (no blind resend).
  const req3 = await seedSubmittedHotelRequest(customer.id, placeKey, placeRev);
  while (await runGeographicMatch()) {}
  const { rows: opps3 } = await admin.query(
    `SELECT id FROM supplier_opportunity WHERE request_id = $1 AND organization_id = $2`,
    [req3.requestId, supplierA.orgId],
  );
  await ingestPendingNotificationIntents();
  const ambigEmail = new SimulatedResendEmailAdapter({
    defaultFault: { mode: "timeout_after_possible_acceptance", recordAccepted: true },
  });
  const ambigSms = new SimulatedSparrowSmsAdapter({
    defaultFault: { mode: "timeout_after_possible_acceptance", recordAccepted: true },
  });
  await runNotificationWorkerPass({ adapters: { email: ambigEmail, sms: ambigSms } });
  // Second worker pass must NOT blindly resend quarantined AMBIGUOUS jobs.
  const smsCallsBefore = ambigSms.totalCalls;
  await runNotificationWorkerPass({ adapters: { email: ambigEmail, sms: ambigSms } });
  const afterAmbig = await inspectNotificationJobs({ opportunityId: opps3[0].id });
  console.log(
    `11-12. Ambiguous outcomes quarantined (smsCalls unchanged ${smsCallsBefore}->${ambigSms.totalCalls}): ` +
      afterAmbig.map((j) => `${j.channel}=${j.state} (manualReview=${j.manualReviewRequired})`).join(", "),
  );
  const emailAmbigJob = afterAmbig.find((j) => j.channel === "email");
  const smsAmbigJob = afterAmbig.find((j) => j.channel === "sms");
  const recEmail = await reconcileAmbiguousNotification(emailAmbigJob.id, { email: ambigEmail, sms: ambigSms });
  const recSms = await reconcileAmbiguousNotification(smsAmbigJob.id, { email: ambigEmail, sms: ambigSms });
  console.log(`       Reconciliation check: email=${recEmail.outcome} (supports idempotency lookup), sms=${recSms.outcome} (stays quarantined).`);

  // Step 13–14: Revoke an opportunity and suspend supplier B -> confirm pending notification suppression.
  const req4 = await seedSubmittedHotelRequest(customer.id, placeKey, placeRev);
  while (await runGeographicMatch()) {}
  const { rows: opps4 } = await admin.query(
    `SELECT id, organization_id FROM supplier_opportunity WHERE request_id = $1`,
    [req4.requestId],
  );
  await ingestPendingNotificationIntents();
  const opp4A = opps4.find((o) => o.organization_id === supplierA.orgId);
  const opp4B = opps4.find((o) => o.organization_id === supplierB.orgId);
  await admin.query(
    `UPDATE supplier_opportunity SET revoked_at = clock_timestamp(), revoked_by = $2 WHERE id = $1`,
    [opp4A.id, customer.id],
  );
  await admin.query(`UPDATE organization SET status = 'suspended' WHERE id = $1`, [supplierB.orgId]);
  await runNotificationWorkerPass({ adapters: { email: new SimulatedResendEmailAdapter(), sms: new SimulatedSparrowSmsAdapter() } });
  const supA = await inspectNotificationJobs({ opportunityId: opp4A.id });
  const supB = await inspectNotificationJobs({ opportunityId: opp4B.id });
  console.log(
    `13-14. Suppression confirmed: revoked opp -> ${supA.map((j) => `${j.channel}:${j.state}(${j.suppressionReason})`).join(", ")}; suspended supplier -> ${supB.map((j) => `${j.channel}:${j.state}(${j.suppressionReason})`).join(", ")}.`,
  );

  // Step 15: Restart an interrupted worker (pre-dispatch crash vs post-dispatch crash) and demonstrate safe recovery.
  const req5 = await seedSubmittedHotelRequest(customer.id, placeKey, placeRev);
  while (await runGeographicMatch()) {}
  const { rows: opps5 } = await admin.query(
    `SELECT id FROM supplier_opportunity WHERE request_id = $1 AND organization_id = $2`,
    [req5.requestId, supplierA.orgId],
  );
  await ingestPendingNotificationIntents();
  const workerConfig = buildNotificationWorkerConfig(simEnv, { workerId: `wt-crash-${runTag}` });
  const claimed = await claimDueNotificationJobs(workerConfig);
  const emailClaim = claimed.find((c) => c.opportunityId === opps5[0].id && c.channel === "email");
  const smsClaim = claimed.find((c) => c.opportunityId === opps5[0].id && c.channel === "sms");

  // Email crashes during DISPATCHING after simulated acceptance; SMS crashes while still CLAIMED (pre-dispatch).
  const crashEmail = new SimulatedResendEmailAdapter({ defaultFault: { mode: "crash_after_acceptance" } });
  try {
    await processClaimedNotificationJob(emailClaim, workerConfig, {
      email: crashEmail,
      sms: new SimulatedSparrowSmsAdapter(),
    });
  } catch (err) {
    if (!(err instanceof SimulatedWorkerCrashError)) throw err;
  }
  // Expire both leases to simulate dead worker timeout.
  await admin.query(
    `UPDATE supplier_notification_job SET lease_expires_at = clock_timestamp() - interval '1 second' WHERE id = ANY($1::uuid[])`,
    [[emailClaim.id, smsClaim.id]],
  );
  const recovery = await recoverExpiredNotificationLeases(`wt-recovery-${runTag}`);
  await runNotificationWorkerPass({
    adapters: { email: crashEmail, sms: new SimulatedSparrowSmsAdapter() },
  });
  const recoveredStates = await inspectNotificationJobs({ opportunityId: opps5[0].id });
  console.log(
    `15. Crash recovery: reclaimedPreDispatch=${recovery.reclaimedPreDispatch}, quarantinedDispatching=${recovery.quarantinedDispatching} -> final states: ` +
      recoveredStates.map((j) => `${j.channel}=${j.state}`).join(", "),
  );

  const diag = await readNotificationDiagnostics();
  console.log("\nDiagnostics snapshot (counts by state):", JSON.stringify(diag.countsByState));
  console.log("=== Walkthrough completed cleanly (simulated only; zero live messages sent). ===");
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
