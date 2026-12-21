"use client";

import { useState, useSyncExternalStore, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { LockKeyhole } from "lucide-react";
import { MutationForm } from "@/components/accounts/mutation-form";
import { useWizardFocus, WizardActions, WizardProgress, type WizardFeedback } from "@/components/authenticated/wizard";
import { CategoryPicker } from "@/components/authenticated/service-fields";
import { consumerQuotationCategories, supportsConsumerQuotation } from "@/config/category-capabilities";
import { hostedToursConsentNotice, hostedToursSharingConsent, packageConsentNotice, replacementSharingConfirmation, serviceConsentNotice } from "@/features/opportunities/contract";
import { Button } from "@/components/ui/button";
import type { CategoryId } from "@/config/categories";
import { blankService, budgetIssue, draftSchema, essentialsIssue, itineraryIssue, placeValue, type RequestDraft, type ServiceDraft } from "@/features/travel-requests/draft";
import { serviceScheduleIssue } from "@/features/travel-requests/service-schedule";
import { requestsPath } from "@/features/travel-requests/planning";
import { changeRequestStatus, saveRequest, updateReplacement } from "@/server/travel-requests/actions";
import { BudgetStep, EssentialsStep, ItineraryStep, ServicesStep } from "./editor-steps";
import { ConfirmRequestChange } from "./confirm-change";
import { RequestSummary } from "./request-summary";

const subscribeToHydration = () => () => {};

const steps = ["Services", "Requirements", "Trip details", "Review and submit"];
const descriptions = [
  "Choose one service or combine several.",
  "Set the location and preferences for each service.",
  "Add dates, travellers and any private trip context.",
  "Check the request and see which details can be shared.",
];
const reviewStep = steps.length - 1;

export function RequestEditor({ id, initial, version, today, canSubmit, replacementBase, baseSharingWithdrawn = false, serviceMatching = false, sharesOnSubmit = false, hostedPilot = false }: {
  id: string; initial: RequestDraft; version: number; today: string; canSubmit: boolean; replacementBase?: number; serviceMatching?: boolean;
  sharesOnSubmit?: boolean; hostedPilot?: boolean; baseSharingWithdrawn?: boolean;
}) {
  const [draft, setDraft] = useState(() => ({ ...initial, services: initial.services.filter(line => supportsConsumerQuotation(line.category)) }));
  const [revision, setRevision] = useState(version);
  const [step, setStep] = useState(Math.min(initial.step, reviewStep));
  const [storedStep, setStoredStep] = useState(Math.min(initial.step, reviewStep));
  const [furthest, setFurthest] = useState(Math.min(initial.step, reviewStep));
  const [dirtyFields, setDirtyFields] = useState(() => initial.services.some(line => !supportsConsumerQuotation(line.category)));
  const [feedback, setFeedback] = useState<WizardFeedback>();
  const [pending, startTransition] = useTransition();
  const hydrated = useSyncExternalStore(subscribeToHydration, () => true, () => false);
  const busy = pending || !hydrated;
  const [removed] = useState(() => new Map<CategoryId, ServiceDraft>());
  const dirty = dirtyFields || step !== storedStep;
  const { heading, error } = useWizardFocus(step, dirty, feedback);
  const includesTours = draft.services.some(line => line.category === "tours-experiences");
  const startingLocationOptional = serviceMatching && !((sharesOnSubmit || hostedPilot) && includesTours);
  const issues = [draft.services.length ? undefined : "Add at least one requested service.",
    draft.services.map(({ category, schedule }) => schedule && serviceScheduleIssue(category,schedule,today)).find(Boolean),
    essentialsIssue(draft, startingLocationOptional) || itineraryIssue(draft) || budgetIssue(draft)];

  function move(target: number) {
    setFeedback(undefined);
    setStep(target);
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const forward = step < reviewStep && (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") !== "save";
    const target = forward ? Math.min(step + 1, reviewStep) : step;
    const anchor = draft.services.find(line => line.matchingLocation && placeValue(line.matchingLocation))?.matchingLocation;
    const destination = step === 1 && !placeValue(draft.destination) && anchor ? anchor : draft.destination;
    const validation = draftSchema.safeParse({ ...draft, destination, step: target });
    const message = validation.success
      ? (forward ? issues[step] : undefined)
      : validation.error.issues[0]?.message;
    if (!validation.success || message) {
      setFeedback({ text: message ?? "Check the travel request fields before saving.", error: true });
      return;
    }
    setFeedback(undefined);
    startTransition(async () => {
      try {
        const result = await saveRequest(id, revision, validation.data, replacementBase);
        if (result.error || !result.record) {
          setFeedback({ text: result.error ?? "We couldn’t save this draft.", error: true });
          return;
        }
        setDraft(result.record.draft);
        setRevision(result.record.revision);
        setStoredStep(target);
        setFurthest(Math.max(furthest, target));
        setStep(target);
        setDirtyFields(false);
      } catch {
        setFeedback({ text: "We couldn’t save this draft. Check your connection and try again.", error: true });
      }
    });
  }

  const update = (fields: Partial<RequestDraft>) => {
    setDirtyFields(true);
    setDraft(current => {
      const next = { ...current, ...fields };
      return { ...next, services: next.services.map(line => line.category === "tours-experiences"
        ? { ...line, quantity: (line.schedule?.party?.adults ?? next.adults) + (line.schedule?.party?.children ?? next.children) } : line) };
    });
  };
  function toggle(category: CategoryId) {
    if (!supportsConsumerQuotation(category)) return;
    const existing = draft.services.find(line => line.category === category);
    if (existing) removed.set(category, existing);
    update({ services: existing ? draft.services.filter(line => line.category !== category)
      : [...draft.services, removed.get(category) ?? blankService(category)] });
  }

  const review = step === reviewStep;
  const consentNotice = includesTours ? packageConsentNotice : serviceConsentNotice;
  const incomplete = issues.flatMap((issue, index) => issue ? [{ issue, index }] : []);
  const supported = !hostedPilot || includesTours;
  const ready = review && canSubmit && supported && !incomplete.length && !dirty && !busy;
  const sharingConfirmation = (hostedPilot || baseSharingWithdrawn) && <label className="flex min-h-11 items-start gap-2 text-label">
    <input type="checkbox" name={hostedPilot ? "sharingConsent" : "replacementSharingConfirmation"}
      value={hostedPilot ? hostedToursSharingConsent : replacementSharingConfirmation} required
      className="mt-1 size-4 shrink-0 accent-primary" />
    {hostedPilot ? hostedToursConsentNotice : sharesOnSubmit
      ? "I confirm fresh sharing consent for this replacement revision."
      : "I confirm this replacement. I can choose its sharing permissions after submission."}
  </label>;
  return (
    <div className="max-w-3xl space-y-4">
      <WizardProgress steps={steps} current={step} completed={steps.map((_, index) => index < furthest && !issues[index])} move={move} pending={busy} />
      <header className="space-y-1 rounded-xl border bg-muted/60 px-4 py-3 sm:px-5">
        <h2 ref={heading} tabIndex={-1} className="text-section-title font-title">{steps[step]}</h2>
        <p className="text-label text-muted-foreground">{descriptions[step]}</p>
      </header>
      <form method="post" onSubmit={save} className="space-y-4" aria-busy={busy}>
        <fieldset disabled={busy} className="min-w-0 rounded-xl border bg-card p-3.5 sm:p-5">
          <legend className="sr-only">{steps[step]} fields</legend>
          {step === 0 && <CategoryPicker selected={draft.services.map(line => line.category)} toggle={toggle} available={consumerQuotationCategories} />}
          {step === 1 && <ServicesStep draft={draft} update={update} serviceMatching={serviceMatching} today={today} />}
          {step === 2 && <div className="space-y-4">
            <EssentialsStep draft={draft} update={update} today={today} startingLocationOptional={startingLocationOptional} />
            {draft.services.some(line => line.category === "transport" || line.category === "bus-rentals") &&
              <details className="rounded-xl border p-4"><summary className="focus-ring min-h-11 cursor-pointer font-semibold">Optional route and itinerary details</summary>
                <ItineraryStep draft={draft} update={update} /></details>}
            <BudgetStep draft={draft} update={update} />
          </div>}
          {review && <div className="space-y-4">
            <RequestSummary draft={draft} edit={(index, label) => (
              <Button variant="link" size="sm" type="button" className="min-h-touch" onClick={() => move(index)}>Edit {label}</Button>
            )} />
            {!!incomplete.length && <section aria-labelledby="request-incomplete" className="rounded-xl border p-4">
              <h3 id="request-incomplete" className="text-card-title font-title">Before submitting</h3>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-label">
                {incomplete.map(({ issue, index }) => <li key={index}>{issue}</li>)}
              </ul>
            </section>}
            <section aria-labelledby="request-privacy" className="space-y-2 rounded-xl bg-muted p-4">
              <h3 id="request-privacy" className="flex items-center gap-2 text-card-title font-title"><LockKeyhole aria-hidden className="size-4" /> Privacy and submission</h3>
              <p className="text-label">{hostedPilot ? "This pilot takes nonbinding Tours inquiries for the complete itinerary."
                : sharesOnSubmit ? `By submitting and sharing this request, you agree to the following. ${consentNotice}` : "After submitting, you can consent to share the requested service, general location, dates, applicable pickup or meeting time, service party size and quantity with eligible travel providers. For hotels and tours, a service-specific adult and child count can be shared."}</p>
              <p className="text-label">Contacts, exact addresses, private notes and budgets stay private.{!hostedPilot && " Compare anonymous offers and shortlist any you like. Shortlisting carries no booking commitment."}</p>
              {!canSubmit && <p className="text-label font-semibold">Request submission is currently closed. You can save this plan for later.</p>}
              {canSubmit && !supported && <p className="text-label">Add Tours &amp; Experiences to submit to the pilot, or keep this plan as a private draft.</p>}
              {canSubmit && dirty && <p className="text-label">Save your latest changes before submitting.</p>}
            </section>
          </div>}
        </fieldset>
        <WizardActions step={step} final={review} pending={busy} dirty={dirty} feedback={feedback} errorRef={error}
          primaryAvailable={!ready} back={() => move(step - 1)}
          secondary={<Link className="focus-ring inline-flex min-h-11 items-center text-label font-semibold text-link" href={`${requestsPath}/${id}`}>View saved request</Link>} />
      </form>
      {ready && (replacementBase === undefined
        ? <MutationForm key={revision} action={(_state, form) => changeRequestStatus(id, revision, "submit", form)}
            label={hostedPilot ? "Submit pilot inquiry" : sharesOnSubmit ? "Submit and share quote request" : "Submit quote request"}
            variant="default">{sharingConfirmation}</MutationForm>
        : <ConfirmRequestChange key={revision} label={sharesOnSubmit ? "Submit and share replacement" : "Submit replacement"} confirm={sharesOnSubmit ? "Replace and share request" : "Replace submitted request"}
            description={baseSharingWithdrawn ? "Sharing was withdrawn for the submitted revision. Review and confirm the replacement to continue."
              : hostedPilot ? "Submitting replaces the current request and closes its previous sharing consent, offers and selections."
              : sharesOnSubmit ? "Submitting closes the previous revision’s supplier sharing, offers and selections, and gives fresh sharing consent for the new request." : "Submitting closes the previous revision’s supplier sharing, offers and selections. You can give fresh sharing consent from the new request."}
            formAction={updateReplacement.bind(null, id, { intent: "submit", base: replacementBase, draft: revision, baseSharingWithdrawn })}>{sharingConfirmation}</ConfirmRequestChange>)}
      {replacementBase !== undefined && <ConfirmRequestChange label="Discard replacement draft" confirm="Discard draft" destructive
        description="This closes your replacement draft and keeps the submitted request, its sharing and any current selections."
        action={updateReplacement.bind(null, id, { intent: "discard", base: replacementBase, draft: revision })} />}
    </div>
  );
}
