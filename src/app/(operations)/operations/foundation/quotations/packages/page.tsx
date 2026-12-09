import { headers } from "next/headers";
import { OpportunityTime } from "@/components/opportunities/details";
import { OperationsPage, OperationsPageLinks, OperationsPanel, OperationsStatus, operationLink } from "@/components/operations/layout";
import { PackageOfferTerms } from "@/components/quotations/package-terms";
import { quotationMoney } from "@/features/quotations/contract";
import { protectedPage } from "@/server/auth/protected-page";
import { readPackageQuotationOversight } from "@/server/quotations/package-quotations";
import { publicationPath } from "@/server/quotations/publication";

export default async function PackageOversight({ searchParams }: PageProps<"/operations/foundation/quotations/packages">) {
  const path = `${publicationPath}/packages`;
  const { rows,page,hasNext } = await protectedPage(readPackageQuotationOversight(await headers(),(await searchParams).page),path);
  return <OperationsPage title="Submitted package quotations" intro="Submitted versions from the isolated fixture."
    back={<a className={operationLink} href={publicationPath}>Back to quotation oversight</a>}>
    <OperationsPanel>
      {rows.length === 0 ? <p className="text-label text-muted-foreground">No submitted package quotations are available.</p> :
        <ul className="divide-y">
          {rows.map(row => <li key={`${row.reference}:${row.version}`} className="space-y-2 py-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <p className="wrap-anywhere font-semibold">{row.organization}</p>
              <p className="text-label text-muted-foreground">Offer {row.reference.slice(0,8).toUpperCase()} · Request revision {row.revision} · Version {row.version}</p>
              <p className="text-label">Valid until <OpportunityTime date={row.validUntil} /></p>
            </div>
            <div className="space-y-1">
              <p className="text-label font-semibold">{quotationMoney(row.totalMinor)}</p>
              <OperationsStatus value={row.status} />
            </div>
            </div>
            <details>
              <summary className="focus-ring min-h-touch cursor-pointer rounded-md py-3 text-label font-semibold">Inspect submitted terms</summary>
              <PackageOfferTerms services={row.services} confirmed={Boolean(row.acceptance) || row.response === "confirmed"} schedules={row.schedules} />
              {row.requested && <p className="mt-2 text-label">Whole-package reconfirmation {row.response ?? "pending"}</p>}
              {row.acceptance && <p className="mt-2 text-label">Accepted <OpportunityTime date={row.acceptance} /> · Payment and contact access disabled</p>}
              {row.events.length > 0 && <ul className="mt-2 space-y-1 text-label" aria-label="Package decision audit">
                {row.events.map((event,i) => <li key={i}>{event.action.replace("package_decision.","").replaceAll("_"," ")} · <OpportunityTime date={new Date(event.at)} /></li>)}
              </ul>}
            </details>
          </li>)}
        </ul>}
    </OperationsPanel>
    <OperationsPageLinks label="Package quotation pages" previous={page > 1 ? `${path}?page=${page-1}` : undefined}
      next={hasNext ? `${path}?page=${page+1}` : undefined} />
  </OperationsPage>;
}
