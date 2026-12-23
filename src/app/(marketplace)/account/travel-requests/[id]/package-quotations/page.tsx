import type { Metadata } from "next";
import { headers } from "next/headers";
import { AccountPanel, accountRobots } from "@/components/accounts/account-layout";
import { MutationForm } from "@/components/accounts/mutation-form";
import { PrivateLink } from "@/components/authenticated/private-link";
import { OpportunityTime } from "@/components/opportunities/details";
import { PackageOfferTerms, PackageRequirements } from "@/components/quotations/package-terms";
import { Button } from "@/components/ui/button";
import { quotationMoney } from "@/features/quotations/contract";
import { customerOfferPath } from "@/features/quotations/customer-comparison";
import { packageComparisonPath } from "@/features/quotations/package";
import { requestsPath } from "@/features/travel-requests/planning";
import { protectedPage } from "@/server/auth/protected-page";
import { customerPackageDecision } from "@/server/quotations/package-decision-actions";
import { readPackageComparison } from "@/server/quotations/package-quotations";
import { readHostedToursPackageComparison } from "@/server/quotations/hosted-tours-traveller-response";
import { packageQuotationEnabled } from "@/server/quotations/publication-policy";

export const metadata: Metadata = { title:"Compare package quotations · Ghumioo", robots:accountRobots };

const panel = "min-w-0 space-y-3 rounded-xl border bg-card p-4 sm:p-5";
const referenceLabel = (value: string) => `Offer ${value.slice(0,8).toUpperCase()}`;
const availabilityCopy = {
  required:"An agency must confirm availability for every service before you can review and accept this package.",
  pending:"The agency is checking availability for the entire package. Refresh this page to see its response.",
  ready:"Availability is confirmed for the entire package. Open the final review to check the exact terms.",
  declined:"The agency couldn’t confirm the complete package. Select another current offer or check back for a new version.",
  unavailable:"This selection is no longer available. Select a current package offer to continue.",
};

export default async function PackageComparison({ params, searchParams }: PageProps<"/account/travel-requests/[id]/package-quotations">) {
  const { id } = await params;
  const path = packageComparisonPath(id);
  const query = await searchParams;
  const requestHeaders = await headers();
  if (!packageQuotationEnabled()) {
    const comparison = await protectedPage(readHostedToursPackageComparison(requestHeaders,id,query.revision),path);
    const link = "focus-ring inline-flex min-h-11 items-center text-label font-semibold text-link";
    return <AccountPanel title="Compare package quotations" wide>
      <PrivateLink href={`${requestsPath}/${id}`} className={link}>Back to travel request</PrivateLink>
      {comparison ? <>
        <section className={panel} aria-labelledby="requested-itinerary">
          <h2 id="requested-itinerary" className="text-card-title font-title">Requested itinerary</h2>
          <PackageRequirements trip={comparison.itinerary} compact />
        </section>
        <section className="space-y-3" aria-labelledby="current-package-offers">
          <h2 id="current-package-offers" className="text-card-title font-title">
            {comparison.offers.length} current {comparison.offers.length === 1 ? "package offer" : "package offers"}
          </h2>
          {comparison.offers.length === 0 ? <p className="text-label">No complete package offer is currently available.</p>
            : <ul className="grid min-w-0 items-start gap-3 md:grid-cols-2">
              {comparison.offers.map(offer => <li key={offer.reference} className={panel}>
                <header className="space-y-1 border-b pb-3">
                  <h3 className="text-label font-semibold">{referenceLabel(offer.reference)}</h3>
                  <p className="text-title font-bold tabular-nums">{quotationMoney(offer.totalMinor)}</p>
                  <p className="text-label text-muted-foreground">Version {offer.version} · Expires <OpportunityTime date={offer.validUntil} /></p>
                </header>
                <PackageOfferTerms services={offer.services} />
                <PrivateLink className={link} href={customerOfferPath(id,offer.reference,offer.version)} aria-label={`View quotation, ${referenceLabel(offer.reference)}, version ${offer.version}`}>
                  View quotation
                </PrivateLink>
              </li>)}
            </ul>}
        </section>
      </> : <p className="text-label">Package quotations are unavailable for this request.</p>}
    </AccountPanel>;
  }
  const reviewing = query.view === "review";
  const next = reviewing ? `${path}?view=review` : path;
  const { package:trip,revision,current,history,selected,accepted } = await protectedPage(readPackageComparison(requestHeaders,id),next);
  const selectedOffer = current.find(offer => offer.reference === selected?.reference && offer.version === selected.version);
  const review = reviewing && selected?.availability === "ready" ? selectedOffer : undefined;
  const title = accepted ? "Accepted package terms" : review ? "Review complete package" : "Compare package quotations";
  return <AccountPanel title={title} intro="Isolated travel bidding test" wide>
    <nav className="flex flex-wrap gap-x-4" aria-label="Package navigation">
      <a href={`${requestsPath}/${id}`} className="focus-ring inline-flex min-h-11 items-center text-label font-semibold text-link">Back to travel request</a>
      {reviewing && !accepted && <a href={path} className="focus-ring inline-flex min-h-11 items-center text-label font-semibold text-link">Back to package comparison</a>}
    </nav>
    {accepted && <section id="accepted-package" tabIndex={-1} className={panel} aria-labelledby="accepted-package-title">
      <h2 id="accepted-package-title" className="text-card-title font-title">Package accepted. Payment is unavailable in this test.</h2>
      <p className="text-label">Your agreed terms are saved. No payment has been collected and no services have been booked. Supplier contact details remain protected.</p>
      <p className="text-label font-semibold">{referenceLabel(accepted.reference)} · Version {accepted.version}</p>
      <p className="text-title font-bold tabular-nums">{quotationMoney(accepted.totalMinor)}</p>
      <p className="text-label text-muted-foreground">Accepted <OpportunityTime date={accepted.acceptedAt} /></p>
      <PackageOfferTerms services={accepted.services} confirmed schedules={accepted.schedules} />
    </section>}
    {review && <section className={panel} aria-labelledby="final-package-terms">
      <h2 id="final-package-terms" className="text-card-title font-title">Final terms for {referenceLabel(review.reference)}</h2>
      <p className="text-title font-bold tabular-nums">{quotationMoney(review.totalMinor)}</p>
      <p className="text-label text-muted-foreground">Version {review.version} · Valid until <OpportunityTime date={selected?.validUntil ?? review.validUntil} /></p>
      <PackageOfferTerms services={review.services} confirmed schedules={selected?.schedules} />
    </section>}
    <section className={panel} aria-labelledby="shared-package-itinerary">
      <h2 id="shared-package-itinerary" className="text-card-title font-title">{accepted ? "Accepted itinerary" : "Requested itinerary"}</h2>
      <PackageRequirements trip={trip} compact={!accepted && !review} />
    </section>
    {review && <section className={panel} aria-labelledby="accept-package">
      <h2 id="accept-package" className="text-card-title font-title">Accept these terms</h2>
      <p className="text-label">Your acceptance saves one agreement for the entire itinerary. Payment is unavailable in this test. Services remain unbooked and contact details stay protected.</p>
      <MutationForm label="Accept complete package" variant="default" action={customerPackageDecision.bind(null,{
        requestId:id,revision,reference:review.reference,version:review.version,intent:"accept",
      })}>
        <label className="flex min-h-11 items-center gap-2 text-label">
          <input type="checkbox" name="complete" required className="size-4 shrink-0 accent-primary" />
          I accept the complete package and the terms shown above.
        </label>
      </MutationForm>
    </section>}
    {!accepted && !review && selected && <section id="package-selection" tabIndex={-1} className={panel} aria-labelledby="selected-package-title">
      <h2 id="selected-package-title" className="text-card-title font-title">Selected package</h2>
      <p className="text-label font-semibold">{referenceLabel(selected.reference)} · Version {selected.version}</p>
      <p className="text-label" role="status">{availabilityCopy[selected.availability]}</p>
      {selected.availability === "required" && selectedOffer && <MutationForm label="Request availability confirmation" variant="default"
        action={customerPackageDecision.bind(null,{ requestId:id,revision,reference:selected.reference,version:selected.version,intent:"request_availability" })} />}
      {selected.availability === "pending" && <form action={path} method="get"><Button variant="outline" type="submit">Refresh availability</Button></form>}
      {selected.availability === "ready" && <Button asChild><a href={`${path}?view=review`}>Review final package</a></Button>}
    </section>}
    {!accepted && !review && <section className="space-y-3" aria-labelledby="complete-package-offers">
      <div className="space-y-1">
        <h2 id="complete-package-offers" className="text-card-title font-title">{current.length} current {current.length === 1 ? "package offer" : "package offers"}</h2>
        <p className="text-label text-muted-foreground">{current.length ? "Lowest package total first. You can change your selection until you accept." : "No complete offer is currently available to compare."}</p>
      </div>
      {current.length > 0 && <ul className="grid min-w-0 items-start gap-3 md:grid-cols-2">
        {current.map(offer => <li key={offer.reference} className={panel}>
          <header className="space-y-1 border-b pb-3">
            <h3 className="text-label font-semibold">{referenceLabel(offer.reference)}</h3>
            <p className="text-title font-bold tabular-nums">{quotationMoney(offer.totalMinor)}</p>
            <p className="text-label text-muted-foreground">Version {offer.version} · Expires <OpportunityTime date={offer.validUntil} /></p>
          </header>
          <PackageOfferTerms services={offer.services} />
          {offer === selectedOffer ? <p className="text-label font-semibold">Selected</p> : <MutationForm label="Select package"
            accessibleLabel={`Select package ${referenceLabel(offer.reference)}`}
            action={customerPackageDecision.bind(null,{ requestId:id,revision,reference:offer.reference,version:offer.version,intent:"select" })} />}
        </li>)}
      </ul>}
    </section>}
    {!accepted && !review && history.length > 0 && <section className="space-y-2 rounded-xl border bg-card p-4" aria-labelledby="package-offer-history">
      <h2 id="package-offer-history" className="text-card-title font-title">Previous or unavailable offers</h2>
      <ul className="divide-y">
        {history.map(offer => <li key={`${offer.reference}:${offer.version}`} className="flex flex-wrap justify-between gap-2 py-2 text-label">
          <span>{referenceLabel(offer.reference)} · Version {offer.version}</span>
          <span className="font-semibold text-muted-foreground">{offer.status}</span>
        </li>)}
      </ul>
    </section>}
  </AccountPanel>;
}
