import "server-only";
import { geographicMode } from "@/server/geographic-matching/policy";
import { anonymousOfferPilotEnabled } from "@/server/opportunities/policy";

export function automaticQuotationPublicationEnabled() {
  return process.env.GHUMIOO_AUTO_QUOTATION_FIXTURES === "true" &&
    geographicMode() === "automatic" && anonymousOfferPilotEnabled();
}

export function hotelQuotationPublicationEnabled() {
  return process.env.GHUMIOO_HOTEL_QUOTATION_FIXTURES === "true" && automaticQuotationPublicationEnabled();
}
