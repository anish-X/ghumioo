import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { PriceDisplay, type PriceDisplayProps } from "@/components/marketplace/listing-cards";
import { formatNpr } from "@/lib/money";

export const exampleBookingStatus = "Live availability and booking are unavailable for this example.";

export function CommercePrice({ rate, total, calculation, totalLabel = "Example total" }: {
  rate: PriceDisplayProps;
  total?: number;
  calculation?: ReactNode;
  totalLabel?: string;
}) {
  return total === undefined ? <PriceDisplay {...rate} /> : (
    <div className="space-y-1">
      <p className="text-meta text-muted-foreground">{totalLabel}</p>
      <strong className="block text-section font-semibold tabular-nums">{formatNpr(total)}</strong>
      {calculation && <p className="text-meta text-muted-foreground">{calculation}</p>}
    </div>
  );
}

export function CommerceSummary({ title, titleId, price, href, action, disclosure = exampleBookingStatus, children }: {
  title: string;
  titleId?: string;
  price: ReactNode;
  href?: string;
  action: ReactNode;
  disclosure?: string;
  children?: ReactNode;
}) {
  return (
    <aside data-slot="commerce-summary" aria-label={titleId ? undefined : title} aria-labelledby={titleId}
      className="sticky top-4 hidden min-w-0 space-y-3 rounded-xl border bg-card p-5 lg:block">
      {titleId && <h2 id={titleId} className="sr-only">{title}</h2>}
      <div aria-live="polite" className="space-y-2">{price}</div>
      {href ? <Button asChild className="h-touch w-full"><a href={href}>{action}</a></Button> : action}
      <p className="text-meta text-muted-foreground">{disclosure}</p>
      {children}
    </aside>
  );
}

export function MobileCommerceAction({ label, price, href, action, complementary = false }: {
  label: string;
  price: ReactNode;
  href?: string;
  action: ReactNode;
  complementary?: boolean;
}) {
  return (
    <div role={complementary ? "complementary" : "group"} aria-label={label} data-slot="mobile-commerce"
      className="fixed inset-x-0 bottom-0 z-(--layer-sticky) border-t bg-card shadow-sticky lg:hidden">
      <div className="page-container flex min-h-16 items-center justify-between gap-2 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))]">
        <div className="min-w-0 wrap-anywhere" aria-live="polite">{price}</div>
        {href ? <Button asChild className="h-touch shrink-0"><a href={href}>{action}</a></Button> : action}
      </div>
    </div>
  );
}

export function MobileRate({ rate, total, label = "Example total", partyEstimate }: {
  rate: PriceDisplayProps;
  total?: number;
  label?: string;
  partyEstimate?: number;
}) {
  return total === undefined ? (
    <>
      <PriceDisplay {...rate} />
      {partyEstimate !== undefined && <p className="text-meta text-muted-foreground">
        Party estimate <strong className="text-foreground tabular-nums">{formatNpr(partyEstimate)}</strong>
      </p>}
    </>
  ) : (
    <p className="text-meta text-muted-foreground">
      <strong className="block text-card-title text-foreground tabular-nums">{formatNpr(total)}</strong>
      {label}
    </p>
  );
}
