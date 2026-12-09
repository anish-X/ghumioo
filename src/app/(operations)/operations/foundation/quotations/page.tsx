import { headers } from "next/headers";
import Link from "next/link";
import { OperationsPage, OperationsPanel, operationLink } from "@/components/operations/layout";
import { QuotationOversightQueue } from "@/components/operations/quotation-oversight";
import { opportunityCategoryName } from "@/components/opportunities/details";
import { protectedPage } from "@/server/auth/protected-page";
import { publicationPath, readPublicationQueue } from "@/server/quotations/publication";
import { readQuotationOversight } from "@/server/quotations/oversight";
import { hasAcceptanceOversight } from "@/server/quotations/acceptance";
import { automaticQuotationPublicationEnabled, packageQuotationEnabled } from "@/server/quotations/publication-policy";

export default async function QuotationOversight({ searchParams }: PageProps<"/operations/foundation/quotations">) {
  const request = await headers();
  if (automaticQuotationPublicationEnabled()) {
    const queue = await protectedPage(readQuotationOversight(request, await searchParams), publicationPath);
    return <>
      {packageQuotationEnabled() && <Link href={`${publicationPath}/packages`} prefetch={false} className={operationLink}>Inspect submitted package quotations</Link>}
      <QuotationOversightQueue {...queue} acceptanceEnabled={await hasAcceptanceOversight(request)} />
    </>;
  }
  const rows = await protectedPage(readPublicationQueue(request), publicationPath);
  return <OperationsPage title="Fixture offer review" intro="Review submitted versions for your assigned Transport and Bus Rentals services.">
    <OperationsPanel className="space-y-3">
      <h2 className="text-card-title font-title">Assigned quotations</h2>
      {rows.length === 0
        ? <p className="text-body text-muted-foreground">There are no submitted quotations available for your review.</p>
        : <ul className="divide-y">
          {rows.map(({ sourceId, requestId, category, version, decision }) => <li key={sourceId} className="flex flex-wrap items-center justify-between gap-x-3 py-2">
            <div><p className="text-label font-semibold">{opportunityCategoryName(category)}</p>
              <p className="text-xs text-muted-foreground">Request {requestId.slice(0, 8)} · Submission {sourceId.slice(0, 8)}</p>
              <p className="text-label text-muted-foreground">Version {version} · {decision === "publish" ? "Published" : decision === "hold" ? "Held" : decision === "reject" ? "Rejected" : decision === "unpublish" ? "Unpublished" : "Awaiting review"}</p></div>
            <Link href={`${publicationPath}/${sourceId}`} prefetch={false} className={operationLink}
              aria-label={`Open review for ${opportunityCategoryName(category)} submission ${sourceId.slice(0, 8)}`}>Open review</Link>
          </li>)}
        </ul>}
    </OperationsPanel>
  </OperationsPage>;
}
