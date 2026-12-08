import Link from "next/link";
import { AccountField, MutationForm } from "@/components/accounts/mutation-form";
import { OpportunityTime, opportunityCategoryName } from "@/components/opportunities/details";
import { ConfirmRequestChange } from "@/components/travel-requests/confirm-change";
import { Button } from "@/components/ui/button";
import { CalendarDays, UsersRound } from "lucide-react";
import { formatTransportDate, transportClock } from "@/features/catalogue/transport/search";
import { choiceStatuses, confirmationSpan, tripReviewPath, type ChoiceStatus, type ChosenOffer, type ServiceDateRange } from "@/features/quotations/acceptance";
import { customerComparisonPath } from "@/features/quotations/customer-comparison";
import { quotationMoney } from "@/features/quotations/contract";
import { changeOfferChoice, respondAvailability } from "@/server/quotations/acceptance-actions";
import { CustomerQuotationDetails } from "./customer-comparison";
import { serviceContracts } from "@/features/service-scope/contract";
import { checkoutPath } from "@/features/checkout/contract";

export function TripSelectionStatus({ status }: { status: ChoiceStatus }) {
  const appearance = status === "accepted" || status === "ready" ? "bg-success-surface text-success"
    : status === "awaiting" ? "bg-warning-surface text-warning" : "bg-muted text-foreground";
  return <span className={`inline-block rounded-md px-2 py-1 text-label font-semibold ${appearance}`}>{choiceStatuses[status]}</span>;
}

export function selectionDates(dates: ServiceDateRange) {
  return dates.end === dates.start ? formatTransportDate(dates.start) : `${formatTransportDate(dates.start)} – ${formatTransportDate(dates.end)}`;
}

function ChoiceCard({ choice, request }: { choice: ChosenOffer; request: string }) {
  const { category, quotation, dates, scope, acceptedAt, historical, status } = choice;
  const dated = quotation.offer.availability.mode === "dated";
  const today = transportClock().date;
  const span = confirmationSpan(scope,quotation);
  return <article className="space-y-3 rounded-xl border bg-card p-4 sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div>
        <h3 className="text-card-title font-title">{opportunityCategoryName(category)}</h3>
        <p className="text-label text-muted-foreground">{quotation.label} · Version {quotation.version}</p>
      </div>
      <p className="text-lg font-bold tabular-nums">{quotationMoney(quotation.price.totalMinor)}</p>
    </div>
    <TripSelectionStatus status={status} />
    <dl className="space-y-2 border-t pt-3 text-label">
      <div className="flex items-start gap-2"><CalendarDays aria-hidden className="mt-0.5 size-4 shrink-0 text-link" />
        <dt className="sr-only">Service dates</dt>
        <dd>{dates ? selectionDates(dates) : "Dates to be confirmed"}{scope.schedule?.time ? ` · ${scope.schedule.time} Nepal time` : ""}</dd>
      </div>
      <div className="flex items-start gap-2"><UsersRound aria-hidden className="mt-0.5 size-4 shrink-0 text-link" />
        <dt className="sr-only">Service party</dt>
        <dd>{scope.travellers} {scope.travellers === 1 ? "participant" : "participants"}{scope.schedule?.party
          ? ` · ${scope.schedule.party.adults} adults and ${scope.schedule.party.children} ${scope.schedule.party.children === 1 ? "child" : "children"}` : ""}</dd>
      </div>
      <div className="flex flex-wrap gap-x-2"><dt>{serviceContracts[category].unit} offered</dt><dd className="font-semibold">{quotation.price.quantity}</dd></div>
    </dl>
    {acceptedAt && <p className="text-label text-muted-foreground">Terms accepted <OpportunityTime date={acceptedAt} /></p>}
    <details className="rounded-lg border p-3">
      <summary className="focus-ring min-h-11 cursor-pointer py-2 text-label font-semibold">Service terms and itemized price</summary>
      <CustomerQuotationDetails category={category} quotation={quotation} />
    </details>
    {status === "chosen" && !dated && <MutationForm action={changeOfferChoice.bind(null,request,choice.id,"request_availability")} label="Request availability confirmation" variant="default">
      <p className="text-label">Ask the provider to confirm dates and the exact published terms before you accept.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <AccountField label="Proposed start date" name="start" type="date" min={today} />
        {span > 0 && <AccountField label="Proposed end date" name="end" type="date" min={today} />}
      </div>
    </MutationForm>}
    {status === "awaiting" && <p className="text-label text-muted-foreground">You can check here for the provider’s response.</p>}
    {status === "ready" && <ConfirmRequestChange label="Accept these terms" confirm="Accept exact terms"
      description="Save this version and its price for future payment. The demo creates no payment obligation, reservation or booking."
      action={changeOfferChoice.bind(null,request,choice.id,"accept")} />}
    {status === "accepted" && <p className="text-label">These exact terms are saved.</p>}
    {["expired","unavailable","superseded","declined","revision_required"].includes(status) &&
      <Link href={customerComparisonPath(request)} className="focus-ring inline-flex min-h-11 items-center text-label font-semibold text-link">Review current offers</Link>}
    {!historical && status !== "cancelled" && <ConfirmRequestChange label={acceptedAt ? "Cancel accepted selection" : "Remove chosen offer"} confirm="Confirm removal" destructive
      description={acceptedAt ? "This closes the selection and keeps its accepted terms in your history." : "Remove this choice from your trip review. Your private shortlist is separate."}
      action={changeOfferChoice.bind(null,request,choice.id,"cancel")} />}
  </article>;
}

export function TripReview({ request, choices, services, destination, checkout }: {
  request: string; choices: ChosenOffer[]; services: number; destination: string; checkout?: {ready:boolean; history:boolean} | null;
}) {
  const current = choices.filter(choice => !choice.historical);
  const history = choices.filter(choice => choice.historical && choice.acceptedAt);
  const priced = current.filter(({status}) => ["chosen","awaiting","ready","accepted"].includes(status));
  const total = priced.reduce((sum, choice) => sum + choice.quotation.price.totalMinor,0);
  return <div className="space-y-4">
    <nav aria-label="Trip review navigation" className="flex flex-wrap gap-x-4 text-label font-semibold text-link">
      <Link className="focus-ring inline-flex min-h-11 items-center" href="/account/travel-requests">My travel requests</Link>
      <Link className="focus-ring inline-flex min-h-11 items-center" href={customerComparisonPath(request)}>Compare offers and shortlist</Link>
      {choices.some(item => item.acceptedAt) && <a className="focus-ring inline-flex min-h-11 items-center" href="#accepted">Accepted selections</a>}
    </nav>
    <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
      <section className="space-y-2 rounded-xl border bg-muted p-4 sm:p-5 xl:sticky xl:top-4" aria-label="Selected trip total">
        <h2 className="text-card-title font-title">{destination}</h2>
        <p className="text-label">{priced.length} of {services} requested services have a current choice.</p>
        <p className="border-t pt-2 font-semibold tabular-nums">{priced.length === services && services ? "Selected trip total" : "Partial trip total"} · {quotationMoney(total)}</p>
        <p className="text-label text-muted-foreground">Review or accept one service at a time. Acceptance saves the quoted terms without starting a payment, inventory hold or booking.</p>
        {checkout && (checkout.ready || checkout.history) && <Button asChild className="mt-1 min-h-touch">
          <Link href={checkoutPath(request)} prefetch={false}>{checkout.ready ? "Proceed to checkout" : "View payment orders"}</Link>
        </Button>}
        {checkout && !checkout.ready && !checkout.history && current.some(choice => choice.status === "accepted") &&
          <p className="text-label text-muted-foreground">No demo payment policy applies to the accepted services.</p>}
      </section>
      <section className="min-w-0 space-y-3" aria-labelledby="chosen-offers">
      <h2 id="chosen-offers" className="text-section-title font-title">Chosen offers</h2>
      {current.length ? current.map(choice => <ChoiceCard key={choice.id} choice={choice} request={request} />) :
        <p className="rounded-xl border p-4 text-label">Choose a current anonymous offer to review its terms here.</p>}
      </section>
    </div>
    {choices.some(item => item.acceptedAt) && <section className="space-y-3" aria-labelledby="accepted">
      <h2 id="accepted" className="text-section-title font-title">Accepted selections</h2>
      {current.filter(item => item.acceptedAt).map(item => <p key={item.id} className="text-label">
        {opportunityCategoryName(item.category)} · {item.quotation.label} · {choiceStatuses[item.status]}
      </p>)}
      {history.map(choice => <ChoiceCard key={choice.id} choice={choice} request={request} />)}
    </section>}
  </div>;
}

export function SupplierAvailability({ organization, opportunity, items }: {
  organization: string; opportunity: string; items: Array<{id:string; version:number; dates:ServiceDateRange | null; status:ChosenOffer["status"]}>;
}) {
  if (!items.length) return null;
  return <section className="space-y-3 rounded-xl border bg-card p-4" aria-labelledby="availability-requests">
    <h2 id="availability-requests" className="text-card-title font-title">Availability and selections</h2>
    {items.map(({id,version,dates,status}) => <div key={id} className="space-y-2 border-t pt-3">
      <p className="text-label">Quotation version {version}{dates ? ` · ${selectionDates(dates)}` : ""}</p>
      <p className="text-label font-semibold">{choiceStatuses[status]}</p>
      {status === "awaiting" && <div className="space-y-2">
        <p className="text-label text-muted-foreground">Confirm the exact requested dates and published terms. If price, dates or service terms change, submit a new quotation version.</p>
        <div className="flex flex-wrap gap-2">
          <MutationForm label="Confirm dates and terms" variant="default" action={respondAvailability.bind(null,organization,opportunity,id,"confirmed")} />
          <MutationForm label="Decline availability" action={respondAvailability.bind(null,organization,opportunity,id,"declined")} />
          <MutationForm label="Revised terms required" action={respondAvailability.bind(null,organization,opportunity,id,"revision_required")} />
        </div>
      </div>}
    </div>)}
  </section>;
}

export function TripReviewLink({ request, variant = "default" }: { request: string; variant?: "default" | "outline" }) {
  return <Button asChild variant={variant}><Link href={tripReviewPath(request)} prefetch={false}>Review your trip</Link></Button>;
}
