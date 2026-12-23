import { registerHooks } from "node:module";
import { isolatedTestDatabase } from "./test-database";

const url = isolatedTestDatabase(process.env.DATABASE_URL);
if (!process.send || process.env.VERCEL || process.env.AUTH_LOCAL_TEST_MODE !== "true" ||
    process.env.GHUMIOO_NOTIFICATION_PROVIDER !== "simulated") {
  throw new Error("Expected an isolated notification rehearsal runtime.");
}

// Use the existing TypeScript loader and the same synthetic catalogue media
// handling as the cutover harness for node-only service execution.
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
const { processClaimedNotificationJob } = await import("@/server/notifications/worker");
const { createStage1SimulatedAdapters } = await import("@/server/notifications/adapters");
const { rows: [identity] } = await database().query("SELECT current_database() AS name, host(inet_server_addr()) AS host");
if (identity.name !== url.pathname.slice(1) || !["127.0.0.1", "::1"].includes(identity.host)) throw new Error("Unexpected notification database.");

process.once("message", async ({ job, config, stage }) => {
  const adapters = createStage1SimulatedAdapters();
  const pause = () => new Promise(() => process.send({ stage, calls: adapters.email.totalCalls + adapters.sms.totalCalls }));
  try {
    const outcome = await processClaimedNotificationJob(job, config, adapters, {
      beforeProtectedInvocation: stage === "before-invocation" ? pause : undefined,
      beforePersistOutcome: stage === "after-provider" ? pause : undefined,
    });
    process.send({ outcome: outcome.outcome });
  } catch (error) {
    process.send({ code: error.code ?? "unexpected" });
  }
});
