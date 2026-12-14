import "server-only";
import { evaluateRealWorldMatchingGate } from "@/features/geographic-matching/policy";
import { FoundationError } from "@/server/auth/authorization";
import { foundationConfig } from "@/server/database/environment";

const loopback = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function testOpportunityAccessEnabled() {
  if (customerQuotationComparisonEnabled()) return true;
  if (process.env.OPPORTUNITY_ISOLATED_TEST_ENABLED !== "true" || process.env.AUTH_LOCAL_TEST_MODE !== "true") return false;
  const config = foundationConfig();
  return Boolean(config?.local && loopback.has(config.database.hostname)
    && /^\/[a-z0-9_]+_test$/i.test(config.database.pathname) && config.smtp && loopback.has(config.smtp.hostname));
}

export function customerQuotationComparisonEnabled() {
  return process.env.GHUMIOO_LOCAL_DEMO === "true" && foundationConfig()?.demo === true;
}

export function anonymousOfferPilotEnabled() {
  if (customerQuotationComparisonEnabled()) return true;
  const access = testOpportunityAccessEnabled();
  if (!access) return false;
  if (process.env.GHUMIOO_ANONYMOUS_OFFER_FIXTURES === "true") return true;
  return evaluateRealWorldMatchingGate(process.env, foundationConfig(), access) === "automatic";
}

export function requireTestOpportunityAccess() {
  if (!testOpportunityAccessEnabled()) throw new FoundationError("forbidden", "Opportunity disclosure is closed.");
}

export function requireOpportunityOrigin(headers: Headers) {
  if (headers.get("origin") !== foundationConfig()?.origin.origin) {
    throw new FoundationError("forbidden", "This operation requires the application origin.");
  }
}
