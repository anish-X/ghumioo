import { MutationForm } from "@/components/accounts/mutation-form";
import { PrivateLink } from "@/components/authenticated/private-link";
import { QueueFilters } from "@/components/authenticated/queue-filters";
import { OpportunityTime, opportunityCategoryName } from "@/components/opportunities/details";
import { CustomerQuotationDetails } from "@/components/quotations/customer-comparison";
import { OfferDetails } from "@/components/quotations/details";
import { BusinessDetails } from "@/components/supplier-onboarding/application-summary";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { categories } from "@/config/categories";
import { supportsConsumerQuotation } from "@/config/category-capabilities";
import { automaticOfferPolicy, hotelOfferPolicy, tourOfferPolicy } from "@/features/quotations/customer-comparison";
import { submitQuotationDecision } from "@/server/quotations/publication-actions";
import { publicationPath } from "@/server/quotations/publication";
import { publicationReasonLabels, publicationStatusLabels, quotationStatusLabels,
  type readInternalQuotation, type readQuotationOversight } from "@/server/quotations/oversight";
import { OperationsPage, OperationsPanel, operationLink } from "./layout";

type Queue = Awaited<ReturnType<typeof readQuotationOversight>>;

function pageHref(filters: Queue["filters"], page: number) {
  const query = new URLSearchParams();
  for (const [name,value] of Object.entries(filters)) {
    if (name !== "page" && value) query.set(name,String(value));
  }
  if (page > 1) query.set("page",String(page));
  return query.size ? `${publicationPath}?${query}` : publicationPath;
}

export function QuotationOversightQueue({ rows, filters, hasNext, invalidFilters, acceptanceEnabled }: Queue & {acceptanceEnabled?:boolean}) {
  const filtered = Boolean(filters.request || filters.category || filters.status || filters.publication);
  return <OperationsPage title={filters.archive ? "Historical quotations" : "Quotation management"} intro={filters.archive ? "Read-only history for services outside the current consumer quotation scope." : "View submitted supplier versions and manage publication exceptions."}>
    <nav aria-label="Quotation workspaces" className="flex flex-wrap gap-x-5">
      {acceptanceEnabled && !filters.archive && <PrivateLink href="/operations/foundation/acceptance" className={operationLink}>Offer selection oversight</PrivateLink>}
      <PrivateLink href={filters.archive ? publicationPath : `${publicationPath}?archive=1`} className={operationLink}>{filters.archive ? "Current quotation management" : "View historical quotations"}</PrivateLink>
    </nav>
    <QueueFilters filtered={filtered}>
      <OperationsPanel className="space-y-3">
        <form action={publicationPath} className="grid min-w-0 items-end gap-3 sm:grid-cols-2 xl:grid-cols-[repeat(4,minmax(0,1fr))_auto]">
          {filters.archive && <input type="hidden" name="archive" value="1" />}
          <label className="grid min-w-0 gap-1 text-label font-semibold">Request reference
            <Input name="request" maxLength={36} defaultValue={filters.request} placeholder="Full reference or prefix" className="min-h-11 min-w-0" />
          </label>
          <label className="grid min-w-0 gap-1 text-label font-semibold">Service category
            <select name="category" defaultValue={filters.category} className="form-control min-h-11 min-w-0 px-2">
              <option value="">All categories</option>
              {categories.filter(({id}) => supportsConsumerQuotation(id) !== Boolean(filters.archive)).map(({id,name}) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          <label className="grid min-w-0 gap-1 text-label font-semibold">Quotation status
            <select name="status" defaultValue={filters.status} className="form-control min-h-11 min-w-0 px-2">
              <option value="">All submissions</option>
              {Object.entries(quotationStatusLabels).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <label className="grid min-w-0 gap-1 text-label font-semibold">Publication status
            <select name="publication" defaultValue={filters.publication} className="form-control min-h-11 min-w-0 px-2">
              <option value="">All publication states</option>
              {Object.entries(publicationStatusLabels).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <Button className="min-h-11" type="submit">Apply filters</Button>
        </form>
        {filtered &&
          <PrivateLink href={filters.archive ? `${publicationPath}?archive=1` : publicationPath} className={operationLink}>Clear filters</PrivateLink>}
      </OperationsPanel>
    </QueueFilters>
    {invalidFilters && <p role="status" className="text-label">Use a request reference or its hexadecimal prefix. The filters were cleared.</p>}
    <OperationsPanel className="space-y-3">
      <h2 className="text-card-title font-title">Submitted quotations</h2>
      {rows.length ? <ul className="divide-y">
        {rows.map(row => <li key={`${row.id}-${row.version}`} className="grid min-w-0 items-center gap-x-4 gap-y-2 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(9rem,0.48fr)_auto]">
          <div className="min-w-0 space-y-1">
            <h3 className="wrap-anywhere font-semibold">{opportunityCategoryName(row.category)}</h3>
            <p className="wrap-anywhere text-label">{row.organization}</p>
            <p className="text-label text-muted-foreground">Request {row.requestId.slice(0,8)} · Revision {row.revision} · Version {row.version}</p>
          </div>
          <div className="min-w-0 space-y-1">
            <p className={`w-fit rounded-md px-2 py-0.5 text-xs font-semibold ${row.publication === "held" ? "bg-warning-surface text-warning" : row.publication === "published" ? "bg-success-surface text-success" : "bg-muted text-muted-foreground"}`}>{publicationStatusLabels[row.publication]}</p>
            <p className="text-xs text-muted-foreground">{quotationStatusLabels[row.status]} · <OpportunityTime date={row.submittedAt} /></p>
          </div>
          <PrivateLink href={`${publicationPath}/${row.id}?version=${row.version}${filters.archive ? "&archive=1" : ""}`} className={operationLink}
            aria-label={`Open quotation for ${opportunityCategoryName(row.category)} from ${row.organization}, request ${row.requestId.slice(0,8)}, version ${row.version}`}>Open quotation</PrivateLink>
        </li>)}
      </ul> : <p className="text-label text-muted-foreground">No submitted quotations match these filters.</p>}
      {(filters.page > 1 || hasNext) && <nav aria-label="Quotation pages" className="flex items-center justify-between gap-3">
        {filters.page > 1 ? <a href={pageHref(filters,filters.page-1)} className={operationLink}>Previous page</a> : <span />}
        <span className="text-label">Page {filters.page}</span>
        {hasNext ? <a href={pageHref(filters,filters.page+1)} className={operationLink}>Next page</a> : <span />}
      </nav>}
    </OperationsPanel>
  </OperationsPage>;
}

type Internal = Awaited<ReturnType<typeof readInternalQuotation>>;
export function InternalQuotation({ scope, staff, archive, versions, version, status, publication, validUntil, internal, history, legacyHistory, preview }: Internal) {
  const latest = history[0];
  const command = (action: Parameters<typeof submitQuotationDecision>[0]["action"]) =>
    submitQuotationDecision.bind(null,{id:scope.id,version,sequence:latest?.sequence ?? 0,action});
  function decision(label: string, action: Parameters<typeof command>[0]) {
    const id = `reason-${action}`;
    return <MutationForm action={command(action)} label={label} variant={action === "suspend" ? "destructive" : "outline"}>
      {action !== "release" && <label htmlFor={id} className="grid gap-1 text-label font-semibold">Decision reason
        <select id={id} name="reason" className="form-control min-h-11 px-2" required defaultValue="">
          <option value="">Choose a reason</option>
          <option value="policy_concern">Policy concern</option>
          <option value="identity_risk">Identity risk</option>
          <option value="material_terms">Material terms need review</option>
        </select>
      </label>}
    </MutationForm>;
  }

  return <OperationsPage title="Internal quotation" intro={`${opportunityCategoryName(scope.category)} · Version ${version}`}>
    <a href={archive ? `${publicationPath}?archive=1` : publicationPath} className={operationLink}>Back to quotation management</a>
    <OperationsPanel className="space-y-3">
      <h2 className="text-card-title font-title">Internal submission</h2>
      <BusinessDetails entries={[[ "Supplier organization",scope.organization ],[ "Request reference",scope.requestId ],
        [ "Request revision",String(scope.revision) ],[ "Quotation status",quotationStatusLabels[status] ],
        [ "Publication status",publicationStatusLabels[publication] ]]} />
      {internal.offer && internal.price ? <OfferDetails category={scope.category} offer={internal.offer} price={internal.price} validUntil={validUntil} />
        : <p className="text-label text-muted-foreground">Structured terms are unavailable for this historical version.</p>}
    </OperationsPanel>
    <OperationsPanel className="space-y-3">
      <h2 className="text-card-title font-title">Quotation version history</h2>
      <ul className="grid min-w-0 gap-1 sm:grid-cols-2">{versions.map(row => <li key={row.version}>
        <a href={`${publicationPath}/${scope.id}?version=${row.version}${archive ? "&archive=1" : ""}`} aria-current={row.version === version ? "page" : undefined}
          className={operationLink}>Version {row.version} · {quotationStatusLabels[row.status]} · {publicationStatusLabels[row.publication]}</a>
      </li>)}</ul>
    </OperationsPanel>
    <section aria-labelledby="anonymous-preview" className="min-w-0 space-y-3">
      <h2 id="anonymous-preview" className="text-card-title font-title">Anonymous preview</h2>
      {preview ? <CustomerQuotationDetails category={scope.category} quotation={{...preview,validUntil,id:"",label:"Offer preview",version}} />
        : <p className="rounded-xl border bg-card p-4 text-label text-muted-foreground">A safe, current preview is unavailable for this version.</p>}
    </section>
    <OperationsPanel className="space-y-3">
      <h2 className="text-card-title font-title">Publication decisions</h2>
      {!archive && status === "submitted" && (staff.canDecide || staff.canSuspend) && <div className="grid gap-4 sm:grid-cols-2">
        {publication === "published" && staff.canSuspend && decision("Suspend offer","suspend")}
        {publication === "published" && (latest?.policy === automaticOfferPolicy || latest?.policy === hotelOfferPolicy || latest?.policy === tourOfferPolicy) && staff.canDecide && decision("Hold for review","hold")}
        {publication === "held" && latest && staff.canDecide && decision("Request supplier correction","reject")}
        {publication === "held" && latest && staff.canDecide && preview && decision("Release anonymous offer","release")}
      </div>}
      {history.length || legacyHistory.length ? <ul className="divide-y">
        {history.map(event => <li key={event.sequence} className="space-y-1 py-2 text-label">
          <p>{event.state === "released" ? "Released" : publicationStatusLabels[event.state]} · {event.principal === "system" ? "Automatic decision" : "Quotation staff"}</p>
          {event.reason && <p>{publicationReasonLabels[event.reason]}</p>}
          <p className="text-muted-foreground"><OpportunityTime date={event.occurredAt} /></p>
        </li>)}
        {legacyHistory.map(event => <li key={event.decision} className="py-2 text-label">Historical fixture decision · {event.decision} · <OpportunityTime date={event.occurredAt} /></li>)}
      </ul> : <p className="text-label text-muted-foreground">No publication decisions for this version.</p>}
    </OperationsPanel>
  </OperationsPage>;
}
