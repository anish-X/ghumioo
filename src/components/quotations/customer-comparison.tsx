import { useId } from "react";
import { destinationOption } from "@/config/destinations";
import { OpportunityTime, opportunityCategoryName } from "@/components/opportunities/details";
import { PrivateLink } from "@/components/authenticated/private-link";
import { BusinessDetails } from "@/components/supplier-onboarding/application-summary";
import { Button } from "@/components/ui/button";
import { formatTransportDate } from "@/features/catalogue/transport/search";
import type { OpportunityCategory } from "@/features/opportunities/contract";
import { quotationConditionsLabel, quotationFields, quotationMoney, quotationPriceUnit } from "@/features/quotations/contract";
import {
  customerOfferPath, type CustomerQuotation, type CustomerQuotationLine,
} from "@/features/quotations/customer-comparison";
import { serviceContracts } from "@/features/service-scope/contract";
import { SelectionControl, SelectionNotice } from "./customer-selection";
import { QuotationTotals } from "./price";
import { supportsConsumerQuotation } from "@/config/category-capabilities";
import { hotelFacts, tourFacts } from "./details";

function Availability({ quotation, detail = false }: { quotation: CustomerQuotation; detail?: boolean }) {
  const { availability } = quotation.offer;
  if (availability.mode === "conditional") return (
    <div className="space-y-1">
      <p className="font-semibold">Conditional availability</p>
      {detail && <p className="wrap-anywhere text-muted-foreground">{availability.conditions}</p>}
      <p className="text-muted-foreground">Availability needs reconfirmation.</p>
    </div>
  );

  const start = formatTransportDate(availability.start);
  const dates = availability.start === availability.end ? start : `${start} – ${formatTransportDate(availability.end)}`;
  return <div><p className="font-semibold">Dates stated in the offer</p><p className="text-muted-foreground">{dates}</p></div>;
}

export function QuotationComparisonLine({ requestId, revision, line, highestFirst, closed }: {
  requestId: string; revision: number; line: CustomerQuotationLine; highestFirst: boolean; closed: boolean;
}) {
  const { category, quantity, quotations, selection } = line;
  const heading = `offers-${category}`;
  const unit = serviceContracts[category].unit.toLowerCase().slice(0, quantity === 1 ? -1 : undefined);
  const sorted = quotations.toSorted((left, right) =>
    (highestFirst ? right.price.totalMinor - left.price.totalMinor : left.price.totalMinor - right.price.totalMinor) ||
    left.label.localeCompare(right.label) || left.id.localeCompare(right.id));

  return (
    <section aria-labelledby={heading} className="space-y-3 border-t pt-4 sm:pt-5">
      <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id={heading} className="text-section-title font-title">{opportunityCategoryName(category)}</h2>
        <p className="text-label text-muted-foreground">{quantity} {unit} requested · {quotations.length} {quotations.length === 1 ? "quotation" : "quotations"}</p>
      </header>
      <SelectionNotice requestId={requestId} revision={revision} line={line} />
      {sorted.length ? <ul className="grid gap-3 sm:grid-cols-2" role="list">
        {sorted.map((quotation) => {
          const { label, id, version, validUntil, offer, price, destinations } = quotation;
          const selected = selection.offer?.id === id && selection.offer.version === version;
          const needsReview = selection.updatedOfferId === id;
          const detailLabel = needsReview ? "Review updated offer" : "View offer";
          const summary = offer.tour ? `${offer.details.subtype} · ${offer.details.hours} hours · ${offer.details.group}` : offer.hotel ? `${offer.details.room} · ${offer.details.nights} nights · ${offer.details.meals}`
            : quotationFields(category).slice(0, 2).map(({ key, label }) => `${label} ${offer.details[key]}`).join(" · ");
          return (
            <li key={id} className={`flex min-w-0 flex-col gap-3 rounded-xl border p-4 sm:p-5 ${selected ? "border-link bg-accent/40" : "bg-card"}`}>
              <div className="min-w-0 space-y-1 text-label">
                <h3 className="wrap-anywhere text-body font-semibold">{label}</h3>
                <p className="wrap-anywhere text-muted-foreground">{summary}</p>
                {selected && <p className="font-semibold">Shortlisted for your trip</p>}
                <p>{price.quantity} {unit} offered</p>
                {offer.hotel && <p>Up to {offer.details.occupancy} guests per room · {offer.hotel.amenity === "None stated" ? "No amenity stated" : offer.hotel.amenity}</p>}
                <p className="text-muted-foreground">{destinations.map((place) => destinationOption(place).label).join(" · ")}</p>
              </div>
              <div className="min-w-0 border-t pt-3 text-label">
                <p className="wrap-anywhere text-xl font-bold tabular-nums">{quotationMoney(price.totalMinor)}</p>
                <p className="text-muted-foreground">Total for this service</p>
                {offer.tour && <p className="text-muted-foreground">{quotationMoney(price.unitPriceMinor)} {offer.tour.basis.toLowerCase()}</p>}
                {offer.hotel && <p className="text-muted-foreground">{quotationMoney(offer.hotel.rateMinor)} per room per night</p>}
              </div>
              <div className="space-y-1 text-label">
                <Availability quotation={quotation} />
                <p className="text-muted-foreground">Valid until <OpportunityTime date={validUntil} /></p>
              </div>
              <div className="mt-auto flex flex-wrap items-start gap-2 border-t pt-3">
                <Button asChild size="sm" className="min-h-11 w-fit">
                  <PrivateLink fullPage href={customerOfferPath(requestId, id, version)} aria-label={`${detailLabel} for ${label} · ${opportunityCategoryName(category)}`}>{detailLabel}</PrivateLink>
                </Button>
                {!needsReview && <SelectionControl requestId={requestId} revision={revision} category={category} selection={selection} quotation={quotation} />}
              </div>
            </li>
          );
        })}
      </ul> : <p className="rounded-xl border bg-muted/30 p-4 text-label text-muted-foreground">{!supportsConsumerQuotation(category) ? "This historical service is closed for new quotes." : closed ? "There are no available offers for this service." : "No current offers for this service yet."}</p>}
    </section>
  );
}

export function CustomerQuotationDetails({ category, quotation, priceFirst = false, compact = false }: {
  category: OpportunityCategory; quotation: CustomerQuotation; priceFirst?: boolean; compact?: boolean;
}) {
  const { offer, price, validUntil, destinations } = quotation;
  const heading = useId();
  const pricePanel = <section aria-labelledby={`${heading}-quoted-price`}
    className={`space-y-3 rounded-xl border p-4 sm:p-5 ${priceFirst ? "bg-muted/35 lg:col-start-2 lg:row-start-1" : ""}`}>
    <h2 id={`${heading}-quoted-price`} className="text-card-title font-title">Price breakdown</h2>
    <p className="text-label text-muted-foreground">{offer.hotel ? `${quotationMoney(offer.hotel.rateMinor)} per room per night` : `${quotationMoney(price.unitPriceMinor)} ${offer.tour?.basis.toLowerCase() ?? quotationPriceUnit(category)}`}</p>
    <QuotationTotals price={price} chargeLabel={offer.chargeLabel} tour={offer.tour} hotel={offer.hotel && { ...offer.hotel, nights: Number(offer.details.nights) }} />
    <p className="text-label text-muted-foreground">Valid until <OpportunityTime date={validUntil} /></p>
  </section>;
  return (
    <div className={`grid items-start gap-4 ${compact ? "grid-cols-[minmax(0,1fr)]" : "lg:grid-cols-[minmax(0,1fr)_minmax(0,300px)]"}`}>
      {priceFirst && pricePanel}
      <div className={`space-y-4 ${priceFirst ? "lg:col-start-1 lg:row-start-1" : ""}`}>
        <section aria-labelledby={`${heading}-quoted-service`} className="space-y-3 rounded-xl border p-4 sm:p-5">
          <h2 id={`${heading}-quoted-service`} className="text-card-title font-title">Offered service</h2>
          <BusinessDetails entries={[
            ["Service area", destinations.map((place) => destinationOption(place).label).join(" · ")],
            ["Supplier status", "Verified supplier"],
            ...(quotation.serviceTime ? [["Requested pickup or meeting time", `${quotation.serviceTime} Nepal time`] as const] : []),
            ...(quotation.participants ? [["Participants",String(quotation.participants)] as const] : []),
            [`${serviceContracts[category].unit} offered`, String(price.quantity)],
            ...quotationFields(category).map(({ key, label }) => [label, String(offer.details[key])] as const),
            ...hotelFacts(offer),
            ...tourFacts(offer),
          ]} />
          <div className="rounded-lg bg-muted p-3 text-label"><Availability quotation={quotation} detail /></div>
        </section>
        <section aria-labelledby={`${heading}-quoted-terms`} className="space-y-3 rounded-xl border p-4 sm:p-5">
          <h2 id={`${heading}-quoted-terms`} className="text-card-title font-title">What’s included</h2>
          <BusinessDetails entries={[
            ["Inclusions", offer.inclusions || "None stated"],
            ["Exclusions", offer.exclusions || "None stated"],
            ...(offer.hotel || offer.tour ? [] : [[quotationConditionsLabel(category), offer.terms]] as const),
            ["Cancellation", offer.hotel?.cancellation ?? offer.tour?.cancellation ?? "Cancellation terms have not been agreed."],
          ]} />
        </section>
      </div>
      {!priceFirst && pricePanel}
    </div>
  );
}
