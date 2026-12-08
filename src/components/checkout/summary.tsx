import { checkoutMoney, type CheckoutAmounts } from "@/features/checkout/contract";

export function CheckoutAmountsList({ total, required, balance, emphasis = false }: CheckoutAmounts & {emphasis?:boolean}) {
  return <dl className="space-y-2 text-label tabular-nums">
    <div className="flex flex-wrap justify-between gap-x-3"><dt>Accepted total</dt><dd>{checkoutMoney(total)}</dd></div>
    <div className={`flex flex-wrap justify-between gap-x-3 font-semibold ${emphasis ? "border-t pt-3 text-lg" : ""}`}>
      <dt>Amount payable now</dt><dd>{checkoutMoney(required)}</dd>
    </div>
    <div className="flex flex-wrap justify-between gap-x-3 text-muted-foreground"><dt>Remaining balance</dt><dd>{checkoutMoney(balance)}</dd></div>
  </dl>;
}
