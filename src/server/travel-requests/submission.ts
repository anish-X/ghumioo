import "server-only";
import { submissionIssue, type RequestDraft } from "@/features/travel-requests/draft";
import { consumerRoutingPolicy } from "@/features/travel-requests/routing-policy";
import { foundationConfig } from "@/server/database/environment";
import { activeMatchingRuntime, realWorldMatchingMode } from "@/server/geographic-matching/policy";
import { customerQuotationComparisonEnabled } from "@/server/opportunities/policy";

export function submissionEnabled() {
  return process.env.TRAVEL_REQUEST_SUBMISSION_ENABLED === "true" ||
    (process.env.GHUMIOO_LOCAL_DEMO === "true" && foundationConfig()?.demo === true);
}

export function replacementEnabled() {
  return customerQuotationComparisonEnabled() || realWorldMatchingMode() === "automatic";
}

export function requestSubmissionIssue(draft: RequestDraft) {
  const issue = submissionIssue(draft, Boolean(activeMatchingRuntime()));
  if (issue || foundationConfig()?.local) return issue;

  const routing = consumerRoutingPolicy(draft.services.map(line => line.category));
  if (routing.kind !== "independent") {
    return "Quote requests are unavailable for this service selection. You can keep it as a private draft.";
  }
}
