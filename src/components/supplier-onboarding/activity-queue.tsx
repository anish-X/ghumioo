import Link from "next/link";
import { ArrowLeft, ArrowRight, Inbox } from "lucide-react";
import { OpportunityTime, opportunityCategoryName, travelWindow } from "@/components/opportunities/details";
import { Button } from "@/components/ui/button";
import { PrivateLink } from "@/components/authenticated/private-link";
import { Input } from "@/components/ui/input";
import { categories } from "@/config/categories";
import { destinationOption } from "@/config/destinations";
import { isTransportDate } from "@/features/catalogue/transport/search";
import { opportunitiesPath } from "@/features/opportunities/contract";
import { quotationMoney, quotationPath } from "@/features/quotations/contract";
import { serviceContracts } from "@/features/service-scope/contract";
import type { SupplierOpportunitySummary } from "@/server/opportunities/supplier";
import { QueueFilters } from "@/components/authenticated/queue-filters";

const activityFilters = [
  ["none", "No quotation"], ["draft", "Draft"], ["submitted", "Submitted"],
  ["expiring", "Expiring in 24 hours"], ["expired", "Expired"], ["withdrawn", "Withdrawn"],
] as const;

export const expiringQuotationWindow = 24 * 60 * 60 * 1000;

export function OpportunityStatus({ status }: { status: string }) {
  const appearance = status === "Submitted" || status === "Verified" || status === "Eligible"
    ? "bg-success-surface text-success"
    : status === "Expired" || status === "Pending" || status === "Ineligible"
      ? "bg-warning-surface text-warning"
      : "bg-muted text-foreground";
  return <span className={`inline-block rounded-md px-2 py-1 text-xs font-semibold ${appearance}`}>{status}</span>;
}

type QueueParameters = Record<string, string | string[] | undefined>;

export function SupplierActivityQueue({ organizationId, rows, query, mode, path, now, geographic = false }: {
  organizationId: string; rows: SupplierOpportunitySummary[]; query: QueueParameters; mode: "opportunities" | "quotations"; path: string; now: Date; geographic?: boolean;
}) {
  const isQuotations = mode === "quotations";
  const search = typeof query.q === "string" ? query.q.trim().slice(0, 80) : "";
  const category = categories.find(({ id }) => id === query.category)?.id ?? "";
  const after = geographic && typeof query.after === "string" && isTransportDate(query.after) ? query.after : "";
  const filters = isQuotations ? activityFilters.slice(1) : activityFilters;
  const status = filters.find(([value]) => value === query.status)?.[0] ?? "";
  const results = rows.filter(({ id, projection, matchingLocation, quotation, sharedAt, isPackage }) => {
    if (after && new Intl.DateTimeFormat("en-CA", {timeZone: "Asia/Kathmandu", dateStyle: "short"}).format(sharedAt) < after) return false;
    if (isQuotations && !quotation) return false;
    if (category && category !== projection.category) return false;
    const serviceName = isPackage ? "Complete trip package" : opportunityCategoryName(projection.category);
    const destinations = projection.destinations.map((id) => destinationOption(id).label).join(", ");
    const match = matchingLocation ? destinationOption(matchingLocation).label : "";
    if (search && !`${serviceName} ${destinations} ${match} ${id}`.toLowerCase().includes(search.toLowerCase())) return false;
    if (status === "none") return !quotation;
    if (status === "draft") return quotation?.hasDraft;
    const latest = quotation?.latest;
    if (!status) return true;
    if (!latest) return false;
    if (status === "expiring") return latest.status === "Submitted" && +latest.validUntil - +now <= expiringQuotationWindow;
    return latest.status.toLowerCase() === status;
  });

  const pageSize = 12;
  const pageCount = Math.ceil(results.length / pageSize);
  const requestedPage = typeof query.page === "string" && /^[1-9]\d{0,5}$/.test(query.page) ? Number(query.page) : 1;
  const page = Math.min(requestedPage, pageCount || 1);
  const pageRows = results.slice((page - 1) * pageSize, page * pageSize);
  const filtered = Boolean(search || category || status || after);
  function pageHref(next: number) {
    const params = new URLSearchParams();
    if (search) params.set("q", search);
    if (category) params.set("category", category);
    if (status) params.set("status", status);
    if (after) params.set("after", after);
    if (next > 1) params.set("page", String(next));
    return params.size ? `${path}?${params}` : path;
  }
  return <>
    <QueueFilters filtered={filtered}>
      <form key={pageHref(1)} action={path} className="grid min-w-0 items-end gap-3 rounded-xl border bg-card p-3 min-[380px]:grid-cols-2 sm:p-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
        <label className="grid min-w-0 gap-1.5 text-label font-medium min-[380px]:col-span-2 min-[600px]:col-span-1">
          Service or destination
          <Input name="q" type="search" defaultValue={search} maxLength={80} placeholder="e.g. Pokhara" className="min-h-11 min-w-0" />
        </label>
        <label className="grid min-w-0 gap-1.5 text-label font-medium">
          Category
          <select name="category" defaultValue={category} className="form-control min-h-11 min-w-0 px-2">
            <option value="">All categories</option>
            {categories.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label className="grid min-w-0 gap-1.5 text-label font-medium">
          Quotation status
          <select name="status" defaultValue={status} className="form-control min-h-11 min-w-0 px-2">
            <option value="">All statuses</option>
            {filters.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        {geographic && <label className="grid min-w-0 gap-1.5 text-label font-medium">
          Received on or after
          <Input type="date" name="after" defaultValue={after} className="min-h-11 min-w-0" />
        </label>}
        <div className="flex min-w-0 flex-wrap gap-2 min-[380px]:col-span-2 min-[600px]:col-span-1">
          <Button size="sm" type="submit" className="min-h-touch">Apply filters</Button>
          {filtered && <Button size="sm" variant="ghost" asChild className="min-h-touch"><Link href={path} prefetch={false}>Clear</Link></Button>}
        </div>
      </form>
    </QueueFilters>
    {pageRows.length ? <>
      <p className="text-label text-muted-foreground">{results.length} {isQuotations
        ? results.length === 1 ? "quotation" : "quotations"
        : results.length === 1 ? "opportunity" : "opportunities"}</p>
      <div className="min-w-0 rounded-xl border bg-card">
        <table className="grid w-full min-w-0 text-left min-[720px]:table">
          <caption className="sr-only">{isQuotations ? "Authorized supplier quotations" : "Active supplier opportunities"}</caption>
          <thead className="sr-only min-[720px]:not-sr-only min-[720px]:table-header-group">
            <tr className="border-b text-xs font-semibold text-muted-foreground">
              <th scope="col" className="p-3 pl-4">Requested service</th>
              <th scope="col" className="p-3">{isQuotations ? "Latest version" : "Travel window"}</th>
              <th scope="col" className="p-3">Quotation status</th>
              <th scope="col" className="p-3 pr-4">Actions</th>
            </tr>
          </thead>
          <tbody className="grid min-w-0 divide-y min-[720px]:table-row-group">
            {pageRows.map(({ id, projection, matchingLocation, expiresAt, quotation, unread, automatic, isPackage, packageDecision, readOnly, hosted }) => {
              const service = isPackage ? "Complete trip package" : opportunityCategoryName(projection.category);
              const place = projection.destinations.map((destination) => destinationOption(destination).label).join(", ");
              const latest = quotation?.latest;
              return <tr key={id} className="grid min-w-0 gap-x-3 gap-y-2 p-3 min-[720px]:table-row min-[720px]:p-0">
                <td className="min-w-0 min-[720px]:p-3 min-[720px]:pl-4">
                  <p className="wrap-anywhere font-semibold">{service}</p>
                  <p className="text-label text-muted-foreground">{matchingLocation ? destinationOption(matchingLocation).label : place}</p>
                  <p className="text-xs text-muted-foreground">Opportunity {id.slice(0, 8)}</p>
                  {unread && !isQuotations && <p className="text-xs font-semibold text-link">Unread opportunity</p>}
                  {automatic && !isQuotations && <p className="text-xs text-muted-foreground">Automatic match</p>}
                  <p className="mt-1 text-xs text-muted-foreground">{isPackage ? place : `${projection.quantity} ${serviceContracts[projection.category].unit.toLowerCase()} requested`}</p>
                  <p className="text-xs text-muted-foreground">{projection.travellers} {projection.travellers === 1 ? "traveller" : "travellers"}</p>
                </td>
                <td className="min-w-0 text-label min-[720px]:p-3">
                  {isQuotations ? latest ? <>
                    <p className="font-semibold tabular-nums">{quotationMoney(latest.totalMinor)}</p>
                    <p className="text-xs text-muted-foreground">Version {latest.version}, valid until <OpportunityTime date={latest.validUntil} /></p>
                  </> : <span className="text-muted-foreground">Awaiting submission</span> : <>
                    <p>{isPackage ? "Individual dates in itinerary" : travelWindow(projection.dates)}</p>
                    {!isPackage && projection.schedule?.time && <p className="text-xs text-muted-foreground">{projection.schedule.time} Nepal time</p>}
                    <p className="mt-1 text-xs text-muted-foreground">Opportunity closes <OpportunityTime date={expiresAt} /></p>
                  </>}
                </td>
                <td className="min-w-0 min-[720px]:p-3">
                  <div className="flex flex-wrap gap-1.5">
                    {latest && <OpportunityStatus status={latest.status} />}
                    {packageDecision && <p className="text-label font-semibold">{packageDecision}</p>}
                    {quotation?.hasDraft && <OpportunityStatus status={latest ? "Revision draft" : "Draft"} />}
                    {!quotation && <span className="text-label text-muted-foreground">{readOnly ? "Quoting closed" : "No quotation"}</span>}
                  </div>
                </td>
                <td className="min-w-0 min-[720px]:p-3 min-[720px]:pr-4">
                  <div className="flex flex-wrap gap-2 min-[720px]:flex-col min-[720px]:items-start">
                    {!isQuotations && <Button asChild variant="outline" size="sm" className="min-h-touch px-3">
                      <PrivateLink fullPage={hosted || readOnly} href={`${opportunitiesPath(organizationId)}/${id}`} aria-label={`View opportunity for ${service} in ${place}`}>View opportunity</PrivateLink>
                    </Button>}
                    {!readOnly && <Button asChild variant={isQuotations ? "outline" : "secondary"} size="sm" className="min-h-touch px-3">
                      <PrivateLink fullPage={hosted} href={quotationPath(organizationId, id)}>
                        {isQuotations ? quotation?.hasDraft ? "Edit draft" : "View quotation and history" : isPackage ? "Open package quotation" : "Open quotation"}
                      </PrivateLink>
                    </Button>}
                  </div>
                </td>
              </tr>;
            })}
          </tbody>
        </table>
      </div>
    </> : <div className="flex items-start gap-3 rounded-xl border bg-card p-4">
      <Inbox aria-hidden className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
      <div className="min-w-0 space-y-1">
        <h2 className="text-card-title font-title">{filtered ? "No results match these filters" : isQuotations ? "No quotations available" : "No opportunities available"}</h2>
        <p className="text-label text-muted-foreground">{filtered ? "Change or clear the filters to see more results." : isQuotations
          ? "Open an active opportunity to create a draft. A quotation and its history stay visible while its opportunity is authorized."
          : "Travel requests shared with this organization will appear here."}</p>
        {!filtered && isQuotations && <Link href={opportunitiesPath(organizationId)} prefetch={false} className="focus-ring inline-flex min-h-touch items-center text-label font-semibold text-link">Browse opportunities</Link>}
      </div>
    </div>}
    {pageCount > 1 && <nav aria-label={isQuotations ? "Quotation pages" : "Opportunity pages"} className="flex flex-wrap items-center gap-3">
      {page > 1 && <Button variant="outline" size="sm" className="min-h-touch" asChild><Link href={pageHref(page - 1)} prefetch={false}><ArrowLeft aria-hidden />Previous</Link></Button>}
      <p className="text-label text-muted-foreground">Page {page} of {pageCount}</p>
      {page < pageCount && <Button variant="outline" size="sm" className="min-h-touch" asChild><Link href={pageHref(page + 1)} prefetch={false}>Next<ArrowRight aria-hidden /></Link></Button>}
    </nav>}
  </>;
}
