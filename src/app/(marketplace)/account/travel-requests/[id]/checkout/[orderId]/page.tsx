import Link from "next/link";
import { headers } from "next/headers";
import { AccountPanel, accountRobots } from "@/components/accounts/account-layout";
import { CheckoutService } from "@/components/checkout/services";
import { CheckoutAmountsList } from "@/components/checkout/summary";
import { OpportunityTime, opportunityCategoryName } from "@/components/opportunities/details";
import { ConfirmRequestChange } from "@/components/travel-requests/confirm-change";
import { checkoutPath, orderPath, orderStatus, paymentOptionName } from "@/features/checkout/contract";
import { tripReviewPath } from "@/features/quotations/acceptance";
import { protectedPage } from "@/server/auth/protected-page";
import { readCheckoutOrder } from "@/server/checkout/orders";
import { closeDemoOrder } from "@/server/checkout/actions";

export const metadata = {title:"Payment order · Ghumioo",robots:accountRobots};

export default async function CheckoutOrderPage({params}:PageProps<"/account/travel-requests/[id]/checkout/[orderId]">) {
  const {id,orderId} = await params;
  const {order,items} = await protectedPage(readCheckoutOrder(await headers(),id,orderId),orderPath(id,orderId));
  const changed = items.filter(item => !item.live);
  const inactive = order.closed || order.expired;
  return <AccountPanel title={`Payment order ${orderStatus(order).toLowerCase()}`} intro={`Order ${order.id.slice(0,8).toUpperCase()} · Synthetic demo`} wide>
    <nav aria-label="Payment order navigation" className="flex flex-wrap gap-x-4 text-label font-semibold text-link">
      <Link prefetch={false} href={checkoutPath(id)} className="focus-ring inline-flex min-h-11 items-center">Back to checkout</Link>
      <Link prefetch={false} href={tripReviewPath(id)} className="focus-ring inline-flex min-h-11 items-center">Review your trip</Link>
    </nav>
    {!inactive && changed.length > 0 && <p role="status" className="rounded-lg bg-warning-surface p-3 text-label text-warning">
      {changed.map(item => opportunityCategoryName(item.category)).join(", ")} changed or became unavailable. Review your trip before starting another order.
    </p>}
    <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(15rem,0.61fr)]">
      <section aria-labelledby="order-services" className="min-w-0 space-y-3">
        <h2 id="order-services" className="text-section-title font-title">Included services</h2>
        {items.map(item => <article key={item.choice} className="min-w-0 space-y-3 rounded-xl border bg-card p-4 sm:p-5">
          <h3 className="text-card-title font-title">{opportunityCategoryName(item.category)}</h3>
          <CheckoutService {...item} />
          <div className="space-y-2 border-t pt-3">
            <p className="text-label font-semibold">{paymentOptionName(item.policyTerms)} · Demo policy version {item.policyVersion}</p>
            <CheckoutAmountsList total={item.total} required={item.required} balance={item.balance} />
          </div>
        </article>)}
      </section>
      <section aria-labelledby="saved-summary" className="space-y-4 rounded-xl border bg-card p-4 sm:p-5 lg:sticky lg:top-5">
        <h2 id="saved-summary" className="text-card-title font-title">Order summary</h2>
        <CheckoutAmountsList total={order.total} required={order.required} balance={order.balance} emphasis />
        <div className="space-y-2 border-t pt-3 text-label text-muted-foreground">
          <p>Saved <OpportunityTime date={order.created} /></p>
          <p>{order.expired ? "Expired" : "Expires"} <OpportunityTime date={order.expires} /></p>
          <p>Payment methods are unavailable. No money has been collected, the services remain unbooked and contact details stay private.</p>
        </div>
        {!inactive && <ConfirmRequestChange label="Close payment order" confirm="Close order"
          description="The saved terms stay in your history and you can review the services again." action={closeDemoOrder.bind(null,id,orderId)} />}
      </section>
    </div>
  </AccountPanel>;
}
