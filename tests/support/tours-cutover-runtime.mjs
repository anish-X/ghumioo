import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { isolatedTestDatabase } from "./test-database";

const local = { ...process.env };
const url = isolatedTestDatabase(local.DATABASE_URL);
if (!process.send || url.host !== "127.0.0.1:55432" ||
    !/^\/ghumioo_l55_(cutover|worker)_test$/.test(url.pathname) ||
    url.username !== "ghumioo_test_app" || local.VERCEL ||
    !/^ghumioo-l55-[a-z0-9-]+$/.test(local.PGAPPNAME ?? "")) {
  throw new Error("Expected the isolated L5.5 runtime.");
}

// Node service execution uses the existing TypeScript loader and synthetic catalogue media URLs.
const fixtures = new URL("../../src/data/fixtures/", import.meta.url).href;
registerHooks({
  load(url, context, nextLoad) {
    if (url.startsWith(fixtures) && /\.(webp|png|jpe?g)$/.test(url)) {
      return { format: "module", source: `export default ${JSON.stringify(url)};`, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

const { database } = await import("@/server/database/connection");
const { authentication } = await import("@/server/auth/provider");
const requests = await import("@/server/travel-requests/requests");
const { changeOpportunityConsent, readOpportunityConsent } = await import("@/server/opportunities/consent");
const { activeMatchingRuntime, geographicVerificationEnabled } = await import("@/server/geographic-matching/policy");
const { runGeographicMatch } = await import("@/server/geographic-matching/matcher");
const { leaseMarketplaceDelivery } = await import("@/server/geographic-matching/notices");
const { testOpportunityAccessEnabled, anonymousOfferPilotEnabled } = await import("@/server/opportunities/policy");
const { packageQuotationEnabled, automaticQuotationPublicationEnabled } = await import("@/server/quotations/publication-policy");
const { readPackageOpportunity } = await import("@/server/opportunities/packages");
const { readPackageComparison, readPackageQuotation, writePackageQuotation } = await import("@/server/quotations/package-quotations");
const { writeCustomerPackageDecision } = await import("@/server/quotations/package-acceptance");
const { buildNotificationWorkerConfig, evaluateNotificationWorkerGate } = await import("@/features/notifications/policy");
const { foundationConfig } = await import("@/server/database/environment");
const { ingestPendingNotificationIntents } = await import("@/server/notifications/ingestion");
const worker = await import("@/server/notifications/worker");
const { createStage1SimulatedAdapters } = await import("@/server/notifications/adapters");

const pool = database();
const { rows: [identity] } = await pool.query("SELECT current_database() AS name, host(inet_server_addr()) AS host");
if (identity.name !== url.pathname.slice(1) || identity.host !== "127.0.0.1") throw new Error("Unexpected database.");
authentication();

function inspect() {
  return {
    pid: process.pid, name: local.PGAPPNAME,
    geography: geographicVerificationEnabled(), matching: Boolean(activeMatchingRuntime()),
    opportunities: testOpportunityAccessEnabled(), anonymousOffers: anonymousOfferPilotEnabled(),
    publication: packageQuotationEnabled() || automaticQuotationPublicationEnabled(),
    notifications: evaluateNotificationWorkerGate(process.env, foundationConfig()).allowed,
  };
}

let resume;
async function pause(ticket, stage) {
  if (resume) throw new Error("Only one active test barrier per worker.");
  await new Promise(resolve => {
    resume = resolve;
    process.send({ ticket, stage });
  });
}

async function processNotification(ticket, command) {
  const adapters = createStage1SimulatedAdapters(command.unknown ? {
    sms: { defaultFault: { mode: "timeout_after_possible_acceptance", recordAccepted: false } },
  } : undefined);
  const config = buildNotificationWorkerConfig(process.env, { workerId: local.PGAPPNAME });
  const original = pool.query;
  if (command.pause === "after-fence") {
    // Delay the already executed query's result. No state or decision is substituted.
    pool.query = async function (sql, ...args) {
      const result = await original.call(this, sql, ...args);
      if (typeof sql === "string" && sql.includes("WITH owned AS (") && result.rows[0]?.remaining_ms > 0) {
        await pause(ticket, "after-fence");
      }
      return result;
    };
  }
  try {
    const outcome = await worker.processClaimedNotificationJob(command.job, config, adapters, {
      beforeInvokeAdapter: command.pause === "before-fence" ? () => pause(ticket, "before-fence") : undefined,
      beforePersistOutcome: command.pause === "after-provider" ? () => pause(ticket, "after-provider") : undefined,
    });
    return { outcome: outcome.outcome, reason: outcome.reason, calls: adapters.email.totalCalls + adapters.sms.totalCalls };
  } finally {
    pool.query = original;
  }
}

async function handle(ticket, command) {
  if (command.operation === "profile") {
    const { syntheticHostedToursEnv } = await import("./hosted-tours-pilot");
    const { hostedToursPilotFor } = await import("@/server/travel-requests/hosted-tours-pilot");
    process.env = {
      ...syntheticHostedToursEnv, PGAPPNAME: local.PGAPPNAME,
      GHUMIOO_HOSTED_TOURS_PILOT_ENABLED: "true",
      GHUMIOO_HOSTED_TOURS_PILOT_PROFILE: JSON.stringify(command.profile),
    };
    if (database() !== pool) throw new Error("Expected the already pinned loopback pool.");
    const pilot = hostedToursPilotFor(command.travellerId);
    return { ...inspect(), fingerprint: pilot?.fingerprint, pilot: pilot?.id };
  }
  if (command.operation === "inspect") return inspect();
  if (command.operation === "match") return runGeographicMatch();
  if (command.operation === "legacy-claim") return Boolean(await leaseMarketplaceDelivery());
  if (command.operation === "ingest") return ingestPendingNotificationIntents();
  if (command.operation === "claim") {
    return worker.claimDueNotificationJobs(buildNotificationWorkerConfig(process.env, { workerId: local.PGAPPNAME }));
  }
  if (command.operation === "process") return processNotification(ticket, command);
  if (command.operation === "recover") return worker.recoverExpiredNotificationLeases(local.PGAPPNAME);
  const origin = foundationConfig().origin.origin;
  const headers = new Headers({ cookie: command.cookie, origin, host: new URL(origin).host });
  if (command.operation === "draft") {
    const id = await requests.createTravelRequest(headers, randomUUID(), {});
    const { revision } = await requests.saveTravelRequest(headers, id, command.draft, 1);
    return { id, revision };
  }
  if (command.operation === "submit") return requests.transitionTravelRequest(headers, command.id, "submit", command.revision, command.consent);
  if (command.operation === "replace") {
    await requests.changeReplacementDraft(headers, command.id, command.change, command.consent, command.reconfirmation);
    return null;
  }
  if (command.operation === "replacement") {
    const row = await requests.readReplacementDraft(headers, command.id);
    return { revision: row.revision, baseRevision: row.baseRevision, baseSharingWithdrawn: row.baseSharingWithdrawn };
  }
  if (command.operation === "read") {
    const row = await requests.readTravelRequest(headers, command.id);
    return { status: row.status, revision: row.revision, replacementRevision: row.replacementRevision };
  }
  if (command.operation === "withdraw") {
    await changeOpportunityConsent(headers, command.input);
    return null;
  }
  if (command.operation === "consent") return readOpportunityConsent(headers, command.id);
  if (command.operation === "opportunity") return Boolean(await readPackageOpportunity(headers, command.organizationId, command.opportunityId));
  if (command.operation === "comparison") {
    const comparison = await readPackageComparison(headers, command.id);
    return { current: comparison.current, history: comparison.history };
  }
  if (command.operation === "read-quote") return Boolean(await readPackageQuotation(headers, command.organizationId, command.opportunityId));
  if (command.operation === "quote") return writePackageQuotation(headers, command.input);
  if (command.operation === "select") return writeCustomerPackageDecision(headers, command.input);
  throw new Error("Unknown rehearsal operation.");
}

process.on("message", async ({ ticket, command }) => {
  if (command.operation === "resume") {
    const release = resume;
    resume = undefined;
    release?.();
    return;
  }
  try {
    process.send({ ticket, value: await handle(ticket, command) });
  } catch (error) {
    process.send({ ticket, code: error.code ?? (error.message?.includes("disabled") ? "disabled" : "unexpected") });
  }
});
process.on("disconnect", async () => { await pool.end(); });
