import { CalendarDays, UsersRound } from "lucide-react";
import { OpportunityTime } from "@/components/opportunities/details";
import { CustomerQuotationDetails } from "@/components/quotations/customer-comparison";
import { selectionDates } from "@/components/quotations/trip-review";
import { checkoutMoney } from "@/features/checkout/contract";
import type { ChosenOffer, ServiceDateRange } from "@/features/quotations/acceptance";
import { serviceContracts } from "@/features/service-scope/contract";

export function CheckoutService({category,quotation,scope,dates}:Pick<ChosenOffer,"category" | "quotation" | "scope"> & {dates:ServiceDateRange|null}) {
  return <div className="min-w-0 space-y-2">
    <p className="text-label text-muted-foreground">{quotation.label} · Version {quotation.version}</p>
    <p className="flex items-start gap-2 text-label">
      <CalendarDays aria-hidden className="mt-0.5 size-4 shrink-0 text-link" />
      <span>{dates ? selectionDates(dates) : "Dates unavailable"}{scope.schedule?.time ? ` · ${scope.schedule.time} Nepal time` : ""}</span>
    </p>
    <p className="flex items-start gap-2 text-label">
      <UsersRound aria-hidden className="mt-0.5 size-4 shrink-0 text-link" />
      <span>{scope.travellers} {scope.travellers===1 ? "participant" : "participants"}
        {scope.schedule?.party && ` · ${scope.schedule.party.adults} ${scope.schedule.party.adults===1 ? "adult" : "adults"}, ${scope.schedule.party.children} ${scope.schedule.party.children===1 ? "child" : "children"}`}</span>
    </p>
    <p className="text-label">{serviceContracts[category].unit} offered {quotation.price.quantity}</p>
    <p className="font-semibold tabular-nums">{checkoutMoney(String(quotation.price.totalMinor))}</p>
    <p className="text-label text-muted-foreground">Offer valid until <OpportunityTime date={quotation.validUntil} /></p>
    <details>
      <summary className="focus-ring min-h-11 cursor-pointer py-2.5 text-label font-semibold text-link">Accepted terms and price breakdown</summary>
      <CustomerQuotationDetails category={category} quotation={quotation} compact />
    </details>
  </div>;
}
