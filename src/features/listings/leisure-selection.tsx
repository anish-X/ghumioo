"use client";

import { useRef, useState } from "react";
import { format, parseISO } from "date-fns";
import { DateSelector } from "@/components/search/date-and-guest-selectors";
import { PriceDisplay } from "@/components/marketplace/listing-cards";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { dayPeriods, exampleTotal, leisureToday } from "@/features/catalogue/leisure/search";
import { LeisureSelectField } from "@/features/catalogue/leisure/search-form";
import { leisurePackage, leisurePreferenceHref, readLeisurePreference, takesAppointmentTime, validateLeisureSelection, type LeisurePreference } from "@/features/catalogue/leisure/selection";
import type { LeisureExample } from "@/features/catalogue/leisure/types";
import { formatNpr } from "@/lib/money";

function quantityOptions(minimum: number, maximum: number) {
  return Array.from({ length: maximum - minimum + 1 }, (_, index) => {
    const quantity = index + minimum;
    return <option key={quantity} value={quantity}>{quantity}</option>;
  });
}

export function LeisureSelection({ source, canonical, initial, adjusted }: {
  source: LeisureExample; canonical: string; initial: LeisurePreference; adjusted: string;
}) {
  const [preference, setPreference] = useState(initial);
  const [issue, setIssue] = useState("");
  const [notice, setNotice] = useState(adjusted);
  const [reviewOpen, setReviewOpen] = useState(false);
  const issueRef = useRef<HTMLParagraphElement>(null);
  const pool = source.kind === "pool";
  const appointment = takesAppointmentTime(source);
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

  function openReview(open: boolean) {
    if (!open) {
      setReviewOpen(false);
      return;
    }
    const error = validateLeisureSelection(source, preference);
    if (error) {
      setIssue(error);
      requestAnimationFrame(() => issueRef.current?.focus());
      return;
    }
    setReviewOpen(true);
  }

  return (
    <section aria-labelledby="leisure-options" className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_19rem] lg:gap-6">
      <div className="min-w-0 space-y-4 rounded-xl border p-4 sm:p-5">
        <h2 id="leisure-options" className="text-section font-title">{pool ? "Admission options" : "Treatment and session options"}</h2>
        <fieldset className="min-w-0">
          <legend className="sr-only">{pool ? "Select an admission pass" : "Select a service package"}</legend>
          <label className="flex min-h-touch items-start gap-3 rounded-lg border border-primary bg-secondary p-3 text-secondary-foreground">
            <input type="radio" name="leisure-package" value={option.id} checked={preference.packageId === option.id}
              onChange={() => update({ packageId: option.id })} className="mt-1 size-4 shrink-0 accent-primary" />
            <span className="min-w-0 space-y-1">
              <span className="block text-label font-semibold">{option.label}</span>
              <span className="block text-label">{pool ? source.terms : source.inclusions}</span>
            </span>
          </label>
        </fieldset>
        {notice && <p role="status" className="rounded-lg border bg-muted p-3 text-label">{notice}</p>}
        <div className="grid gap-3 sm:grid-cols-2">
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
              <input type="time" name="time" autoComplete="off" className="form-control h-search w-full min-w-0"
                value={preference.time} onChange={(event) => update({ time: event.target.value, period: "" })} />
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
      </div>
      <aside aria-label="Example price summary" className="space-y-3 rounded-xl border bg-card p-4 lg:sticky lg:top-6">
        <h3 className="text-card-title font-title">Example price</h3>
        <div className="grid gap-1">
          <PriceDisplay amountMinor={source.amountMinor} unit={unit} />
          {childAmount !== undefined && <PriceDisplay amountMinor={childAmount} unit="child admission" />}
        </div>
        <p className="text-meta text-muted-foreground">{confirmation}</p>
        <Dialog open={reviewOpen} onOpenChange={openReview}>
          <div className="fixed inset-x-0 bottom-0 z-(--layer-sticky) flex items-center justify-between gap-2 border-t bg-card px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:static lg:grid lg:p-0 lg:pt-3">
            <div aria-live="polite">
              <p className="text-meta text-muted-foreground">Example total</p>
              <strong className="text-body tabular-nums">{formatNpr(total)}</strong>
            </div>
            <DialogTrigger asChild>
              <Button type="button" className="min-h-touch shrink-0">Review example {pool ? "admission" : "session"}</Button>
            </DialogTrigger>
          </div>
          <DialogContent className="overscroll-contain">
            <DialogHeader className="pr-7">
              <DialogTitle>Review your example {pool ? "admission" : "session"}</DialogTitle>
              <DialogDescription>{confirmation}</DialogDescription>
            </DialogHeader>
            <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] gap-2 text-label">
              <dt>{pool ? "Pool experience" : "Service"}</dt><dd>{source.title}</dd>
              <dt>Option</dt><dd>{option.label}</dd>
              {!pool && <><dt>Session duration</dt><dd>{source.duration} minutes</dd></>}
              <dt>{dateLabel}</dt><dd>{preference.date ? format(parseISO(preference.date), "d MMM yyyy") : ""}</dd>
              <dt>{preference.time ? "Preferred appointment time" : periodLabel}</dt><dd>{sessionText}</dd>
              <dt>{pool ? "Adult admissions" : "Participants"}</dt>
              <dd>{preference.adults} × {formatNpr(source.amountMinor)}</dd>
              {childAmount !== undefined && preference.children > 0 && (
                <><dt>Child admissions</dt><dd>{preference.children} × {formatNpr(childAmount)}</dd></>
              )}
              <dt className="font-semibold">Example total</dt><dd className="font-semibold">{formatNpr(total)}</dd>
            </dl>
            <p className="border-t pt-3 text-label text-muted-foreground">{source.terms}</p>
            <DialogClose asChild><Button variant="outline" className="justify-self-end">Done</Button></DialogClose>
          </DialogContent>
        </Dialog>
      </aside>
    </section>
  );
}
