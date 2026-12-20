import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AccountPanel, accountRobots } from "@/components/accounts/account-layout";
import { IncompleteContactBanner } from "@/components/accounts/incomplete-contact-banner";
import { RequestEditor } from "@/components/travel-requests/request-editor";
import { SourceNotice } from "@/components/travel-requests/source-notice";
import { transportClock } from "@/features/catalogue/transport/search";
import { requestsPath } from "@/features/travel-requests/planning";
import { readProfile } from "@/server/accounts/profile";
import { activeMatchingRuntime, realWorldMatchingMode } from "@/server/geographic-matching/policy";
import { protectedPage } from "@/server/auth/protected-page";
import { readTravelRequest } from "@/server/travel-requests/requests";
import { submissionEnabled } from "@/server/travel-requests/submission";

export const metadata: Metadata = { title: "Edit travel request · Ghumioo", robots: accountRobots };

export default async function EditRequestPage({ params }: PageProps<"/account/travel-requests/[id]/edit">) {
  const { id } = await params;
  const path = `${requestsPath}/${id}`;
  const requestHeaders = await headers();
  const [request, profile] = await protectedPage(
    Promise.all([readTravelRequest(requestHeaders, id), readProfile(requestHeaders)]),
    `${path}/edit`,
  );
  if (request.status !== "draft") redirect(path);
  return (
    <AccountPanel title="Plan your trip" intro="Save your progress to pick up where you left off.">
      <IncompleteContactBanner contact={profile.contact} nextPath={`${path}/edit`} />
      {request.source === "bus-rentals" && <SourceNotice listingId={request.sourceListingId} />}
      <RequestEditor id={id} initial={request.draft} version={request.revision} today={transportClock().date} canSubmit={submissionEnabled()}
        serviceMatching={Boolean(activeMatchingRuntime())} sharesOnSubmit={Boolean(realWorldMatchingMode())} />
    </AccountPanel>
  );
}
