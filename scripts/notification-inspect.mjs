import {
  inspectNotificationJobs,
  readNotificationDiagnostics,
} from "@/server/notifications/diagnostics";
import { database } from "@/server/database/connection";

const args = process.argv.slice(2);
let jobId;
let opportunityId;
let asJson = false;

for (const arg of args) {
  if (arg === "--json") asJson = true;
  else if (arg.startsWith("--job=")) jobId = arg.slice("--job=".length);
  else if (arg.startsWith("--opportunity=")) opportunityId = arg.slice("--opportunity=".length);
}

try {
  if (jobId || opportunityId) {
    const jobs = await inspectNotificationJobs({ jobId, opportunityId });
    if (asJson) {
      console.log(JSON.stringify(jobs, null, 2));
    } else if (jobs.length === 0) {
      console.log("No matching supplier notification jobs found.");
    } else {
      for (const job of jobs) {
        console.log(`\nJob ${job.id} (${job.channel.toUpperCase()})`);
        console.log(`  Opportunity:    ${job.opportunityId} (${job.matchPolicy})`);
        console.log(`  Organization:   ${job.organizationId}`);
        console.log(`  Purpose:        ${job.purpose} / ${job.templateKey}`);
        console.log(`  State:          ${job.state} | Processed: ${job.processed} | WillRetry: ${job.willRetry}`);
        console.log(`  Uncertain:      ${job.uncertainOutcome} | ManualReviewRequired: ${job.manualReviewRequired}`);
        console.log(`  Attempts:       ${job.attemptCount}/${job.maxAttempts} (fencingToken=${job.fencingToken})`);
        console.log(`  Suppression:    ${job.suppressionReason ?? "-"}`);
        console.log(`  FailureCode:    ${job.lastFailureCode ?? "-"}`);
        console.log(`  ProviderRef:    ${job.providerRef ?? "-"}`);
        console.log(`  CorrelationId:  ${job.correlationId}`);
        console.log(`  IdempotencyKey: ${job.idempotencyKey}`);
        console.log(`  Attempt history (${job.attempts.length}):`);
        for (const attempt of job.attempts) {
          console.log(
            `    - #${attempt.attemptNumber} [fence=${attempt.fencingToken}] ${attempt.outcome} via ${attempt.providerName} (simulated=${attempt.simulated})${attempt.failureCode ? ` code=${attempt.failureCode}` : ""}${attempt.providerRef ? ` ref=${attempt.providerRef}` : ""}`,
          );
        }
      }
    }
  } else {
    const snapshot = await readNotificationDiagnostics();
    if (asJson) {
      console.log(JSON.stringify(snapshot, null, 2));
    } else {
      console.log("=== Ghumioo Stage 1 Notification Diagnostics (Privacy-Safe / Simulated Only) ===");
      console.log(`Checked at:             ${snapshot.checkedAt.toISOString()}`);
      console.log(`Eligible from:          ${snapshot.eligibleFrom ? snapshot.eligibleFrom.toISOString() : "unset"}`);
      console.log(`Pending intents:        ${snapshot.pendingIntents}`);
      console.log(`Due retry jobs:         ${snapshot.dueRetryJobs}`);
      console.log(`Expired CLAIMED leases: ${snapshot.expiredClaimedLeases}`);
      console.log(`Expired DISPATCH leases:${snapshot.expiredDispatchingLeases}`);
      console.log(
        `Oldest pending age:     ${snapshot.oldestPendingAgeSeconds !== null ? `${snapshot.oldestPendingAgeSeconds}s` : "none"}`,
      );
      console.log("\nCounts by state:");
      console.table(snapshot.countsByState);
      console.log("Channel summary:");
      console.table(snapshot.channelSummary);
      if (Object.keys(snapshot.suppressionByReason).length > 0) {
        console.log("Suppression by reason:");
        console.table(snapshot.suppressionByReason);
      }
      if (Object.keys(snapshot.terminalFailureByCode).length > 0) {
        console.log("Terminal failures by code:");
        console.table(snapshot.terminalFailureByCode);
      }
      if (snapshot.recentAmbiguousJobs.length > 0) {
        console.log("Quarantined AMBIGUOUS jobs requiring reconciliation or authorized resolution:");
        console.table(snapshot.recentAmbiguousJobs);
      }
      if (snapshot.workers.length > 0) {
        console.log("Worker heartbeats:");
        console.table(snapshot.workers);
      }
    }
  }
} finally {
  await database().end().catch(() => {});
}
