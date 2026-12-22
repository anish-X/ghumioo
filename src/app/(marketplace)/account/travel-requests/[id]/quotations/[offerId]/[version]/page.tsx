import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { AccountPanel, accountRobots } from "@/components/accounts/account-layout";
import { OpportunityTime, opportunityCategoryName } from "@/components/opportunities/details";
import { NavigationMutationForm } from "@/components/accounts/navigation-mutation-form";
import { fixtureAcceptanceEnabled } from "@/server/quotations/acceptance";
import { chooseOffer } from "@/server/quotations/acceptance-actions";
import { SelectionControl } from "@/components/quotations/customer-selection";
import { CustomerQuotationDetails } from "@/components/quotations/customer-comparison";
import { customerComparisonPath, customerOfferPath } from "@/features/quotations/customer-comparison";
import { FoundationError } from "@/server/auth/authorization";
import { protectedPage } from "@/server/auth/protected-page";
import { canRecoverUnavailableOffer, readCustomerOffer } from "@/server/quotations/customer-comparison";
import { PackageOfferTerms } from "@/components/quotations/package-terms";
import { quotationMoney } from "@/features/quotations/contract";
import { readHostedToursPackageOffer } from "@/server/quotations/hosted-tours-package";
import { requestsPath } from "@/features/travel-requests/planning";

export const metadata: Metadata = { title: "Quotation details · Ghumioo", robots: accountRobots };

export default async function CustomerOfferPage({ params }: PageProps<"/account/travel-requests/[id]/quotations/[offerId]/[version]">) {
  const [{ id, offerId, version }, requestHeaders] = await Promise.all([params, headers()]);
  const path = customerOfferPath(id, offerId, Number(version));
  const hosted = readHostedToursPackageOffer(requestHeaders,id,offerId,version);
  if (hosted) {
    const offer = await protectedPage(hosted,path);
    return <AccountPanel title="Complete package quotation" intro="An anonymous, nonbinding offer for your itinerary." wide>
      <a href={`${requestsPath}/${id}`} className="focus-ring inline-flex min-h-11 items-center text-label font-semibold text-link">Back to travel request</a>
      <section className="space-y-3 rounded-xl border bg-card p-4" aria-labelledby="package-offer-total">
        <h2 id="package-offer-total" className="text-card-title font-title">Complete package total</h2>
        <p className="text-title font-bold tabular-nums">{quotationMoney(offer.totalMinor)}</p>
        <p className="text-label">Version {offer.version} · Valid until <OpportunityTime date={offer.validUntil} /></p>
        <PackageOfferTerms services={offer.services} />
      </section>
    </AccountPanel>;
  }
  const result = await protectedPage(readCustomerOffer(requestHeaders, id, offerId, version).catch(async (error: unknown) => {
    if (error instanceof FoundationError && error.code === "missing" && await canRecoverUnavailableOffer(requestHeaders, id, offerId, version)) return null;
    throw error;
  }), path);
  if (!result) return <AccountPanel title="This offer is unavailable" intro="The published version may have changed, expired or been withdrawn." wide>
    <div className="flex flex-wrap gap-x-5">
      <Link prefetch={false} href={customerComparisonPath(id)} className="focus-ring inline-flex min-h-11 items-center text-label font-semibold text-link">Review current offers</Link>
      <Link prefetch={false} href={`${requestsPath}/${id}`} className="focus-ring inline-flex min-h-11 items-center text-label font-semibold text-link">Back to travel request</Link>
    </div>
  </AccountPanel>;
  const { category, quotation, revision, selection } = result;

  return (
    <AccountPanel title={quotation.label} intro={opportunityCategoryName(category)} wide>
      <Link prefetch={false} href={customerComparisonPath(id)} className="focus-ring inline-flex min-h-11 items-center text-label font-semibold text-link">Back to comparison</Link>
      <CustomerQuotationDetails category={category} quotation={quotation} priceFirst />
      {fixtureAcceptanceEnabled() && <section className="space-y-2 rounded-xl border p-4" aria-labelledby="choose-offer">
        <h2 id="choose-offer" className="text-card-title font-title">Choose this offer for review</h2>
        <p className="text-label">{quotation.offer.availability.mode === "conditional"
          ? "Review these terms and request availability confirmation before accepting." : "Review these exact dates, terms and price before accepting."} Choosing an offer creates no booking.</p>
        <NavigationMutationForm action={chooseOffer.bind(null,id,revision,quotation.id,quotation.version)} label="Choose this offer" variant="default" />
      </section>}
      <section className="space-y-2" aria-label="Quotation selection">
        <p className="text-label text-muted-foreground">
          {selection.offer?.id === quotation.id ? "Shortlisted for your trip. " : ""}Your shortlist is private and non-binding. Contact details stay protected until authorized disclosure.
        </p>
        <SelectionControl requestId={id} revision={revision} category={category} selection={selection} quotation={quotation} />
      </section>
    </AccountPanel>
  );
}
