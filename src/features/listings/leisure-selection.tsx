"use client";

import { useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from "react";
import { format, parseISO } from "date-fns";
import { DateSelector } from "@/components/search/date-and-guest-selectors";
import { PriceDisplay } from "@/components/marketplace/listing-cards";
import { Button } from "@/components/ui/button";
import { CommercePrice, CommerceSummary, MobileCommerceAction, MobileRate } from "./commerce-summary";
import { DetailLayout } from "./detail-layout";
import { PackageOffer } from "./package-offer";
import { ReviewFields, ReviewTotal, SelectionReview, useSelectionReview } from "./selection-review";
import { dayPeriods, exampleTotal, leisureToday } from "@/features/catalogue/leisure/search";
import { LeisureSelectField } from "@/features/catalogue/leisure/search-form";
import { leisurePackage, leisurePreferenceHref, readLeisurePreference, takesAppointmentTime, validateLeisureSelection, type LeisurePreference } from "@/features/catalogue/leisure/selection";
import type { LeisureExample } from "@/features/catalogue/leisure/types";
import { formatNpr } from "@/lib/money";

const noSubscriptions = () => () => {};

function quantityOptions(minimum: number, maximum: number) {
  return Array.from({ length: maximum - minimum + 1 }, (_, index) => {
    const quantity = index + minimum;
    return <option key={quantity} value={quantity}>{quantity}</option>;
  });
}

export function LeisureSelection({ source, canonical, initial, adjusted, intro, children }: {
  source: LeisureExample; canonical: string; initial: LeisurePreference; adjusted: string; intro: ReactNode; children: ReactNode;
}) {
  const [preference, setPreference] = useState(initial);
  const [issue, setIssue] = useState("");
  const [notice, setNotice] = useState(adjusted);
  const review = useSelectionReview();
  const issueRef = useRef<HTMLParagraphElement>(null);
  const pool = source.kind === "pool";
  const appointment = takesAppointmentTime(source);
  const clientReady = useSyncExternalStore(noSubscriptions, () => true, () => false);
  const childAmount = pool ? source.childAmountMinor : undefined;
  const option = leisurePackage(source);
  const dateLabel = pool ? "Preferred visit date" : appointment ? "Preferred appointment date" : "Preferred session date";
  const periodLabel = pool ? "Preferred visit window" : appointment ? "Preferred appointment window" : "Preferred session window";
  const sessionText = preference.time ? `${preference.time} Nepal time`
    : dayPeriods.find(({ id }) => id === preference.period)?.label ?? "Any listed window";
  const total = exampleTotal(source, preference);
  const unit = pool ? "adult admission" : "participant";
  const confirmation = pool
    ? "Example only. The supplier must confirm price, admission and entry conditions."
    : "Example only. The supplier must confirm price, scheduling and service arrangements.";

  function update(change: Partial<LeisurePreference>) {
    const next = { ...preference, ...change };
    const href = leisurePreferenceHref(canonical, next);
    const raw = Object.fromEntries(new URL(href, window.location.origin).searchParams);
    const safe = readLeisurePreference(raw, source);
    setPreference(next);
    setIssue("");
    setNotice("");
    window.history.replaceState(null, "", `${leisurePreferenceHref(canonical, safe.preference)}${window.location.hash}`);
  }

  function openReview(event: MouseEvent<HTMLButtonElement>) {
    const error = validateLeisureSelection(source, preference);
    if (error) {
      setIssue(error);
      requestAnimationFrame(() => issueRef.current?.focus());
      return;
    }
    review.show(event);
  }

  const rate = { amountMinor: source.amountMinor, unit } as const;
  const offerTerms = pool
    ? childAmount === undefined ? "Adult admission only" : `${formatNpr(childAmount)} per child admission`
    : `${source.duration} minutes`;
  const ready = !validateLeisureSelection(source, preference);
  const party = preference.adults + preference.children > 1;
  const baseCharge = `${preference.adults} × ${formatNpr(source.amountMinor)} per ${unit}`;
  const childCharge = childAmount !== undefined && preference.children > 0
    ? `${preference.children} × ${formatNpr(childAmount)} per child admission` : undefined;
  const baseSubtotal = exampleTotal(source, { adults: preference.adults, children: 0 });
  const breakdown = pool ? <>
    <span className="block">{preference.adults} × {formatNpr(source.amountMinor)} <span>per adult admission</span> = {formatNpr(baseSubtotal)}</span>
    {childCharge && childAmount !== undefined && <span className="block">{preference.children} × {formatNpr(childAmount)} <span>per child admission</span> = {formatNpr(total - baseSubtotal)}</span>}
  </> : baseCharge;
  const actionLabel = ready ? `Review example ${pool ? "admission" : "session"}`
    : pool ? "Select admission" : "Select session";

  return (
    <>
      <DetailLayout summary={<CommerceSummary title="Example price summary" disclosure={confirmation}
        price={<>
          <CommercePrice rate={rate} total={ready ? total : undefined} calculation={breakdown} />
          {!ready && childAmount !== undefined && <PriceDisplay amountMinor={childAmount} unit="child admission" />}
          {!ready && party && <p className="text-label text-muted-foreground">Party estimate <strong>{formatNpr(total)}</strong></p>}
        </>}
        action={<Button type="button" className="h-touch w-full" onClick={openReview}>{actionLabel}</Button>} />}>
        {intro}
        <section id="leisure-options" data-slot="detail-selection" tabIndex={-1} aria-labelledby="leisure-options-title" className="space-y-4 border-t pt-5">
          <h2 id="leisure-options-title" className="text-section font-title">{pool ? "Admission options" : "Treatment and session options"}</h2>
          <PackageOffer name={option.label} terms={offerTerms} price={rate}
            details={<p>{pool ? source.terms : source.inclusions}</p>} />
          {notice && <p role="status" className="rounded-lg border bg-muted p-3 text-label">{notice}</p>}
          <div className="grid gap-3 rounded-xl bg-muted p-3 sm:grid-cols-2 sm:p-4">
            <DateSelector label={dateLabel} compact value={preference.date ? parseISO(preference.date) : undefined}
              earliest={parseISO(leisureToday())} onChange={(date) => update({
                date: date ? format(date, "yyyy-MM-dd") : "", ...(date ? {} : { time: "" }),
              })} />
            <LeisureSelectField label={periodLabel} value={preference.period}
              onChange={(value) => update({ period: dayPeriods.find(({ id }) => id === value)?.id ?? "", time: "" })}>
              <option value="">{preference.time ? "Exact time entered" : "Any listed window"}</option>
              {dayPeriods.filter(({ id }) => source.periods.includes(id)).map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
            </LeisureSelectField>
            {appointment && (
              <label className="grid min-w-0 gap-2 sm:max-w-72">
                <span className="field-label">Preferred appointment time (optional)</span>
                {/* Enable the native time field when React can persist edits to the URL. */}
                <input type="time" name="time" autoComplete="off" className="form-control h-touch w-full min-w-0"
                  disabled={!clientReady} value={preference.time}
                  onInput={(event) => update({ time: event.currentTarget.value, period: "" })} />
              </label>
            )}
            <p className="text-meta text-muted-foreground sm:col-span-2">
              {appointment ? "Use Nepal time. Enter an exact preference or choose a listed window. The supplier confirms appointment availability."
                : "Listed windows describe the example service. The supplier confirms the visit or session schedule."}
            </p>
            <LeisureSelectField label={pool ? "Adults" : "Participants"} value={String(preference.adults)}
              onChange={(value) => update({ adults: Number(value) })}>
              {quantityOptions(1, source.maxGuests - preference.children)}
            </LeisureSelectField>
            {childAmount !== undefined && (
              <LeisureSelectField label="Children" value={String(preference.children)} onChange={(value) => update({ children: Number(value) })}>
                {quantityOptions(0, source.maxGuests - preference.adults)}
              </LeisureSelectField>
            )}
          </div>
          <p className="text-meta text-muted-foreground">
            Example limit of {source.maxGuests} {pool ? "guests" : "participants"}.{pool && childAmount === undefined && " Adult admission only."}
          </p>
          {issue && <p ref={issueRef} role="alert" tabIndex={-1} className="field-error scroll-mb-28">{issue}</p>}
        </section>
        {children}
      </DetailLayout>
      <MobileCommerceAction label="Example price summary" complementary
        price={<MobileRate rate={rate} total={ready ? total : undefined} partyEstimate={party ? total : undefined} />}
        action={<Button type="button" size="sm" className="h-touch shrink-0" onClick={openReview}>{actionLabel}</Button>} />
      <SelectionReview review={review} ready={ready} title={`Review your example ${pool ? "admission" : "session"}`} disclosure={confirmation}>
        <ReviewFields fields={[
          [pool ? "Pool experience" : "Service", source.title], ["Option", option.label],
          ["Session duration", !pool && `${source.duration} minutes`],
          [dateLabel, preference.date ? format(parseISO(preference.date), "d MMM yyyy") : ""],
          [preference.time ? "Preferred appointment time" : periodLabel, sessionText],
          [pool ? "Adult admissions" : "Participants", baseCharge], ["Child admissions", childCharge],
        ]} />
        <ReviewTotal amount={total} />
        <p className="text-label text-muted-foreground">{source.terms}</p>
      </SelectionReview>
    </>
  );
}
