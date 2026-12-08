import { randomUUID } from "node:crypto";
import Link from "next/link";
import { headers } from "next/headers";
import { AccountPanel, accountRobots } from "@/components/accounts/account-layout";
import { CheckoutForm } from "@/components/checkout/checkout-form";
import { CheckoutService } from "@/components/checkout/services";
import { OpportunityTime, opportunityCategoryName } from "@/components/opportunities/details";
import { checkoutMoney, checkoutPath, orderPath, orderStatus } from "@/features/checkout/contract";
import { choiceStatuses, tripReviewPath } from "@/features/quotations/acceptance";
import { protectedPage } from "@/server/auth/protected-page";
import { saveCheckout } from "@/server/checkout/actions";
import { readCheckout } from "@/server/checkout/orders";

export const metadata = {title:"Checkout · Ghumioo",robots:accountRobots};

export default async function CheckoutPage({params}:PageProps<"/account/travel-requests/[id]/checkout">) {
  const {id} = await params;
  const {choices,orders} = await protectedPage(readCheckout(await headers(),id),checkoutPath(id));
  const available = choices.filter(item => !item.existing && item.options.length);
  return <AccountPanel title="Checkout" intro="Review your accepted services and choose how much would be due for each one." wide>
    <Link href={tripReviewPath(id)} prefetch={false} className="focus-ring inline-flex min-h-11 items-center text-label font-semibold text-link">Back to trip review</Link>
    {available.length > 0
      ? <CheckoutForm key={available.map(item => `${item.choice.id}:${item.options.map(option => option.id).join(",")}`).join("|")}
        action={saveCheckout.bind(null,id,randomUUID())} services={available.map(({choice,options}) => ({
          id:choice.id,label:opportunityCategoryName(choice.category),total:String(choice.quotation.price.totalMinor),options,content:<CheckoutService {...choice} />,
        }))} />
      : <p className="rounded-xl border bg-muted/35 p-4">No services are ready for a new order. Review your trip or open a saved order below.</p>}
    {choices.some(item => item.existing || !item.options.length) && <section className="rounded-xl border p-4 sm:p-5" aria-labelledby="other-services">
      <h2 id="other-services" className="text-card-title font-title">Other accepted services</h2>
      <ul className="divide-y">
        {choices.filter(item => item.existing || !item.options.length).map(({choice,existing}) => <li key={choice.id} className="py-3 text-label">
          <p className="font-semibold">{opportunityCategoryName(choice.category)} · {choice.quotation.label}</p>
          {existing ? <Link href={orderPath(id,existing)} prefetch={false} className="focus-ring inline-flex min-h-11 items-center font-semibold text-link">Open existing order</Link>
            : <p className="mt-1 text-muted-foreground">{choice.status === "accepted" ? "No demo payment policy applies to this service." : choiceStatuses[choice.status]}</p>}
        </li>)}
      </ul>
    </section>}
    {orders.length > 0 && <section aria-labelledby="saved-orders" className="rounded-xl border p-4 sm:p-5">
      <h2 id="saved-orders" className="text-card-title font-title">Saved payment orders</h2>
      <ul className="divide-y">
        {orders.map(order => <li key={order.id} className="flex flex-wrap items-center justify-between gap-x-4 py-2 text-label">
          <Link href={orderPath(id,order.id)} prefetch={false} className="focus-ring inline-flex min-h-11 items-center font-semibold text-link">
            Order {order.id.slice(0,8).toUpperCase()}
          </Link>
          <span>{checkoutMoney(order.required)} · {orderStatus(order)} · <OpportunityTime date={order.created} /></span>
        </li>)}
      </ul>
    </section>}
  </AccountPanel>;
}
