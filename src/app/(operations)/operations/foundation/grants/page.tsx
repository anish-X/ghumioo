import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { OpportunityTime, opportunityCategoryName } from "@/components/opportunities/details";
import { OperationsPage, OperationsPageLinks, OperationsPanel, OperationsStatus, operationLink } from "@/components/operations/layout";
import { queueFilter, queueHref, queueOffset } from "@/components/operations/queue";
import { Button } from "@/components/ui/button";
import { matchingPath } from "@/features/opportunities/contract";
import { protectedPage } from "@/server/auth/protected-page";
import { listOpportunityHistory } from "@/server/opportunities/operations";

export const metadata: Metadata = { title: "Opportunities · Ghumioo operations" };

const path = "/operations/foundation/grants";
const statuses = ["active", "closed", "expired", "revoked"] as const;

export default async function OperationsGrants({ searchParams }: PageProps<"/operations/foundation/grants">) {
  const params = await searchParams;
  const offset = queueOffset(params.offset);
  const status = queueFilter(params.status, statuses);
  const { enabled, rows, hasNext } = await protectedPage(listOpportunityHistory(await headers(), offset, status), path);
  return <OperationsPage title="Opportunities" intro="Review issued grants, their validity, and revocation history.">
    {!enabled ? <OperationsPanel><p className="text-body text-muted-foreground">Opportunity review is available in the isolated local environment.</p></OperationsPanel>
      : <OperationsPanel className="space-y-4">
        <form action={path} method="get" className="flex flex-wrap items-end gap-2">
          <label className="space-y-1 text-label font-semibold">
            <span>Grant status</span>
            <select className="form-control block min-h-11 capitalize" name="status" defaultValue={status}>
              <option value="">All statuses</option>
              {statuses.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <Button type="submit" variant="outline" className="min-h-11">Apply filters</Button>
        </form>
        {rows.length ? <ul className="divide-y border-y">
          {rows.map((grant) => <li key={grant.id} className="grid min-w-0 gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
            <div className="min-w-0 space-y-1">
              <h2 className="wrap-anywhere text-card-title font-title">{grant.organization}</h2>
              <p className="text-label text-muted-foreground">{opportunityCategoryName(grant.category)} · Revision {grant.revision}</p>
              <p className="text-xs text-muted-foreground">Issued <OpportunityTime date={grant.createdAt} /> · Expires <OpportunityTime date={grant.expiresAt} /></p>
            </div>
            <div className="grid justify-items-start gap-1 sm:justify-items-end">
              <OperationsStatus value={grant.status} />
              <Link className={operationLink} href={`${matchingPath}/${grant.requestId}#grant-history`} prefetch={false}>View request history</Link>
            </div>
          </li>)}
        </ul> : <p className="text-body text-muted-foreground">{status ? "No grants have this status." : "No opportunities have been issued."}</p>}
        <OperationsPageLinks label="Opportunity pages"
          previous={offset ? queueHref(path, { status, offset: Math.max(0, offset - 20) }) : undefined}
          next={hasNext && offset < 10_000 ? queueHref(path, { status, offset: offset + 20 }) : undefined} />
      </OperationsPanel>}
  </OperationsPage>;
}
