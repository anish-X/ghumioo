import type { Metadata } from "next";
import { isPilotOfferCategory } from "@/features/quotations/customer-comparison";
import { headers } from "next/headers";
import Link from "next/link";
import { ArrowLeft, ChevronDown } from "lucide-react";
import { accountRobots } from "@/components/accounts/account-layout";
import { MutationForm } from "@/components/accounts/mutation-form";
import { ConfirmAction } from "@/components/authenticated/confirm-action";
import { OpportunityTime, ProjectedService, opportunityCategoryName } from "@/components/opportunities/details";
import { SupplierPackageQuotation } from "@/components/quotations/package-supplier";
import { readPackageQuotation } from "@/server/quotations/package-quotations";
import { QuotationComposer } from "@/components/quotations/composer";
import { SupplierAvailability } from "@/components/quotations/trip-review";
import { readSupplierConfirmations } from "@/server/quotations/acceptance";
import { OfferDetails } from "@/components/quotations/details";
import { QuotationHeading } from "@/components/quotations/review-heading";
import { Button } from "@/components/ui/button";
import { opportunitiesPath } from "@/features/opportunities/contract";
import { maxQuotationVersions, quotationMoney, quotationPath, supplierQuotationsPath } from "@/features/quotations/contract";
import { protectedPage } from "@/server/auth/protected-page";
import { anonymousOfferPilotEnabled } from "@/server/opportunities/policy";
import { quotationCommand } from "@/server/quotations/actions";
import { readQuotation } from "@/server/quotations/quotations";
import { automaticQuotationPublicationEnabled, hotelQuotationPublicationEnabled } from "@/server/quotations/publication-policy";

export const metadata: Metadata = { title: "Supplier quotation · Ghumioo", robots: accountRobots };

export default async function QuotationPage({ params, searchParams }: PageProps<"/supplier/[id]/requests/customer/[opportunityId]/quotation">) {
  const { id, opportunityId } = await params;
  const { view } = await searchParams;
  const path = quotationPath(id, opportunityId);
  const request = await headers();
  const packageQuote = await protectedPage(Promise.resolve(readPackageQuotation(request,id,opportunityId)),path);
  if (packageQuote) return <SupplierPackageQuotation quote={packageQuote} organizationId={id} opportunityId={opportunityId} reviewing={view === "review"} />;
  const quote = await protectedPage(readQuotation(request, id, opportunityId), path);
  const confirmations = view !== "review" && quote.revisions.length ? await protectedPage(readSupplierConfirmations(request,id,opportunityId),path) : [];
  const { draft, editVersion, expiresAt, matchingLocation, projection, revisions, updatedAt } = quote;
  const review = view === "review" ? quote.review : null;
  const latest = revisions[0];
  const headingStatus = draft ? (latest ? "Revision draft" : "Draft") : latest?.status;
  const command = quotationCommand.bind(null, id, opportunityId);
  const comparisonEnabled = anonymousOfferPilotEnabled() && (isPilotOfferCategory(projection.category) || Boolean(quote.hotel && hotelQuotationPublicationEnabled()) || Boolean(quote.tour && automaticQuotationPublicationEnabled()));
  const automatic = automaticQuotationPublicationEnabled();
  return <section className="min-w-0 space-y-4">
    <header className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <Link href={`${opportunitiesPath(id)}/${opportunityId}`} prefetch={false} className="focus-ring inline-flex min-h-11 items-center gap-2 text-label font-semibold text-link">
          <ArrowLeft aria-hidden className="size-4 shrink-0" /> Back to opportunity
        </Link>
        <div className="flex flex-wrap gap-x-4">
          {!review && quote.review && <a href={`${path}?view=review`} className="focus-ring inline-flex min-h-11 items-center text-label font-semibold text-link">Open saved review</a>}
          <Link href={supplierQuotationsPath(id)} prefetch={false} className="focus-ring inline-flex min-h-11 items-center text-label font-semibold text-link">All quotations</Link>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <QuotationHeading review={Boolean(review)} />
        {headingStatus && !review && <span className={`rounded-md px-2.5 py-1 text-label font-semibold ${headingStatus === "Submitted" ? "bg-success/10 text-success" : "border bg-card"}`}>
          {headingStatus}
        </span>}
      </div>
      {draft && updatedAt && <p className="text-label text-muted-foreground">Draft saved <OpportunityTime date={updatedAt} /></p>}
    </header>
    <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(15rem,0.4fr)_minmax(0,1fr)] xl:gap-5">
      <aside className="min-w-0 space-y-3 rounded-xl border bg-card p-4 xl:sticky xl:top-4" aria-labelledby="quotation-opportunity">
        <div className="space-y-1 border-b pb-3">
          <h2 id="quotation-opportunity" className="text-card-title font-title">Requested service</h2>
          <p className="text-label font-semibold text-link">{opportunityCategoryName(projection.category)}</p>
          <p className="text-xs text-muted-foreground">Opportunity {opportunityId.slice(0, 8)}</p>
        </div>
        <ProjectedService projection={projection} matchingLocation={matchingLocation} compact />
        <p className="border-t pt-3 text-label text-muted-foreground">Opportunity closes <OpportunityTime date={expiresAt} /></p>
      </aside>
      <div className="min-w-0 space-y-4">
        {!editVersion && <section className="space-y-3 rounded-xl border bg-card p-4 sm:p-5" aria-labelledby="empty-quotation">
          <h2 id="empty-quotation" className="text-card-title font-title">No quotation yet</h2>
          <p className="text-label text-muted-foreground">Start a private draft if you can offer this service. You can save it and come back before submitting.</p>
          <MutationForm action={command.bind(null, { intent: "start" })} label="Create quotation draft" variant="default" />
        </section>}
        {draft && editVersion && !review && <>
          {view === "review" && <p role="status" className="rounded-lg border bg-card p-3 text-label">Review this draft again to confirm the current offer and validity.</p>}
          <QuotationComposer key={editVersion} organizationId={id} opportunityId={opportunityId} editVersion={editVersion} projection={projection} initial={draft} comparisonEnabled={comparisonEnabled} guests={quote.hotel?.guests} />
        </>}
        {review && editVersion && <section className="min-w-0 space-y-4 rounded-xl border bg-card p-4 sm:p-5" aria-labelledby="review-offer">
          <h2 id="review-offer" className="text-card-title font-title">Offer preview</h2>
          <OfferDetails category={projection.category} {...review} />
          <p className="border-t pt-3 text-label text-muted-foreground">{comparisonEnabled && automatic
            ? "Eligible submitted terms appear automatically as an anonymous offer. Terms outside the disclosure policy stay private for review."
            : comparisonEnabled
            ? "Ghumioo reviews submitted versions before any anonymous offer can appear for the traveller."
            : "Submission saves a version in the isolated workspace."}</p>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <Button asChild variant="outline" className="min-h-touch"><Link href={path} prefetch={false}>Edit draft</Link></Button>
            <MutationForm action={command.bind(null, { intent: "submit", editVersion })} label={comparisonEnabled ? "Submit quotation" : "Submit test quotation"} variant="default" />
          </div>
        </section>}
        <SupplierAvailability organization={id} opportunity={opportunityId} items={confirmations} />
        {latest && <section className="min-w-0 space-y-3 rounded-xl border bg-card p-4 sm:p-5" aria-labelledby="quotation-history">
          <h2 id="quotation-history" className="text-card-title font-title">Quotation history</h2>
          <p className="text-label text-muted-foreground">Submitted versions are saved in the isolated workspace.</p>
          {automatic && latest.status === "Submitted" && latest.publication === "Submitted and under review" && <p className="text-label text-muted-foreground">
            The traveller cannot see this version while it is under review. You can submit a new version using the traveller-visible wording.
          </p>}
          {automatic && latest.status === "Submitted" && latest.publication === "Correction required" && <p className="text-label text-muted-foreground">
            Revise the quotation before resubmitting. Use the approved wording and check the price, service terms and capacity.
          </p>}
          <div className="min-w-0 divide-y rounded-lg border">
            {revisions.map((revision) => <details key={revision.version} className="group min-w-0">
              <summary className="focus-ring flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-md px-3 py-2 marker:hidden [&::-webkit-details-marker]:hidden">
                <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-label">
                  <strong>Version {revision.version}</strong>
                  <span className="text-muted-foreground">{revision.status}</span>
                  {revision.publication && comparisonEnabled && <span className="text-muted-foreground">{revision.publication}</span>}
                </span>
                <span className="flex shrink-0 items-center gap-1.5 text-label font-semibold tabular-nums">{quotationMoney(revision.price.totalMinor)}<ChevronDown className="size-4 group-open:rotate-180" aria-hidden /></span>
              </summary>
              <div className="min-w-0 space-y-3 border-t p-3">
                <p className="text-label text-muted-foreground">Submitted <OpportunityTime date={revision.submittedAt} />{revision.withdrawnAt && <> · Withdrawn <OpportunityTime date={revision.withdrawnAt} /></>}</p>
                <OfferDetails category={projection.category} {...revision} />
              </div>
            </details>)}
          </div>
          <div className="flex flex-wrap items-start gap-2">
            {!draft && latest.version < maxQuotationVersions && <MutationForm action={command.bind(null, { intent: "revise", editVersion, version: latest.version })} label="Create revision draft" />}
            {latest.status === "Submitted" && <ConfirmAction label="Withdraw quotation" description="Withdraw this submitted version from consideration. The saved version stays in your quotation history."
              confirm="Withdraw version" action={command.bind(null, { intent: "withdraw", editVersion, version: latest.version })} />}
          </div>
        </section>}
      </div>
    </div>
  </section>;
}
