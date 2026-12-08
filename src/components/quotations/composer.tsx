"use client";

import { useActionState, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Choice, Field } from "@/components/authenticated/fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { OpportunityProjection } from "@/features/opportunities/contract";
import { moneyToMinor, quotationConditionsLabel, quotationDraftPrice, quotationFields, quotationPriceUnit, validityOptions, type QuotationDraft } from "@/features/quotations/contract";
import { tourAccess, tourCancellation, tourEligibility, tourFeeTypes, tourFeeUnits, tourItineraries, tourLanguages, tourMeals, tourPriceBases, tourQualifications, tourReconfirmation, tourResources, tourStandardTerms, tourWeather, type TourTerms } from "@/features/quotations/tour";
import { chargeBases, hotelAmenities, hotelCancellation, hotelClasses, hotelFeeTypes, hotelReconfirmation, hotelSchedules, hotelStandardTerms, hotelTaxModes, type HotelDraft, type HotelGuests } from "@/features/quotations/hotel";
import { comparisonTerms } from "@/features/quotations/customer-comparison";
import { serviceContracts } from "@/features/service-scope/contract";
import { saveQuotationDraft } from "@/server/quotations/actions";
import { QuotationTotals } from "./price";

const subscribeToHydration = () => () => {};
const sectionClass = "min-w-0 space-y-4 p-4 sm:p-5";

function ErrorField({ label, problem, children }: { label: string; problem?: string; children: (feedback: { "aria-invalid"?: true; "aria-describedby"?: string }) => ReactNode }) {
  const id = useId();
  return <div className="min-w-0 space-y-1">
    <Field label={label}>{children(problem ? { "aria-invalid": true, "aria-describedby": id } : {})}</Field>
    {problem && <p id={id} className="text-label text-destructive">{problem}</p>}
  </div>;
}

export function QuotationComposer({ organizationId, opportunityId, editVersion, projection, initial, comparisonEnabled, guests }: {
  organizationId: string; opportunityId: string; editVersion: number; projection: OpportunityProjection; initial: QuotationDraft; comparisonEnabled: boolean; guests?: HotelGuests;
}) {
  const [draft, setDraft] = useState(initial);
  const [state, submit, pending] = useActionState(saveQuotationDraft.bind(null, organizationId, opportunityId, editVersion), { message: "" });
  const hydrated = useSyncExternalStore(subscribeToHydration, () => true, () => false);
  const errorSummary = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (state.error) errorSummary.current?.focus(); }, [state]);
  const errors = state.errors ?? {};
  const { category, dates } = projection;
  const hotel = draft.hotel;
  const tour = draft.tour;
  const price = quotationDraftPrice(draft);
  const serializedDraft = JSON.stringify(draft);
  const dirty = serializedDraft !== JSON.stringify(initial);
  function change<K extends keyof QuotationDraft>(key: K, value: QuotationDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }
  function hotelChoice<K extends keyof HotelDraft>(key: K, label: string, choices: readonly HotelDraft[K][]) {
    if (!hotel) return null;
    return <ErrorField label={label} problem={errors[`hotel-${key}`]}>{(feedback) => <Choice {...feedback} value={hotel[key]}
      onChange={(event) => {
        const value = event.currentTarget.value;
        change("hotel", { ...hotel, [key]: value, ...(key === "taxMode" && value === hotelTaxModes[0] ? { tax: "" } : {}) });
      }}>
      {choices.map(choice => <option key={choice}>{choice}</option>)}
    </Choice>}</ErrorField>;
  }
  function tourChoice<K extends keyof TourTerms>(key: K, label: string, choices: readonly TourTerms[K][]) {
    if (!tour) return null;
    return <ErrorField label={label} problem={errors[`tour-${key}`]}>{(feedback) => <Choice {...feedback} value={tour[key]}
      onChange={event => change("tour", { ...tour, [key]: event.currentTarget.value })}>
      {choices.map(choice => <option key={choice}>{choice}</option>)}
    </Choice>}</ErrorField>;
  }
  function hotelNumber(key: "adults" | "children" | "tax", label: string) {
    if (!hotel) return null;
    return <ErrorField label={label} problem={errors[`hotel-${key}`]}>{(feedback) => <Input {...feedback} value={hotel[key]}
      maxLength={key === "tax" ? 16 : 3} inputMode={key === "tax" ? "decimal" : "numeric"} className="h-11 font-normal"
      onChange={(event) => change("hotel", { ...hotel, [key]: event.currentTarget.value })} />}</ErrorField>;
  }
  function textArea(key: "availabilityConditions" | "inclusions" | "exclusions" | "terms", label: string) {
    return <div className="min-w-0 space-y-1">
      <ErrorField label={label} problem={errors[key]}>{(feedback) => <textarea {...feedback} value={draft[key]}
        maxLength={1200} rows={2} onChange={(event) => change(key, event.currentTarget.value)} className="form-control min-h-20 w-full px-3 py-2 font-normal" />}</ErrorField>
      {comparisonEnabled && !hotel && !tour && <details className="text-xs text-muted-foreground">
        <summary className="focus-ring flex min-h-touch cursor-pointer items-center rounded-md font-semibold text-link">Traveller-visible wording</summary>
        <ul className="space-y-1 pb-2">
          {comparisonTerms[key === "availabilityConditions" ? "conditions" : key].map((term) => <li key={term}>
            <button type="button" onClick={() => change(key, term)} className="focus-ring min-h-touch w-full rounded-md border bg-muted/50 px-2 py-1 text-left hover:bg-muted">{term}</button>
          </li>)}
        </ul>
      </details>}
    </div>;
  }
  return <form action={submit} aria-busy={pending} className="min-w-0 divide-y rounded-xl border bg-card">
    <input type="hidden" name="draft" value={serializedDraft} />
    {state.error && <div className="px-4 py-3 sm:px-5"><p ref={errorSummary} role="alert" tabIndex={-1}
      className="focus-ring rounded-md border border-destructive/30 bg-destructive-surface px-3 py-2 text-label font-semibold text-destructive">{state.message}</p></div>}
    <section className={sectionClass} aria-labelledby="offer-details">
      <h2 id="offer-details" className="text-card-title font-title">Service details</h2>
      {hotel && guests && <p className="text-label text-muted-foreground">Requested stay for {guests.adults} {guests.adults === 1 ? "adult" : "adults"} and {guests.children} {guests.children === 1 ? "child" : "children"}.</p>}
      <div className="grid min-w-0 gap-3 min-[480px]:grid-cols-2">
        <ErrorField label={`${serviceContracts[category].unit} offered`} problem={errors.quantity}>{(feedback) =>
          <Input {...feedback} type="number" value={draft.quantity} readOnly className="h-11 bg-muted/50 font-normal" />}</ErrorField>
        {quotationFields(category).filter(({key}) => key !== "capacity" || category !== "tours-experiences" || tour).map((field) => {
          const value = draft.details[field.key] ?? "";
          const update = (next: string) => change("details", { ...draft.details, [field.key]: next });
          return <ErrorField key={field.key} label={field.label} problem={errors[`detail-${field.key}`]}>{(feedback) => "options" in field ?
            <Choice {...feedback} value={value} onChange={(event) => update(event.currentTarget.value)}>
              <option value="">Select</option>{field.options.map((option) => <option key={option}>{option}</option>)}
            </Choice> : <Input {...feedback} type="text" inputMode="numeric" maxLength={3} className="h-11 font-normal" value={value}
              onChange={(event) => update(event.currentTarget.value)} />}</ErrorField>;
        })}
        {tourChoice("itinerary", "Itinerary summary", tourItineraries)}
        {tourChoice("language", "Tour language", tourLanguages)}
        {tourChoice("qualification", "Guide qualification", tourQualifications)}
        {tourChoice("transportation", "Transportation", ["Included","Excluded"])}
        {tourChoice("meals", "Meal inclusion", tourMeals)}
        {tourChoice("entry", "Entry ticket", tourResources)}
        {tourChoice("permit", "Permit", tourResources)}
        {tourChoice("accessibility", "Accessibility", tourAccess)}
        {tourChoice("eligibility", "Participant eligibility", tourEligibility)}
        {hotelNumber("adults", "Maximum adults per room")}
        {hotelNumber("children", "Maximum children per room")}
        {hotelChoice("classification", "Property classification", hotelClasses)}
        {hotelChoice("amenity", "Amenity", hotelAmenities)}
      </div>
    </section>
    <section className={sectionClass} aria-labelledby="offer-availability">
      <h2 id="offer-availability" className="text-card-title font-title">Availability</h2>
      {dates.mode === "exact" ? <ErrorField label={hotel ? "Check-in date" : "Service start date"} problem={errors.serviceDate}>{(feedback) =>
        <Input {...feedback} type="date" min={dates.start} max={dates.end ?? dates.start} value={draft.serviceDate}
          className="block h-11 max-w-full font-normal sm:max-w-65" onChange={(event) => change("serviceDate", event.currentTarget.value)} />}</ErrorField> :
        hotel || tour ? <ErrorField label="Flexible-date conditions" problem={errors.availabilityConditions}>{(feedback) => <Choice {...feedback}
          value={draft.availabilityConditions} onChange={(event) => change("availabilityConditions",event.currentTarget.value)}>
          <option value="">Select</option><option>{tour ? tourReconfirmation : hotelReconfirmation}</option>
        </Choice>}</ErrorField> : textArea("availabilityConditions", "Flexible-date conditions")}
      {tourChoice("weather", "Weather conditions", tourWeather)}
      {hotel ? hotelChoice("schedule", "Check-in and check-out times", hotelSchedules) : dates.mode === "flexible" &&
        <p className="text-label text-muted-foreground">Describe the dates or sessions you can offer. The exact schedule will need reconfirmation.</p>}
      <label className="flex min-h-11 cursor-pointer items-start gap-2.5 rounded-lg border p-3 text-label">
        <input type="checkbox" checked={draft.confirmed} onChange={(event) => change("confirmed", event.currentTarget.checked)}
          aria-invalid={errors.confirmed ? true : undefined} aria-describedby={errors.confirmed ? "confirmation-error" : undefined}
          className="focus-ring mt-0.5 size-4 shrink-0 accent-primary" />
        <span>{dates.mode === "exact" ? "I confirm I can provide the offered service and quantity on these dates." : "I confirm I can provide the offered service and quantity under the stated date conditions."}</span>
      </label>
      {errors.confirmed && <p id="confirmation-error" className="text-label text-destructive">{errors.confirmed}</p>}
    </section>
    <section className={sectionClass} aria-labelledby="offer-pricing">
      <h2 id="offer-pricing" className="text-card-title font-title">Pricing</h2>
      <p id="price-unit" className="text-label text-muted-foreground">Enter the price <strong className="text-foreground">{hotel ? "per room per night" : tour ? tour.basis.toLowerCase() : quotationPriceUnit(category)}</strong>.</p>
      <div className="grid min-w-0 gap-3 min-[480px]:grid-cols-2">
        <ErrorField label={hotel ? "Room rate per night (NPR)" : "Unit price (NPR)"} problem={errors.unitPrice}>{(feedback) => <Input {...feedback} aria-describedby={["price-unit", feedback["aria-describedby"]].filter(Boolean).join(" ")} inputMode="decimal" maxLength={16}
          value={draft.unitPrice} className="h-11 font-normal" onChange={(event) => change("unitPrice", event.currentTarget.value)} />}</ErrorField>
        <ErrorField label="Additional charge (NPR)" problem={errors.charge}>{(feedback) => <Input {...feedback} inputMode="decimal" maxLength={16}
          value={draft.charge} className="h-11 font-normal" onChange={(event) => change("charge", event.currentTarget.value)} />}</ErrorField>
        {tourChoice("basis", "Tour price basis", tourPriceBases)}
        {tourChoice("feeType", "Mandatory fee type", tourFeeTypes)}
        {tourChoice("feeUnit", "Mandatory fee unit", tourFeeUnits)}
        {hotelChoice("feeType", "Additional charge type", hotelFeeTypes)}
        {hotelChoice("feeBasis", "Additional charge unit", chargeBases)}
        {hotelChoice("taxMode", "Mandatory tax treatment", hotelTaxModes)}
        {hotel?.taxMode === "Charged separately" && <>{hotelNumber("tax", "Mandatory tax amount (NPR)")}{hotelChoice("taxBasis", "Mandatory tax unit", chargeBases)}</>}
      </div>
      {!hotel && !tour && (draft.charge || draft.chargeLabel || errors.chargeLabel) && <div className="space-y-1">
        <ErrorField label="Charge description" problem={errors.chargeLabel}>{(feedback) => <Input {...feedback}
          value={draft.chargeLabel} maxLength={120} className="h-11 font-normal" onChange={(event) => change("chargeLabel", event.currentTarget.value)} />}</ErrorField>
        {comparisonEnabled && <p className="text-xs text-muted-foreground">Traveller-visible charges use approved labels, such as {comparisonTerms.chargeLabel.join(", ")}.</p>}
      </div>}
      <p className="text-label text-muted-foreground">Draft total. Review quotation to see the validated amount and expiry before submitting.</p>
      <QuotationTotals price={price} chargeLabel={draft.chargeLabel} tour={tour} hotel={hotel && price ? { ...hotel, nights: Number(draft.details.nights), rateMinor: moneyToMinor(draft.unitPrice)!, feeMinor: moneyToMinor(draft.charge) ?? 0, taxMinor: moneyToMinor(hotel.tax) ?? 0 } : undefined} />
    </section>
    <section className={sectionClass} aria-labelledby="offer-terms">
      <h2 id="offer-terms" className="text-card-title font-title">Inclusions and terms</h2>
      <div className="grid min-w-0 gap-3 min-[480px]:grid-cols-2">
        {textArea("inclusions", "Inclusions (optional)")}{textArea("exclusions", "Exclusions (optional)")}
      </div>
      {hotelChoice("cancellation", "Cancellation conditions", hotelCancellation)}
      {tourChoice("cancellation", "Cancellation conditions", tourCancellation)}
      {textArea("terms", hotel || tour ? "Other material conditions" : quotationConditionsLabel(category))}
      {(hotel || tour) && <p className="text-label text-muted-foreground">Leave “{tour ? tourStandardTerms : hotelStandardTerms}” for a routine offer. Additional material conditions go to staff for review.</p>}
      <Field label="Quotation validity"><Choice value={draft.validityHours} onChange={(event) => change("validityHours", event.currentTarget.value as QuotationDraft["validityHours"])}>
        {validityOptions.map((hours) => <option key={hours} value={hours}>{hours} hours</option>)}
      </Choice></Field>
      <p className="text-label text-muted-foreground">Validity starts at review and can end sooner if the opportunity closes. {comparisonEnabled ? "Use the approved fields to share your terms." : "Keep personal and contact details out of the offer."}</p>
    </section>
    <div className="flex flex-wrap items-center justify-between gap-2 p-4 sm:p-5">
      <p role="status" className="w-full text-xs text-muted-foreground md:w-auto">{pending ? "Saving changes…" : dirty ? "Unsaved changes" : "All changes saved"}</p>
      <div className="grid w-full gap-2 min-[430px]:flex min-[430px]:w-auto">
        <Button type="submit" name="intent" value="save" variant="outline" className="min-h-touch" disabled={pending || !hydrated}>Save draft</Button>
        <Button type="submit" name="intent" value="review" className="min-h-touch" disabled={pending || !hydrated}>Review quotation</Button>
      </div>
    </div>
  </form>;
}
