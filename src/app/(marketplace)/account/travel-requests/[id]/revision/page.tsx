import type { Metadata } from "next";
import { headers } from "next/headers";
import { AccountPanel, accountRobots } from "@/components/accounts/account-layout";
import { RequestEditor } from "@/components/travel-requests/request-editor";
import { SourceNotice } from "@/components/travel-requests/source-notice";
import { transportClock } from "@/features/catalogue/transport/search";
import { requestsPath } from "@/features/travel-requests/planning";
import { activeMatchingRuntime, realWorldMatchingMode } from "@/server/geographic-matching/policy";
import { protectedPage } from "@/server/auth/protected-page";
import { readReplacementDraft } from "@/server/travel-requests/requests";

export const metadata: Metadata = { title: "Edit replacement request · Ghumioo", robots: accountRobots };

export default async function ReplacementRequestPage({ params }: PageProps<"/account/travel-requests/[id]/revision">) {
  const { id } = await params;
  const request = await protectedPage(readReplacementDraft(await headers(), id), `${requestsPath}/${id}/revision`);
  return (
    <AccountPanel title="Edit replacement request" intro="Your submitted request stays active while you work on this private draft.">
      {request.source === "bus-rentals" && <SourceNotice listingId={request.sourceListingId} />}
      <RequestEditor key={`${request.baseRevision}:${request.baseSharingWithdrawn}`} id={id} initial={request.draft} version={request.revision}
        replacementBase={request.baseRevision} baseSharingWithdrawn={request.baseSharingWithdrawn} today={transportClock().date} canSubmit={request.canSubmit} hostedPilot={request.hostedPilot}
        serviceMatching={request.hostedPilot || Boolean(activeMatchingRuntime())} sharesOnSubmit={Boolean(realWorldMatchingMode())} />
    </AccountPanel>
  );
}
