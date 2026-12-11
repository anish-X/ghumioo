import { createStage1SimulatedAdapters } from "@/server/notifications/adapters";
import {
  runNotificationWorkerPass,
  startLocalNotificationWorkerLoop,
} from "@/server/notifications/worker";
import { database } from "@/server/database/connection";

const args = new Set(process.argv.slice(2));
const once = args.has("--once");
const json = args.has("--json");

if (once) {
  try {
    const adapters = createStage1SimulatedAdapters();
    const summary = await runNotificationWorkerPass({ adapters });
    if (json) {
      console.log(JSON.stringify(summary, null, 2));
    } else {
      console.log(
        `[notification-worker] pass complete (${summary.durationMs} ms) | reconciled=${summary.reconciledIntents} ingested=${summary.intentsProcessed} jobsCreated=${summary.jobsCreated} claimed=${summary.claimed} accepted=${summary.accepted} suppressed=${summary.suppressed} deferred=${summary.deferred} retried=${summary.retried} failed=${summary.failedTerminal} ambiguous=${summary.ambiguous}`,
      );
    }
  } finally {
    await database().end().catch(() => {});
  }
  process.exit(0);
}

const adapters = createStage1SimulatedAdapters();
console.log("[notification-worker] Starting Stage 1 local simulated notification worker (live delivery DISABLED).");

const handle = startLocalNotificationWorkerLoop({
  adapters,
  onPass(summary) {
    if (
      summary.claimed > 0 ||
      summary.intentsProcessed > 0 ||
      summary.reconciledIntents > 0 ||
      summary.reclaimedPreDispatch > 0 ||
      summary.quarantinedDispatching > 0
    ) {
      console.log(
        `[notification-worker] pass (${summary.durationMs} ms) | claimed=${summary.claimed} accepted=${summary.accepted} suppressed=${summary.suppressed} retried=${summary.retried} failed=${summary.failedTerminal} ambiguous=${summary.ambiguous} reclaimed=${summary.reclaimedPreDispatch} quarantined=${summary.quarantinedDispatching}`,
      );
    }
  },
  onError(error) {
    console.error("[notification-worker] pass error:", error instanceof Error ? error.message : String(error));
  },
});

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[notification-worker] Received ${signal}, draining in-flight notifications...`);
  await handle.stop();
  await database().end().catch(() => {});
  console.log("[notification-worker] Shutdown complete.");
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
