import "server-only";
import { foundationConfig } from "@/server/database/environment";
import { geographicMode, packageMatchingEnabled, realWorldMatchingMode } from "@/server/geographic-matching/policy";
import { anonymousOfferPilotEnabled } from "@/server/opportunities/policy";

export function automaticQuotationPublicationEnabled() {
  return (
    (process.env.GHUMIOO_AUTO_QUOTATION_FIXTURES === "true" &&
      geographicMode() === "automatic" &&
      anonymousOfferPilotEnabled()) ||
    realWorldMatchingMode() === "automatic"
  );
}

export function hotelQuotationPublicationEnabled() {
  return (
    (process.env.GHUMIOO_HOTEL_QUOTATION_FIXTURES === "true" && automaticQuotationPublicationEnabled()) ||
    realWorldMatchingMode() === "automatic"
  );
}


// Package quotation activation is limited to disposable fixture databases.
export function packageQuotationEnabled() {
  if (process.env.AUTH_LOCAL_TEST_MODE !== "true" || process.env.OPPORTUNITY_ISOLATED_TEST_ENABLED !== "true") return false;
  const config = foundationConfig();
  return Boolean(config?.local && !config.demo && /^\/[a-z0-9_]+_test$/i.test(config.database.pathname)) &&
    packageMatchingEnabled() && automaticQuotationPublicationEnabled();
}

export function hostedToursQuotationPublicationEnabled() {
  return process.env.GHUMIOO_HOSTED_TOURS_QUOTATION_PUBLICATION_ENABLED === "true";
}
