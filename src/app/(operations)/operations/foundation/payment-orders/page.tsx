import { headers } from "next/headers";
import { CheckoutAmountsList } from "@/components/checkout/summary";
import { OpportunityTime, opportunityCategoryName } from "@/components/opportunities/details";
import { OperationsPage, OperationsPanel } from "@/components/operations/layout";
import { checkoutOperationsPath, orderStatus } from "@/features/checkout/contract";
import { protectedPage } from "@/server/auth/protected-page";
import { readCheckoutOversight } from "@/server/checkout/orders";

export default async function PaymentOrdersPage() {
  const records = await protectedPage(readCheckoutOversight(await headers()),checkoutOperationsPath);
  return <OperationsPage title="Payment order oversight" intro="Review saved synthetic payment orders and their service allocations.">
    {records.length ? <OperationsPanel>
      <ul className="divide-y">
        {records.map(order => <li key={order.id} className="space-y-3 py-4 first:pt-0 last:pb-0">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="wrap-anywhere text-card-title font-title">Order {order.id}</h2>
              <p className="text-label text-muted-foreground">Customer {order.customer} · Request {order.request.slice(0,8)} · Revision {order.revision}</p>
            </div>
            <p className="rounded-md bg-muted px-2 py-1 text-label font-semibold">{orderStatus(order)}</p>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <CheckoutAmountsList total={order.total} required={order.required} balance={order.balance} />
            <div className="space-y-1 text-label text-muted-foreground">
              <p>Saved <OpportunityTime date={order.created} /></p>
              <p>Order expiry <OpportunityTime date={order.expires} /></p>
            </div>
          </div>
          <details>
            <summary className="focus-ring min-h-11 cursor-pointer py-2.5 text-label font-semibold text-link">Service allocations</summary>
            <ul className="grid gap-3 md:grid-cols-2">
              {order.items.map(item => <li key={item.category} className="space-y-2 rounded-lg border p-3">
                <h3 className="text-label font-semibold">{opportunityCategoryName(item.category)}</h3>
                <p className="text-label text-muted-foreground">
                  Offer version {item.version} · Demo policy version {item.policyVersion} · {item.mode === "full" ? "Full payment" : "Advance"}
                </p>
                <CheckoutAmountsList total={item.total} required={item.required} balance={item.balance} />
              </li>)}
            </ul>
          </details>
        </li>)}
      </ul>
    </OperationsPanel> : <OperationsPanel>No payment orders are available in your scope.</OperationsPanel>}
  </OperationsPage>;
}
