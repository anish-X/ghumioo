import type { Metadata } from "next";
import { OperationsRequestQueue } from "@/components/operations/request-queue";

export const metadata: Metadata = { title: "Travel requests · Ghumioo operations" };

export default function TravelRequests({ searchParams }: PageProps<"/operations/foundation/travel-requests">) {
  return <OperationsRequestQueue path="/operations/foundation/travel-requests" title="Travel requests"
    intro="Find submitted requests and review their current revisions and matching progress." searchParams={searchParams} />;
}
