import "server-only";
import { foundationConfig } from "@/server/database/environment";
import { realWorldMatchingMode } from "@/server/geographic-matching/policy";
import { customerQuotationComparisonEnabled } from "@/server/opportunities/policy";
import { hostedToursPilotFor } from "./hosted-tours-pilot";

export function localSubmissionEnabled() {
  return foundationConfig()?.local === true &&
    (process.env.TRAVEL_REQUEST_SUBMISSION_ENABLED === "true" || customerQuotationComparisonEnabled());
}

export function replacementEnabled(travellerId?: string) {
  return customerQuotationComparisonEnabled() || realWorldMatchingMode() === "automatic" ||
    Boolean(travellerId && hostedToursPilotFor(travellerId));
}

export function submissionCapabilities(travellerId: string) {
  const hostedPilot = Boolean(hostedToursPilotFor(travellerId));
  return { hostedPilot, canSubmit: hostedPilot || localSubmissionEnabled() };
}
