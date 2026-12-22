import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { AccountPanel, accountRobots } from "@/components/accounts/account-layout";
import { OpportunityTime } from "@/components/opportunities/details";
import { MutationForm } from "@/components/accounts/mutation-form";
import { PrivateLink } from "@/components/authenticated/private-link";
import { TripReviewLink } from "@/components/quotations/trip-review";
import { fixtureAcceptanceEnabled, readTripReview } from "@/server/quotations/acceptance";
import { SelectionSummary } from "@/components/quotations/customer-selection";
import { ConfirmRequestChange } from "@/components/travel-requests/confirm-change";
import { MatchingProgress } from "@/components/travel-requests/matching-progress";
import { activeMatchingRuntime } from "@/server/geographic-matching/policy";
import { readMatchProgress } from "@/server/geographic-matching/workspaces";
import { RequestSummary } from "@/components/travel-requests/request-summary";
import { Button } from "@/components/ui/button";
import { supportsConsumerQuotation } from "@/config/category-capabilities";
import { placeLabel } from "@/features/travel-requests/draft";
import { packageConsentNotice, packageOpportunityPolicy, serviceConsentNotice, serviceOpportunityPolicy, testConsentNotice } from "@/features/opportunities/contract";
import { packageComparisonPath } from "@/features/quotations/package";
import { hasAcceptedPackage } from "@/server/quotations/package-quotations";
import { readHostedToursPackageComparison } from "@/server/quotations/hosted-tours-traveller-response";
import { packageQuotationEnabled } from "@/server/quotations/publication-policy";
import { comparisonStatusCopy, customerComparisonPath } from "@/features/quotations/customer-comparison";
import { saveOpportunityConsent } from "@/server/opportunities/actions";
import { readOpportunityConsent } from "@/server/opportunities/consent";
import { anonymousOfferPilotEnabled, testOpportunityAccessEnabled } from "@/server/opportunities/policy";
import { readCustomerComparison } from "@/server/quotations/customer-comparison";
import { requestsPath, requestStatusLabels } from "@/features/travel-requests/planning";
import { protectedPage } from "@/server/auth/protected-page";
import { changeRequestStatus, updateReplacement } from "@/server/travel-requests/actions";
import { readTravelRequest } from "@/server/travel-requests/requests";
import { SourceNotice } from "@/components/travel-requests/source-notice";

export const metadata: Metadata = { title: "Travel request · Ghumioo", robots: accountRobots };

export default async function TravelRequestPage({ params }: PageProps<"/account/travel-requests/[id]">) {
  const { id } = await params;
  const requestHeaders = await headers();
  const path = `${requestsPath}/${id}`;
  const { draft, status, revision, source, sourceListingId, canReplace, replacementRevision, updatedAt } = await protectedPage(readTravelRequest(requestHeaders, id), path);
  const geographic = activeMatchingRuntime()?.mode;
  const canShareServices = draft.services.some(line => supportsConsumerQuotation(line.category));
  const testSharing = testOpportunityAccessEnabled();
  const recordedSharing = status === "submitted"
    ? await protectedPage(readOpportunityConsent(requestHeaders, id), path) : null;
  const sharing = recordedSharing?.revision === revision ? recordedSharing : null;
  const packageMatching = sharing?.policy === packageOpportunityPolicy;
  const packageQuotes = packageMatching && packageQuotationEnabled();
  const [comparison, matching, selectionReview, packageAccepted, hostedComparison] = await Promise.all([
    status === "submitted" && !packageMatching && anonymousOfferPilotEnabled()
      ? protectedPage(readCustomerComparison(requestHeaders, id), path) : null,
    status === "submitted" && geographic ? protectedPage(readMatchProgress(requestHeaders, id), path) : [],
    status !== "draft" && !packageMatching && fixtureAcceptanceEnabled() ? protectedPage(readTripReview(requestHeaders,id),path) : null,
    packageQuotes ? hasAcceptedPackage(requestHeaders,id) : false,
    packageMatching && !packageQuotes && status === "submitted" && sharing?.status === "granted"
      ? protectedPage(readHostedToursPackageComparison(requestHeaders,id,String(revision)),path) : null,
  ]);
  const sharingPanel = sharing && sharing.revision === revision && <section className="space-y-3 rounded-xl border p-4" aria-labelledby="matching-consent">
    <h2 id="matching-consent" className="text-card-title font-title">Share your travel requirements</h2>
    {sharing.status === "granted" ? <>
      <p className="text-label">Consent is recorded for this revision. Withdrawal closes supplier sharing and saves your request history.</p>
      <MutationForm action={saveOpportunityConsent.bind(null, id, revision, "withdraw", sharing.policy)} label="Withdraw sharing consent" />
    </> : testSharing && sharing.open && !sharing.status ? <>
      <p className="text-label text-muted-foreground">{packageMatching
        ? "Contacts, exact addresses, private notes and budgets stay private."
        : "Contacts, exact addresses, notes, preferences and budgets stay private."}</p>
      {packageMatching && <p className="text-label text-muted-foreground">This test matches the complete trip from its verified starting location.</p>}
      {geographic === "automatic" && !packageMatching && <p className="text-label text-muted-foreground">Matching uses the pickup, stay, meeting point or venue selected on each service. Services with an unverified location need an updated request before matching.</p>}
      {geographic === "shadow" && <p className="text-label text-muted-foreground">Shadow matching checks coverage without sharing this request with suppliers.</p>}
      <MutationForm key={revision} action={saveOpportunityConsent.bind(null, id, revision, "agree", sharing.policy)} label="Save sharing consent">
        <label className="flex min-h-11 items-start gap-2 text-label">
          <input type="checkbox" className="mt-1 size-4 shrink-0 accent-primary" name="consent" value={sharing.policy} required />
          {packageMatching ? packageConsentNotice : sharing.policy === serviceOpportunityPolicy ? serviceConsentNotice : testConsentNotice}
        </label>
      </MutationForm>
    </> : <p className="text-label text-muted-foreground">{!canShareServices ? "This historical request has no services eligible for new quotes. You can start a replacement with eligible services." : sharing.status === "withdrawn" ? "Consent was withdrawn for this revision." : "The sharing window for this revision has closed."}</p>}
  </section>;
  const hasChoice = Boolean(selectionReview?.choices.some(choice => !choice.historical));
  return (
    <AccountPanel title={placeLabel(draft.destination) || "Untitled trip"}>
      <Link href={requestsPath} className="focus-ring inline-flex min-h-11 items-center text-label font-semibold text-link">Back to my travel requests</Link>
      <section aria-labelledby="request-status" className="space-y-2 rounded-xl bg-muted p-4">
        <h2 id="request-status" className="text-card-title font-title">
          {packageAccepted ? "Package accepted" : comparison?.count ? "Offers received" : sharing?.open === false ? "Sharing window closed" : status === "submitted" ? "Request submitted" : requestStatusLabels[status]}
        </h2>
        <p className="wrap-anywhere text-meta text-muted-foreground">Request reference {id} · Updated <OpportunityTime date={updatedAt} /></p>
        {packageAccepted && <p className="text-label">Your package terms are saved. Payment, request changes and cancellation are unavailable at this stage.</p>}
        {status === "submitted" && sharing?.open && !sharing.status &&
          <p className="text-label">Share your requirements to start finding travel providers.</p>}
        {status === "submitted" && !sharing &&
          <p className="text-label">Supplier sharing is closed, so suppliers have not been notified.</p>}
        {status === "draft" && <p className="text-label">You can edit this draft while planning your trip.</p>}
        {status === "cancelled" && <p className="text-label">This request is closed. You can still view your saved plan.</p>}
        {status === "draft" && <Button asChild variant="outline"><Link href={`${requestsPath}/${id}/edit`}>Continue editing</Link></Button>}
      </section>
      {sharing?.status !== "granted" && sharingPanel}
      {comparison && comparison.revision === revision && <><section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4" aria-labelledby="request-quotations">
        <div className="space-y-1">
          <h2 id="request-quotations" className="text-card-title font-title">{comparison.count} current {comparison.count === 1 ? "offer" : "offers"}</h2>
          {comparison.status !== "matching" && <p className="text-label text-muted-foreground">{comparisonStatusCopy[comparison.status].label}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant={comparison.count && !hasChoice ? "default" : "outline"} className="min-h-11"><a href={customerComparisonPath(id)}>Compare offers</a></Button>
          {selectionReview && <TripReviewLink request={id} variant={hasChoice ? "default" : "outline"} />}
        </div>
      </section><SelectionSummary summary={comparison.summary} compact /></>}
      {selectionReview && (!comparison || comparison.revision !== revision) && <TripReviewLink request={id} />}
      {packageMatching && (sharing?.status === "granted" || (packageQuotes && sharing?.status) ||
        (!packageQuotes && status === "submitted")) && <section className="space-y-2 rounded-xl border bg-card p-4" aria-labelledby="package-progress">
        <h2 id="package-progress" className="text-card-title font-title">{geographic || packageQuotes ? "Complete trip matching" : "Package quotations"}</h2>
        {(geographic || packageQuotes) && <p className="text-label">{sharing.status === "withdrawn" ? "Sharing withdrawn" : ({
          queued: "Matching queued", matching: "Matching in progress", matched: "Test matching completed",
          shadow_complete: "Test coverage checked", location_required: "Update the trip start and service localities before matching.",
          no_match: "No qualified test provider covered the complete request.", expired: "Matching window closed",
          failed: "Matching needs review", suppressed: "Matching closed",
        } as Record<string,string>)[matching[0]?.status ?? ""] ?? "Matching status unavailable"}</p>}
        {packageQuotes ? <Button asChild variant="outline" className="min-h-touch">
          <a href={packageComparisonPath(id)}>{packageAccepted ? "View accepted terms" : sharing.status === "withdrawn" ? "View quotation history" : "Compare package quotations"}</a>
        </Button> : hostedComparison ? <div className="space-y-2">
          <p className="text-label">{hostedComparison.offers.length
            ? `${hostedComparison.offers.length} current ${hostedComparison.offers.length === 1 ? "package offer" : "package offers"}`
            : "No complete package offer is currently available."}</p>
          <Button asChild variant="outline" className="min-h-touch">
            <PrivateLink href={`${packageComparisonPath(id)}?revision=${hostedComparison.revision}`}>Compare package quotations</PrivateLink>
          </Button>
        </div> : <p className="text-label text-muted-foreground">Package quotations are unavailable.</p>}
        {(geographic || packageQuotes) && <Link href={path} className="focus-ring inline-flex min-h-11 items-center text-label font-semibold text-link">Refresh progress</Link>}
      </section>}
      {!packageMatching && geographic && status !== "draft" && <MatchingProgress rows={matching} lines={comparison?.lines} services={draft.services} choices={selectionReview?.choices} path={path} cancelled={status === "cancelled"} />}
      {!packageAccepted && canReplace && <section className="space-y-2" aria-labelledby="request-revision">
        <h2 id="request-revision" className="text-card-title font-title">Edit your request</h2>
        {replacementRevision ? <>
          <p className="text-label text-muted-foreground">You have a private replacement draft. Your submitted request is still active.</p>
          <Button asChild variant="outline"><Link href={`${path}/revision`}>Continue replacement draft</Link></Button>
        </> : <ConfirmRequestChange label="Edit travel request" confirm="Create replacement draft"
          description="Editing starts a private draft and keeps the current request active. If you submit a replacement, its previous offers and selections close and sharing needs fresh consent."
          action={updateReplacement.bind(null, id, { intent: "start", base: revision })} />}
      </section>}
      {sharing?.status === "granted" && sharingPanel}
      {source === "bus-rentals" && <SourceNotice listingId={sourceListingId} />}
      <RequestSummary draft={draft} />
      {!packageAccepted && status !== "cancelled" && <ConfirmRequestChange label="Cancel request" confirm="Confirm cancellation" destructive
        description={status === "submitted"
          ? "Cancellation closes the request, any replacement draft, supplier opportunities, offers and selections. The submitted trip details stay in your account."
          : "Cancellation closes this draft. You can still view its saved trip details."}
        action={changeRequestStatus.bind(null, id, revision, "cancel")} />}
    </AccountPanel>
  );
}
