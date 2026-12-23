import { QuotationHeading } from "./review-heading";
import { AccountField, MutationForm } from "@/components/accounts/mutation-form";
import { ConfirmAction } from "@/components/authenticated/confirm-action";
import { OpportunityTime, opportunityCategoryName } from "@/components/opportunities/details";
import { opportunitiesPath } from "@/features/opportunities/contract";
import { maxQuotationVersions, quotationMoney, quotationPath, supplierQuotationsPath } from "@/features/quotations/contract";
import { supplierPackageDecision } from "@/server/quotations/package-decision-actions";
import { packageQuotationCommand } from "@/server/quotations/package-actions";
import { answerHostedToursResponse } from "@/server/quotations/hosted-tours-response-actions";
import type { readPackageQuotation } from "@/server/quotations/package-quotations";
import { PackageComposer } from "./package-composer";
import { PackageOfferTerms, PackageRequirements } from "./package-terms";
import { HostedToursResponseStatus } from "./hosted-tours-response-status";

type Quote = NonNullable<Awaited<ReturnType<typeof readPackageQuotation>>>;
const link = "focus-ring inline-flex min-h-11 items-center text-label font-semibold text-link";
const panel = "min-w-0 space-y-3 rounded-xl border bg-card p-4 sm:p-5";

function AvailabilityDates({ trip }: { trip: Quote["package"] }) {
  return trip.services.filter(line => line.dates.mode === "flexible").map(line => (
    <fieldset key={line.category} className="space-y-2">
      <legend className="text-label font-semibold">{opportunityCategoryName(line.category)}</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        <AccountField type="date" label={`${opportunityCategoryName(line.category)} start date`} name={`${line.category}-start`} />
        <AccountField type="date" label={`${opportunityCategoryName(line.category)} end date`} name={`${line.category}-end`} />
      </div>
    </fieldset>
  ));
}

export function SupplierPackageQuotation({ quote, organizationId, opportunityId, reviewing }: {
  quote: Quote; organizationId: string; opportunityId: string; reviewing: boolean;
}) {
  const { editVersion, draft, versions } = quote;
  const review = reviewing ? quote.review : null;
  const path = quotationPath(organizationId,opportunityId);
  const command = packageQuotationCommand.bind(null,organizationId,opportunityId);
  const latest = versions[0];
  const pilotResponse = quote.hosted ? quote.pilotResponse : null;
  const responseKey = { organizationId,opportunityId,version:latest?.version ?? 0 };
  return <section className="min-w-0 space-y-4">
    <nav className="flex flex-wrap justify-between gap-x-4" aria-label="Quotation navigation">
      <a href={`${opportunitiesPath(organizationId)}/${opportunityId}`} className={link}>Back to opportunity</a>
      <a href={supplierQuotationsPath(organizationId)} className={link}>All quotations</a>
    </nav>
    <header className="space-y-2">
      <QuotationHeading review={Boolean(review)}>{review ? "Review package quotation" : "Complete package quotation"}</QuotationHeading>
      <p className="text-label text-muted-foreground">{!quote.hosted && "Isolated test fixture · "}Opportunity closes <OpportunityTime date={quote.expiresAt} /></p>
    </header>
    <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(15rem,0.4fr)_minmax(0,1fr)]">
      <section className={panel} aria-labelledby="package-requirements">
        <h2 id="package-requirements" className="text-card-title font-title">Requested itinerary</h2>
        <PackageRequirements trip={quote.package} compact />
      </section>
      <div className="min-w-0 space-y-4">
        {quote.closed && <section className={panel} aria-labelledby="package-result">
          <h2 id="package-result" className="text-card-title font-title">{quote.accepted ? "Your package was accepted" : "Package request closed"}</h2>
          {quote.accepted ? <>
            <p className="text-label">Version {quote.accepted.version} · Accepted <OpportunityTime date={quote.accepted.acceptedAt} /></p>
            <p className="text-label">Payment is unavailable in this test. Traveller contact details remain protected.</p>
          </> : <p className="text-label">This request is closed to new quotations and availability responses.</p>}
        </section>}
        {pilotResponse && latest && <section className={panel} aria-labelledby="pilot-package-response">
          <h2 id="pilot-package-response" className="text-card-title font-title">Nonbinding traveller response</h2>
          <p className="text-label">Version {latest.version} · {quotationMoney(latest.totalMinor)}</p>
          <HostedToursResponseStatus response={pilotResponse} />
          {pilotResponse.status === "pending" && (pilotResponse.kind === "follow_up"
            ? <MutationForm action={answerHostedToursResponse.bind(null,{ ...responseKey,outcome:"acknowledged" })}
                label="Acknowledge follow-up" />
            : <>
              <p className="text-label">Confirm every service under the submitted terms. Use the requested dates for fixed schedules.</p>
              <MutationForm action={answerHostedToursResponse.bind(null,{ ...responseKey,outcome:"confirmed" })}
                label="Reconfirm complete availability" variant="default" preserveValues>
                <AvailabilityDates trip={quote.package} />
              </MutationForm>
              <MutationForm action={answerHostedToursResponse.bind(null,{ ...responseKey,outcome:"declined" })}
                label="Decline availability reconfirmation" />
            </>)}
        </section>}
        {quote.response && latest && <section id="package-availability" tabIndex={-1} className={panel} aria-labelledby="package-availability-title">
          <h2 id="package-availability-title" className="text-card-title font-title">Complete package availability</h2>
          <p className="text-label">Version {latest.version} · {quotationMoney(latest.totalMinor)} · Requested <OpportunityTime date={quote.response.requestedAt} /></p>
          {quote.response.outcome && quote.response.respondedAt ? <>
            <p className="text-label" role="status">
              {quote.response.outcome === "confirmed"
                ? quote.response.authorityLive ? "Complete availability confirmed" : "Confirmation authority is no longer current"
                : "Complete availability declined"} · <OpportunityTime date={quote.response.respondedAt} />
            </p>
            {quote.response.outcome === "confirmed" && <PackageOfferTerms services={latest.services} confirmed schedules={quote.response.schedules} />}
          </> : <>
            <p className="text-label">Confirm only if you can provide every service under the submitted terms. Use the requested dates for services with a fixed schedule.</p>
            <MutationForm action={supplierPackageDecision.bind(null,organizationId,opportunityId,latest.version,"confirmed")}
              label="Confirm complete availability" variant="default">
              <AvailabilityDates trip={quote.package} />
            </MutationForm>
            <MutationForm action={supplierPackageDecision.bind(null,organizationId,opportunityId,latest.version,"declined")} label="Decline complete availability" />
          </>}
        </section>}
        {!quote.closed && !editVersion && <section className={panel} aria-labelledby="new-package-draft">
          <h2 id="new-package-draft" className="text-card-title font-title">Start a private quotation</h2>
          <p className="text-label text-muted-foreground">Quote every requested service under one package total.</p>
          <MutationForm action={command.bind(null,{ intent:"start" })} label="Create package draft" variant="default" />
        </section>}
        {!quote.closed && draft && editVersion && !review && <section className={panel} aria-labelledby="package-draft">
          <div className="flex flex-wrap items-center justify-between gap-x-3">
            <h2 id="package-draft" className="text-card-title font-title">{latest ? "Revision draft" : "Private draft"}</h2>
            {quote.review && <a className={link} href={`${path}?view=review`}>Open saved review</a>}
          </div>
          {quote.updatedAt && <p className="text-xs text-muted-foreground">Saved <OpportunityTime date={quote.updatedAt} /></p>}
          {reviewing && <p role="status" className="text-label">Review this draft again to refresh the offer deadline.</p>}
          <PackageComposer key={editVersion} organizationId={organizationId} opportunityId={opportunityId} editVersion={editVersion}
            initial={draft} services={quote.package.services.map(line => ({ label:opportunityCategoryName(line.category),flexible:line.dates.mode === "flexible" }))} />
        </section>}
        {review && editVersion && <section className={panel} aria-labelledby="review-package-offer">
          <h2 id="review-package-offer" className="text-card-title font-title">Complete package total</h2>
          <p className="text-title font-bold tabular-nums">{quotationMoney(review.totalMinor)}</p>
          <p className="text-label">Valid until <OpportunityTime date={review.validUntil} /></p>
          <PackageOfferTerms services={review.services} />
          <p className="text-label text-muted-foreground">{quote.hosted ? "Eligible terms are shared anonymously after submission." : "Submission shares these structured terms with the traveller as an anonymous offer."}</p>
          <MutationForm action={command.bind(null,{ intent:"submit",editVersion })} label="Submit package quotation" variant="default">
            <label className="flex min-h-11 items-center gap-2 text-label">
              <input type="checkbox" name="complete" required className="size-4 shrink-0 accent-primary" />
              I confirm this quotation covers every service in the requested itinerary.
            </label>
          </MutationForm>
          <a className={link} href={path}>Back to draft</a>
        </section>}
        {latest && editVersion && <section className={panel} aria-labelledby="package-submissions">
          <h2 id="package-submissions" className="text-card-title font-title">Submitted versions</h2>
          <ul className="divide-y">
            {versions.map(version => <li key={version.version} className="space-y-2 py-3">
              <details>
                <summary className="focus-ring min-h-touch cursor-pointer rounded-md py-2 text-label font-semibold">
                  Version {version.version} · {quote.accepted?.version === version.version ? "Accepted" : version.status} · {quotationMoney(version.totalMinor)}
                </summary>
                <PackageOfferTerms services={version.services} confirmed={quote.accepted?.version === version.version} schedules={quote.accepted?.version === version.version ? quote.accepted.schedules : null} />
              </details>
              <p className="text-label text-muted-foreground">Valid until <OpportunityTime date={version.validUntil} /></p>
              {"publication" in version && version.publication === "held" && <p className="text-label">Submitted and under review</p>}
              {"publication" in version && version.publication === "rejected" && <p className="text-label">Correction required</p>}
              {version.published && !quote.closed && <p className="text-label font-semibold text-success">Published anonymously</p>}
            </li>)}
          </ul>
          <div className="flex flex-wrap gap-2">
            {!quote.closed && !draft && latest.version < maxQuotationVersions && <MutationForm action={command.bind(null,{ intent:"revise",editVersion,version:latest.version })} label="Create revision draft" />}
            {!quote.closed && latest.status === "Submitted" && !review && <ConfirmAction label="Withdraw quotation" confirm="Confirm withdrawal"
              description="The traveller will lose access to this version as a current offer. Its history will be retained."
              action={command.bind(null,{ intent:"withdraw",editVersion,version:latest.version })} />}
          </div>
        </section>}
      </div>
    </div>
  </section>;
}
