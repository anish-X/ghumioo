import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { syntheticHostedToursEnv } from "./hosted-tours-pilot";
import { isolatedTestDatabase } from "./test-database";

const target = isolatedTestDatabase(process.env.DATABASE_URL);
const runtimeName = process.env.PGAPPNAME;
const phase = /^ghumioo-(l52|l53)-[ab]$/.exec(runtimeName ?? "")?.[1];
const databaseName = `ghumioo_${phase}_test`;
if (!process.send || !phase || target.host !== "127.0.0.1:55432" || target.pathname !== `/${databaseName}` ||
    process.env.VERCEL || process.env.AUTH_LOCAL_TEST_MODE !== "true") {
  throw new Error("Use a dedicated loopback rehearsal child.");
}

// The existing Node runner loads TypeScript. Give local catalogue fixture media the URL-import
// representation that the integration runner provides, without replacing any application module.
const fixtures = new URL("../../src/data/fixtures/", import.meta.url).href;
registerHooks({
  load(url, context, nextLoad) {
    if (url.startsWith(fixtures) && /\.(webp|png|jpe?g)$/.test(url)) {
      return { format: "module", source: `export default ${JSON.stringify(url)};`, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});
const [
  { authentication },
  { database },
  { activeMatchingRuntime, geographicVerificationEnabled },
  { anonymousOfferPilotEnabled, testOpportunityAccessEnabled },
  { automaticQuotationPublicationEnabled, packageQuotationEnabled },
  { changeReplacementDraft, createTravelRequest, readTravelRequest, saveTravelRequest, transitionTravelRequest },
  { hostedToursPilotFor },
  { hostedToursSharingConsent },
] = await Promise.all([
  import("@/server/auth/provider"),
  import("@/server/database/connection"),
  import("@/server/geographic-matching/policy"),
  import("@/server/opportunities/policy"),
  import("@/server/quotations/publication-policy"),
  import("@/server/travel-requests/requests"),
  import("@/server/travel-requests/hosted-tours-pilot"),
  import("@/features/opportunities/contract"),
]);

// Retain the real loopback session provider and pool before evaluating hosted-shaped settings.
const pool = database();
const { rows: [identity] } = await pool.query("SELECT current_database() AS name, host(inet_server_addr()) AS host");
if (identity?.name !== databaseName || identity.host !== "127.0.0.1") {
  throw new Error("Unexpected rehearsal database identity.");
}
authentication();

function inspect(travellerId) {
  const pilot = hostedToursPilotFor(travellerId);
  return {
    runtimeName,
    pid: process.pid,
    pilot: pilot?.id ?? null,
    fingerprint: pilot?.fingerprint ?? null,
    geography: geographicVerificationEnabled(),
    matching: Boolean(activeMatchingRuntime()),
    opportunities: testOpportunityAccessEnabled(),
    anonymousOffers: anonymousOfferPilotEnabled(),
    publication: automaticQuotationPublicationEnabled() || packageQuotationEnabled(),
  };
}

function headersFor(cookie) {
  const origin = syntheticHostedToursEnv.BETTER_AUTH_URL;
  return new Headers({ cookie, origin, host: new URL(origin).host });
}

async function handle(command) {
  if (command.operation === "profile") {
    process.env = {
      ...syntheticHostedToursEnv,
      PGAPPNAME: runtimeName,
      GHUMIOO_HOSTED_TOURS_PILOT_ENABLED: "true",
      GHUMIOO_HOSTED_TOURS_PILOT_PROFILE: JSON.stringify(command.profile),
    };
    if (database() !== pool) throw new Error("Synthetic hosted settings must reuse the existing loopback pool.");
    return inspect(command.travellerId);
  }
  if (command.operation === "inspect") return inspect(command.travellerId);
  const headers = headersFor(command.cookie);
  if (command.operation === "draft") {
    const id = await createTravelRequest(headers, randomUUID(), {});
    const { revision } = await saveTravelRequest(headers, id, command.draft, 1);
    return { id, revision };
  }
  if (command.operation === "save-replacement") {
    const { revision } = await saveTravelRequest(headers, command.id, command.draft, command.revision, command.base);
    return { revision };
  }
  if (command.operation === "submit") {
    return transitionTravelRequest(headers, command.id, "submit", command.revision, hostedToursSharingConsent);
  }
  if (command.operation === "replace") {
    await changeReplacementDraft(headers, command.id, command.change, command.consent);
    return null;
  }
  if (command.operation === "read") {
    const { revision, status, replacementRevision, hostedPilot, canReplace } = await readTravelRequest(headers, command.id);
    return { revision, status, replacementRevision, hostedPilot, canReplace };
  }
  throw new Error("Unknown rehearsal command.");
}

process.on("message", async ({ ticket, command }) => {
  try {
    process.send({ ticket, value: await handle(command) });
  } catch (error) {
    process.send({ ticket, code: error.code ?? "unexpected" });
  }
});
process.on("disconnect", async () => { await pool.end(); });
