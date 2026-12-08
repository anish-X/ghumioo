import { quotationMoney, type QuotationPrice } from "@/features/quotations/contract";
import { tourBillingUnits, type TourTerms } from "@/features/quotations/tour";
import { hotelChargeTotal, type HotelOffer } from "@/features/quotations/hotel";

type HotelPricing = Pick<HotelOffer, "rateMinor" | "feeType" | "feeBasis" | "feeMinor" | "taxMode" | "taxBasis" | "taxMinor"> & { nights: number };

export function QuotationTotals({ price, chargeLabel, hotel, tour }: { price?: QuotationPrice; chargeLabel: string; hotel?: HotelPricing; tour?: TourTerms }) {
  return <dl className="min-w-0 space-y-2 rounded-lg border bg-muted/40 px-3 py-3 text-label tabular-nums">
    <div className="flex min-w-0 flex-wrap justify-between gap-x-3">
      <dt>{price && hotel ? `Accommodation (${price.quantity} × ${hotel.nights} nights × ${quotationMoney(hotel.rateMinor)})`
        : price && tour ? `Tour subtotal (${tourBillingUnits(tour,price.quantity)} × ${quotationMoney(price.unitPriceMinor)})`
        : `Subtotal${price ? ` (${price.quantity} × ${quotationMoney(price.unitPriceMinor)})` : ""}`}</dt>
      <dd>{price ? quotationMoney(price.subtotalMinor) : "—"}</dd>
    </div>
    {hotel && price ? <>
      <div className="flex min-w-0 flex-wrap justify-between gap-x-3">
        <dt>{hotel.feeMinor ? `${hotel.feeType} · ${quotationMoney(hotel.feeMinor)} ${hotel.feeBasis.toLowerCase()}` : "Additional charge"}</dt>
        <dd>{quotationMoney(hotelChargeTotal(hotel.feeMinor,hotel.feeBasis,price.quantity,hotel.nights))}</dd>
      </div>
      <div className="flex min-w-0 flex-wrap justify-between gap-x-3">
        <dt>{hotel.taxMinor ? `Mandatory tax · ${quotationMoney(hotel.taxMinor)} ${hotel.taxBasis.toLowerCase()}` : "Mandatory tax"}</dt>
        <dd>{hotel.taxMinor ? quotationMoney(hotelChargeTotal(hotel.taxMinor,hotel.taxBasis,price.quantity,hotel.nights)) : hotel.taxMode}</dd>
      </div>
    </> : <div className="flex min-w-0 flex-wrap justify-between gap-x-3">
      <dt className="wrap-anywhere min-w-0 flex-1">{tour && price?.chargeMinor ? `${tour.feeType} · ${quotationMoney(price.chargeMinor / (tour.feeUnit === "Per person" ? price.quantity : 1))} ${tour.feeUnit.toLowerCase()}`
        : `Additional charge${chargeLabel ? ` (${chargeLabel})` : ""}`}</dt>
      <dd>{price ? quotationMoney(price.chargeMinor) : "—"}</dd>
    </div>}
    <div className="flex flex-wrap justify-between gap-x-3 border-t pt-2 font-semibold">
      <dt>Quoted total</dt><dd>{price ? quotationMoney(price.totalMinor) : "—"}</dd>
    </div>
  </dl>;
}
