import Link from "next/link";
import { headers } from "next/headers";
import { OperationsPage, OperationsPanel, operationLink } from "@/components/operations/layout";
import { OpportunityTime, opportunityCategoryName } from "@/components/opportunities/details";
import { CustomerQuotationDetails } from "@/components/quotations/customer-comparison";
import { selectionDates, TripSelectionStatus } from "@/components/quotations/trip-review";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { quotationMoney } from "@/features/quotations/contract";
import { protectedPage } from "@/server/auth/protected-page";
import { readAcceptanceOversight } from "@/server/quotations/acceptance";

export default async function AcceptanceOversightPage({searchParams}:PageProps<"/operations/foundation/acceptance">) {
  const {request}=await searchParams;
  const path="/operations/foundation/acceptance";
  const search=typeof request === "string" && /^[a-f0-9-]{0,36}$/i.test(request) ? request : "";
  const records=await protectedPage(readAcceptanceOversight(await headers(),search),path);
  return <OperationsPage title="Offer selection oversight" intro="Review selected and accepted versions and outstanding availability decisions.">
    <Link href="/operations/foundation/quotations" prefetch={false} className={operationLink}>Back to quotation management</Link>
    <OperationsPanel className="space-y-3">
      <form className="flex flex-wrap items-end gap-2">
        <label className="min-w-32 flex-1 space-y-1 text-label font-semibold">
          <span>Request reference</span>
          <Input name="request" defaultValue={search} maxLength={36} />
        </label>
        <Button type="submit">Apply filters</Button>
      </form>
      {request && !search && <p role="status" className="text-label text-warning">Use a request reference or its hexadecimal prefix.</p>}
      {records.length > 0 && <p className="text-label text-muted-foreground">{records.length} recent {records.length === 1 ? "selection" : "selections"} shown</p>}
      {records.length ? <ul className="divide-y">
        {records.map(({item,request,revision,source,provider,events}) => <li key={item.id} className="space-y-2 py-3">
          <h2 className="text-card-title font-title">{opportunityCategoryName(item.category)} · {provider}</h2>
          <p className="text-label">Request {request.slice(0,8)} · Revision {revision} · {item.quotation.label} · Version {item.quotation.version}</p>
          <p className="text-label font-semibold tabular-nums"><TripSelectionStatus status={item.status} /> · {quotationMoney(item.quotation.price.totalMinor)}</p>
          {item.dates && <p className="text-label">Service dates · {selectionDates(item.dates)}</p>}
          <details className="rounded-lg border p-3">
            <summary className="focus-ring min-h-11 cursor-pointer py-2 text-label font-semibold">Selection history</summary>
            <ol className="list-inside list-disc space-y-1 text-label">
              {events.map(({time,label}) => <li key={label}>{label} · <OpportunityTime date={time} /></li>)}
            </ol>
          </details>
          <a href={`/operations/foundation/quotations/${source}?version=${item.quotation.version}`} className={operationLink}>View source quotation</a>
          <details className="rounded-lg border p-3">
            <summary className="focus-ring min-h-11 cursor-pointer py-2 text-label font-semibold">Exact terms and price</summary>
            <CustomerQuotationDetails category={item.category} quotation={item.quotation} />
          </details>
        </li>)}
      </ul> : <p className="text-label">No offer selections match this request.</p>}
    </OperationsPanel>
  </OperationsPage>;
}
