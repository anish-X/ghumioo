import { headers } from "next/headers";
import Link from "next/link";
import { getDestination } from "@/config/destinations";
import { OpportunityTime } from "@/components/opportunities/details";
import { PrivateLink } from "@/components/authenticated/private-link";
import { OperationsPage, OperationsPageLinks, OperationsPanel, OperationsStatus, operationLink } from "@/components/operations/layout";
import { queueFilter, queueHref, queueOffset, queueSearch } from "@/components/operations/queue";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { matchingPath } from "@/features/opportunities/contract";
import { protectedPage } from "@/server/auth/protected-page";
import { listMatchingRequests } from "@/server/opportunities/operations";

const statuses = ["submitted", "cancelled", "draft"] as const;

export async function OperationsRequestQueue({ path, title, intro, searchParams }: {
  path: string; title: string; intro: string; searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const offset = queueOffset(params.offset);
  const search = queueSearch(params.q);
  const status = queueFilter(params.status, statuses);
  const { enabled, requests, hasNext } = await protectedPage(listMatchingRequests(await headers(), offset, { search, status }), path);
  const filters = { q: search, status };
  return <OperationsPage title={title} intro={intro}>
    {!enabled ? <OperationsPanel><p className="text-body text-muted-foreground">Request matching is available in the isolated local environment.</p></OperationsPanel>
      : <OperationsPanel className="space-y-4">
        <form action={path} method="get" className="flex flex-wrap items-end gap-2">
          <label className="min-w-36 flex-1 space-y-1 text-label font-semibold">
            <span>Request or destination</span>
            <Input name="q" defaultValue={search} maxLength={100} placeholder="Search by request ID or destination" className="min-h-11" />
          </label>
          <label className="space-y-1 text-label font-semibold">
            <span>Status</span>
            <select className="form-control block min-h-11" name="status" defaultValue={status}>
              <option value="">All statuses</option>
              <option value="submitted">Submitted</option>
              <option value="cancelled">Cancelled</option>
              <option value="draft">Replaced by draft</option>
            </select>
          </label>
          <Button variant="outline" type="submit" className="min-h-11">Search</Button>
          {(search || status) && <Link className={operationLink} href={path} prefetch={false}>Clear filters</Link>}
        </form>
        {requests.length ? <table className="w-full border-collapse text-left text-label">
          <caption className="sr-only">Travel requests and matching progress</caption>
          <thead className="border-b text-muted-foreground">
            <tr>
              <th scope="col" className="py-2 pr-3 font-semibold">Request</th>
              <th scope="col" className="py-2 font-semibold">Status</th>
              <th scope="col" className="hidden px-3 py-2 font-semibold md:table-cell">Service lines</th>
              <th scope="col" className="hidden px-3 py-2 font-semibold md:table-cell">Grants</th>
              <th scope="col" className="hidden py-2 font-semibold lg:table-cell">Updated</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {requests.map(({ id, revision, status, updatedAt, destination, lineCount, grantCount, hasConsent }) => <tr key={id}>
              <th scope="row" className="min-w-0 py-2 pr-3 font-normal">
                <PrivateLink href={`${matchingPath}/${id}`} className={`${operationLink} max-w-full flex-col items-start gap-0 py-1`}>
                  <span className="wrap-anywhere">{getDestination(destination ?? "")?.label ?? "Travel request"}</span>
                  <span aria-hidden className="text-xs font-normal text-muted-foreground md:hidden">Request {id.slice(0, 8)}</span>
                  <span className="sr-only wrap-anywhere text-xs font-normal text-muted-foreground md:not-sr-only">Request {id}</span>
                </PrivateLink>
                <span className="block text-xs text-muted-foreground">Revision {revision}<span className="md:hidden"> · {lineCount} services · {grantCount} grants</span></span>
              </th>
              <td className="py-2"><OperationsStatus value={status} /><p className="mt-1 text-xs text-muted-foreground">{hasConsent ? "Consent granted" : "No current consent"}</p></td>
              <td className="hidden px-3 py-2 md:table-cell">{lineCount}</td>
              <td className="hidden px-3 py-2 md:table-cell">{grantCount}</td>
              <td className="hidden py-2 text-muted-foreground lg:table-cell"><OpportunityTime date={updatedAt} /></td>
            </tr>)}
          </tbody>
        </table> : <p className="py-3 text-body text-muted-foreground">{search || status ? "No requests match these filters." : "No submitted requests or historical grants are available."}</p>}
        <OperationsPageLinks label="Travel request pages"
          previous={offset ? queueHref(path, { ...filters, offset: Math.max(0, offset - 20) }) : undefined}
          next={hasNext && offset < 10_000 ? queueHref(path, { ...filters, offset: offset + 20 }) : undefined} />
      </OperationsPanel>}
  </OperationsPage>;
}
