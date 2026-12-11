import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { MutationForm } from "@/components/accounts/mutation-form";
import { OpportunityTime, ProjectedService, opportunityCategoryName } from "@/components/opportunities/details";
import { OperationsPage, OperationsPageLinks, OperationsPanel, OperationsStatus, operationLink } from "@/components/operations/layout";
import { queueFilter, queueHref, queueOffset, queueSearch } from "@/components/operations/queue";
import { RevokeOpportunity } from "@/components/operations/revoke-opportunity";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getDestination } from "@/config/destinations";
import { matchingPath, matchingReasons } from "@/features/opportunities/contract";
import { serviceContracts } from "@/features/service-scope/contract";
import { activeMatchingRuntime } from "@/server/geographic-matching/policy";
import { protectedPage } from "@/server/auth/protected-page";
import { grantTestOpportunity, revokeTestOpportunity } from "@/server/opportunities/actions";
import { reviewMatchingRequest } from "@/server/opportunities/operations";

export const metadata: Metadata = { title: "Review opportunity matches · Ghumioo" };

export default async function ReviewMatching({ params, searchParams }: PageProps<"/operations/foundation/opportunities/[requestId]">) {
  const { requestId } = await params;
  const { category, offset, history, q, eligibility: eligibilityParam } = await searchParams;
  const start = queueOffset(offset);
  const historyStart = queueOffset(history);
  const search = queueSearch(q);
  const eligibility = queueFilter(eligibilityParam, ["eligible", "ineligible"] as const);
  const path = `${matchingPath}/${requestId}`;
  const result = await protectedPage(reviewMatchingRequest(await headers(), requestId, {
    category, offset: start, historyOffset: historyStart, search, eligibility,
  }), path);
  const selected = result.category;
  const geographic = activeMatchingRuntime()?.mode;
  const filters = { category: selected, q: search, eligibility };
  const candidateUrl = (page: number) => queueHref(path, { ...filters, offset: page, history: historyStart }) + "#candidate-title";
  const historyUrl = (page: number) => queueHref(path, { ...filters, offset: start, history: page }) + "#grant-history";

  return <OperationsPage title="Review opportunity matches"
    intro={`${result.status === "submitted" ? "Submitted revision" : "Current revision"} ${result.revision}`}
    back={<Link href={matchingPath} prefetch={false} className={`${operationLink} gap-2`}><ArrowLeft className="size-4" aria-hidden /> Back to opportunity matching</Link>}>
    <OperationsPanel className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="min-w-0 space-y-1">
          <p className="text-card-title font-title">{getDestination(result.destination ?? "")?.label ?? "Travel request"}</p>
          <p className="wrap-anywhere text-xs text-muted-foreground">Request {requestId}</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <OperationsStatus value={result.status} />
          <OperationsStatus value={result.consent === "granted" ? "Consent granted" : result.consent ? `Consent ${result.consent}` : "Consent required"} />
        </div>
      </div>
      {result.open && <p className="text-xs text-muted-foreground">Matching window closes <OpportunityTime date={result.deadline} /></p>}
      {result.categories.length > 0 && <nav aria-label="Requested services" className="flex flex-wrap gap-2">
        {result.categories.map((category) => <Link key={category} href={queueHref(path, { category })} prefetch={false}
          aria-current={category === selected ? "page" : undefined}
          className={`focus-ring inline-flex min-h-11 items-center rounded-lg border px-3 text-label font-semibold ${category === selected ? "border-primary bg-secondary text-secondary-foreground" : "hover:bg-muted"}`}>
          {opportunityCategoryName(category)}
        </Link>)}
      </nav>}
    </OperationsPanel>
    <section className="space-y-3 rounded-xl border bg-card p-3.5 sm:p-5" aria-labelledby="projection-title">
      <h2 id="projection-title" className="text-card-title font-title">Supplier preview{selected ? ` · ${opportunityCategoryName(selected)}` : ""}</h2>
      {result.projection ? <ProjectedService projection={result.projection} /> : <p className="text-label text-muted-foreground">
        {!result.open ? matchingReasons.request_unavailable : result.consent !== "granted" ? matchingReasons.consent_required : matchingReasons.projection_unavailable}
      </p>}
    </section>
    {selected && <section className="space-y-3" aria-labelledby="candidate-title">
      <div className="space-y-1">
        <h2 id="candidate-title" className="text-section-title font-title">Supplier candidates</h2>
        <p className="text-label text-muted-foreground">Matching checks the approved service scope and applicable declared quantity limits. Suppliers confirm availability separately.</p>
      </div>
      <OperationsPanel className="space-y-3">
        <form action={path} method="get" className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="category" value={selected} />
          <label className="min-w-32 flex-1 space-y-1 text-label font-semibold">
            <span>Supplier name</span>
            <Input name="q" defaultValue={search} maxLength={100} placeholder="Search suppliers" className="min-h-11" />
          </label>
          <label className="space-y-1 text-label font-semibold">
            <span>Eligibility</span>
            <select className="form-control block min-h-11" name="eligibility" defaultValue={eligibility}>
              <option value="">All suppliers</option>
              <option value="eligible">Eligible</option>
              <option value="ineligible">Ineligible</option>
            </select>
          </label>
          <Button type="submit" variant="outline" className="min-h-11">Search</Button>
          {(search || eligibility) && <Link href={queueHref(path, { category: selected })} prefetch={false} className={operationLink}>Clear filters</Link>}
        </form>
        {result.candidates.length ? <ul className="divide-y border-y">
          {result.candidates.map((supplier) => <li className="grid min-w-0 gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start" key={supplier.id}>
            <div className="min-w-0 space-y-1.5">
              <h3 className="wrap-anywhere text-card-title font-title">{supplier.name}</h3>
              <OperationsStatus value={supplier.eligible ? "Eligible to match" : "Ineligible"} />
              {supplier.eligible && <p className="text-label text-muted-foreground">Approved for this service and all requested locations.</p>}
              {supplier.reasons.length > 0 && <ul className="list-disc space-y-1 pl-5 text-label text-muted-foreground">
                {supplier.reasons.map((reason) => <li key={reason}>{matchingReasons[reason]}</li>)}
              </ul>}
              {supplier.declaredCapacity !== undefined &&
                <p className="text-label text-muted-foreground">Declared capacity {supplier.declaredCapacity.toLocaleString("en-NP")} {serviceContracts[selected].unit.toLowerCase()}</p>}
              {supplier.grantStatus && <p className="text-label text-muted-foreground">A grant exists in opportunity history. <OperationsStatus value={supplier.grantStatus} /></p>}
            </div>
            {!geographic && result.projection && supplier.eligible && !supplier.grantStatus &&
              <MutationForm action={grantTestOpportunity.bind(null, requestId, result.revision, selected, supplier.id)} label="Create test opportunity" />}
          </li>)}
        </ul> : <p className="py-2 text-label text-muted-foreground">{search || eligibility ? "No suppliers match these filters." : "No suppliers have approved scope for this service."}</p>}
        <OperationsPageLinks label="Candidate pages" previous={start ? candidateUrl(Math.max(0, start - 20)) : undefined}
          next={result.hasNext && start < 10_000 ? candidateUrl(start + 20) : undefined} />
      </OperationsPanel>
    </section>}
    <section className="space-y-3" aria-labelledby="grant-history">
      <h2 id="grant-history" className="text-section-title font-title">Opportunity history</h2>
      <OperationsPanel className="space-y-3">
        {result.history.length ? <ul className="divide-y">
          {result.history.map((grant) => {
            const statusId = `grant-status-${grant.id}`;
            return <li className="grid min-w-0 gap-2 py-3 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start" key={grant.id}>
              <div className="min-w-0 space-y-1">
                <h3 className="wrap-anywhere text-card-title font-title">{grant.organization}</h3>
                <p className="text-label">{opportunityCategoryName(grant.category)} · Revision {grant.revision}</p>
                <p className="text-xs text-muted-foreground">Created <OpportunityTime date={grant.createdAt} /> · Expires <OpportunityTime date={grant.expiresAt} /></p>
                {grant.revokedAt && <p className="text-xs text-muted-foreground">Revoked <OpportunityTime date={grant.revokedAt} /></p>}
              </div>
              <div className="space-y-1 text-left sm:text-right">
                <div id={statusId} tabIndex={-1} className="focus-ring rounded"><OperationsStatus value={grant.status} /></div>
                <RevokeOpportunity allowed={grant.status === "active" || grant.status === "closed"} statusId={statusId}
                  action={revokeTestOpportunity.bind(null, requestId, grant.id)} />
              </div>
            </li>;
          })}
        </ul> : <p className="text-label text-muted-foreground">No grants have been issued for this request.</p>}
        <OperationsPageLinks label="History pages" previous={historyStart ? historyUrl(Math.max(0, historyStart - 20)) : undefined}
          next={result.hasMoreHistory && historyStart < 10_000 ? historyUrl(historyStart + 20) : undefined} />
      </OperationsPanel>
    </section>
  </OperationsPage>;
}
