import { headers } from "next/headers";
import Link from "next/link";
import { ArrowRight, FileSearch, Network } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PrivateLink } from "@/components/authenticated/private-link";
import { WorkspaceMetrics } from "@/components/authenticated/workspace-metrics";
import { OperationsPage, OperationsPanel, operationLink } from "@/components/operations/layout";
import { matchingPath } from "@/features/opportunities/contract";
import { reviewPath } from "@/features/supplier-onboarding/application";
import { protectedPage } from "@/server/auth/protected-page";
import { geographicOperationsPath } from "@/server/geographic-matching/workspaces";
import { operationsOverview } from "@/server/operations/overview";
import { hasAcceptanceOversight } from "@/server/quotations/acceptance";
import { supplierPublicationCategories } from "@/server/listings/supplier-drafts";
import { listingReviewPath } from "@/server/listings/supplier-listing-review";

const base = "/operations/foundation";

export default async function FoundationOperations() {
  const request = await headers();
  const { applications, suppliers, intake, geographic, matchAttention, quotes } = await protectedPage(operationsOverview(request), base);
  const acceptance = await hasAcceptanceOversight(request);
  const metrics = [
    { title: "Applications to review", total: applications.pending, detail: "Submitted or under review", href: reviewPath },
    { title: "Supplier organizations", total: suppliers.organizations, detail: "Business directory", href: `${base}/supplier-organizations` },
    ...(intake ? [
      { title: "Submitted travel requests", total: intake.submitted, detail: "Current submitted requests", href: `${base}/travel-requests` },
      { title: "Opportunities issued", total: intake.issued, detail: "Recorded grants", href: `${base}/grants` },
    ] : []),
  ];

  return <OperationsPage title="Platform operations" intro="Review traveller requests, partner onboarding and supplier opportunities.">
    <WorkspaceMetrics label="Operational counts" metrics={metrics} />
    {(geographic || quotes) && <section aria-label="Queues requiring attention" className="grid gap-3 sm:grid-cols-2">
      {geographic && <OperationsPanel className="space-y-2 border-l-4 border-l-link">
        <h2 className="flex items-center gap-2 text-card-title font-title"><Network aria-hidden className="size-5 text-link" /> Geographic matching</h2>
        <p className="text-label text-muted-foreground">{matchAttention} queued or failed matching {matchAttention === 1 ? "run" : "runs"} for current requests</p>
        <PrivateLink className={operationLink} href={geographicOperationsPath}>Inspect matching runs <ArrowRight aria-hidden className="ml-2 size-4" /></PrivateLink>
      </OperationsPanel>}
      {quotes && <OperationsPanel className="space-y-2 border-l-4 border-l-primary">
        <h2 className="flex items-center gap-2 text-card-title font-title"><FileSearch aria-hidden className="size-5 text-link" /> Quotation publication</h2>
        <p className="text-label text-muted-foreground">{quotes.held} held for review · {quotes.private} private submissions</p>
        <div className="flex flex-wrap gap-x-4">
          <PrivateLink className={operationLink} href={`${base}/quotations?status=submitted&publication=held`}>Review held quotations</PrivateLink>
          {acceptance && <PrivateLink className={operationLink} href={`${base}/acceptance`}>Offer selection oversight</PrivateLink>}
        </div>
      </OperationsPanel>}
    </section>}
    <section aria-labelledby="review-queues" className="space-y-3">
      <h2 id="review-queues" className="text-section-title font-title">Review queues</h2>
      <OperationsPanel className="divide-y py-0 sm:py-0">
        {!geographic && <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-4">
          <div className="space-y-1">
            <h3 className="text-card-title font-title">Travel request matching</h3>
            <p className="text-label text-muted-foreground">{intake
              ? "Review consent and service-level eligibility before issuing an opportunity."
              : "Matching is available in the isolated local environment."}</p>
          </div>
          <Button asChild><PrivateLink href={matchingPath}>Review matches <ArrowRight aria-hidden className="size-4" /></PrivateLink></Button>
        </div>}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-4">
          <div className="space-y-1">
            <h3 className="text-card-title font-title">Application decisions</h3>
            <p className="text-label text-muted-foreground">{applications.pending} awaiting review · {applications.corrections} awaiting applicant corrections</p>
          </div>
          <Link className={operationLink} href={reviewPath} prefetch={false}>Open application queue</Link>
        </div>
        {supplierPublicationCategories().length > 0 && <div className="flex flex-wrap items-center justify-between gap-3 py-4">
          <h3 className="text-card-title font-title">{supplierPublicationCategories().length === 1 ? "Tour listings" : "Supplier listings"}</h3>
          <PrivateLink className={operationLink} href={listingReviewPath}>{supplierPublicationCategories().length === 1 ? "Review tour listings" : "Review supplier listings"}</PrivateLink>
        </div>}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-4">
          <div className="space-y-1">
            <h3 className="text-card-title font-title">Verification and eligibility</h3>
            <p className="text-label text-muted-foreground">{suppliers.verificationPending} verification pending · {suppliers.ineligible} commercially ineligible</p>
          </div>
          <Link className={operationLink} href={`${base}/supplier-organizations?verification=pending`} prefetch={false}>Review pending verification</Link>
        </div>
      </OperationsPanel>
    </section>
  </OperationsPage>;
}
