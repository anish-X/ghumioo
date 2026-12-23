import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { AccountPanel, accountRobots } from "@/components/accounts/account-layout";
import { PrivateLink } from "@/components/authenticated/private-link";
import { OpportunityTime, ProjectedService, opportunityCategoryName } from "@/components/opportunities/details";
import { PackageRequirements } from "@/components/quotations/package-terms";
import { hostedToursQuotationPilot } from "@/server/quotations/hosted-tours-package";
import { readPackageQuotation } from "@/server/quotations/package-quotations";
import { Button } from "@/components/ui/button";
import { quotationPath } from "@/features/quotations/contract";
import { opportunitiesPath } from "@/features/opportunities/contract";
import { FoundationError } from "@/server/auth/authorization";
import { protectedPage } from "@/server/auth/protected-page";
import { readSupplierOpportunity } from "@/server/opportunities/supplier";
import { readHostedToursSupplierOpportunity } from "@/server/opportunities/hosted-tours-issuance";

export const metadata: Metadata = { title: "Travel opportunity · Ghumioo", robots: accountRobots };

export default async function Opportunity({ params }: PageProps<"/supplier/[id]/requests/customer/[opportunityId]">) {
  const { id, opportunityId } = await params;
  const path = opportunitiesPath(id);
  const request = await headers();
  const issued = await protectedPage(readHostedToursSupplierOpportunity(request,id,opportunityId), `${path}/${opportunityId}`);
  const hostedQuote = issued && hostedToursQuotationPilot() ? await readPackageQuotation(request,id,opportunityId)?.catch(error => {
    if (error instanceof FoundationError && error.code === "missing") return null;
    throw error;
  }) : null;
  if (issued) return <AccountPanel title="Complete trip opportunity" intro={hostedQuote ? undefined : "Quotation submission is closed for this opportunity."}>
    <PrivateLink fullPage href={path} className="focus-ring inline-flex min-h-11 items-center text-label font-semibold text-link">Back to opportunities</PrivateLink>
    <section className="space-y-4 rounded-xl border bg-card p-4 sm:p-5" aria-labelledby="package-itinerary">
      <h2 id="package-itinerary" className="text-card-title font-title">Requested itinerary</h2>
      <PackageRequirements trip={issued.package} />
      <p className="text-label text-muted-foreground">Opportunity closes <OpportunityTime date={issued.expiresAt} /></p>
    </section>
    {hostedQuote && <Button asChild className="min-h-touch">
      <PrivateLink fullPage href={quotationPath(id,opportunityId)}>Open package quotation</PrivateLink>
    </Button>}
  </AccountPanel>;
  const packageQuote = await protectedPage(Promise.resolve(readPackageQuotation(request,id,opportunityId)),`${path}/${opportunityId}`);
  if (packageQuote) return <AccountPanel title="Complete trip opportunity" intro="Isolated test opportunity">
    <Link href={path} prefetch={false} className="focus-ring inline-flex min-h-11 items-center text-label font-semibold text-link">Back to opportunities</Link>
    <section className="space-y-4 rounded-xl border bg-card p-4 sm:p-5" aria-labelledby="package-itinerary">
      <h2 id="package-itinerary" className="text-card-title font-title">Requested itinerary</h2>
      <PackageRequirements trip={packageQuote.package} />
      <p className="text-label text-muted-foreground">Opportunity closes <OpportunityTime date={packageQuote.expiresAt} /></p>
    </section>
    {packageQuote.closed && <p className="text-label font-semibold">{packageQuote.accepted ? "Your package was accepted" : "Package request closed"}</p>}
    {packageQuote.response && !packageQuote.response.outcome && <p className="text-label font-semibold">Complete package availability requested</p>}
    {(!packageQuote.closed || packageQuote.editVersion) && <Button asChild className="min-h-touch">
      <a href={quotationPath(id,opportunityId)}>{packageQuote.accepted ? "View accepted package terms" : "Open package quotation"}</a>
    </Button>}
  </AccountPanel>;
  const { organization, projection, matchingLocation, expiresAt } = await protectedPage(readSupplierOpportunity(request, id, opportunityId), `${path}/${opportunityId}`);
  return <AccountPanel title={opportunityCategoryName(projection.category)} intro={organization}>
    <Link href={path} prefetch={false} className="focus-ring inline-flex min-h-11 items-center text-label font-semibold text-link">Back to opportunities</Link>
    <section className="space-y-4 rounded-xl border bg-card p-4 sm:p-5" aria-labelledby="requested-service">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b pb-3">
        <h2 id="requested-service" className="text-card-title font-title">Requested service</h2>
        <p className="text-label font-semibold text-success">Active</p>
      </div>
      <ProjectedService projection={projection} matchingLocation={matchingLocation} />
      <p className="border-t pt-3 text-label text-muted-foreground">Expires <OpportunityTime date={expiresAt} /></p>
    </section>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-label text-muted-foreground">Isolated test opportunity. Availability still requires supplier confirmation.</p>
      <Button asChild className="min-h-touch"><a href={quotationPath(id, opportunityId)}>Open quotation</a></Button>
    </div>
  </AccountPanel>;
}
