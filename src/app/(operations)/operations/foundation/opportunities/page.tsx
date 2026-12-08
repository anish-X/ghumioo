import type { Metadata } from "next";
import { OperationsRequestQueue } from "@/components/operations/request-queue";
import { matchingPath } from "@/features/opportunities/contract";

export const metadata: Metadata = { title: "Opportunity matching · Ghumioo" };

export default function MatchingRequests({ searchParams }: PageProps<"/operations/foundation/opportunities">) {
  return <OperationsRequestQueue path={matchingPath} title="Opportunity matching"
    intro="Open a request to review each service line, supplier eligibility, and consent." searchParams={searchParams} />;
}
