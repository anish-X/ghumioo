"use client";

import { useState, useTransition, type FormEvent } from "react";
import { MutationForm } from "@/components/accounts/mutation-form";
import { useWizardFocus, WizardActions, WizardProgress, type WizardFeedback } from "@/components/authenticated/wizard";
import { Button } from "@/components/ui/button";
import type { CategoryId } from "@/config/categories";
import { applicationSchema, applicationSteps, applicationStepIssue, type ApplicationDraft, type ServiceProfile } from "@/features/supplier-onboarding/application";
import { applicantDecision, saveSupplierApplication } from "@/server/supplier-onboarding/actions";
import { BusinessFields, ContactFields, EvidenceFields, ScopeFields } from "./application-fields";
import { ApplicationSummary } from "./application-summary";

const stepIntroductions = [
  "Describe the business you represent and your role in it.",
  "Tell us how to reach the person responsible for this application.",
  "Choose your services and add a destination to each operating profile.",
  "Review the checks that apply to your chosen services.",
  "Check the details a reviewer will receive with your application.",
];

export function ApplicationEditor({ id, currentVersion, initial, submissionEnabled }: {
  id: string; currentVersion: number; initial: ApplicationDraft; submissionEnabled: boolean;
}) {
  const [draft, setDraft] = useState(initial);
  const [version, setVersion] = useState(currentVersion);
  const [step, setStep] = useState(initial.step);
  const [storedStep, setStoredStep] = useState(initial.step);
  const [furthest, setFurthest] = useState(initial.step);
  const [dirtyFields, setDirtyFields] = useState(false);
  const [removed] = useState(() => new Map<CategoryId, ServiceProfile>());
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<WizardFeedback>();
  const dirty = dirtyFields || step !== storedStep;
  const { heading, error } = useWizardFocus(step, dirty, feedback);
  const issues = applicationSteps.map((_, index) => applicationStepIssue(draft, index));

  function move(target: number) {
    setFeedback(undefined);
    setStep(target);
  }

  function update(fields: Partial<ApplicationDraft>) {
    setDirtyFields(true);
    setDraft((current) => ({ ...current, ...fields }));
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const forward = step < applicationSteps.length - 1 && (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") !== "save";
    const target = forward ? Math.min(step + 1, applicationSteps.length - 1) : step;
    const validation = applicationSchema.safeParse({ ...draft, step: target });
    const issue = validation.success ? (forward ? applicationStepIssue(validation.data, step) : undefined) : validation.error.issues[0]?.message;
    if (issue || !validation.success) {
      setFeedback({ text: issue ?? "Check the application fields.", error: true });
      return;
    }
    setFeedback(undefined);
    startTransition(async () => {
      try {
        const result = await saveSupplierApplication(id, version, validation.data);
        if (!result.application) {
          setFeedback({ text: result.error, error: true });
          return;
        }
        setVersion(result.application.version);
        setDraft(result.application.draft);
        setStoredStep(target);
        setFurthest(Math.max(furthest, target));
        setStep(target);
        setDirtyFields(false);
      } catch {
        setFeedback({ text: "The draft could not be saved. Check your connection and try again.", error: true });
      }
    });
  }

  const review = step === applicationSteps.length - 1;
  const incomplete = issues.flatMap((issue, index) => issue ? [{ issue, index }] : []);
  const ready = review && submissionEnabled && !dirty && !pending && !incomplete.length;
  return (
    <div className="max-w-3xl space-y-4">
      <WizardProgress steps={applicationSteps} current={step} completed={applicationSteps.map((_, index) => index < furthest && !issues[index])} move={move} pending={pending} />
      <header className="space-y-1">
        <h2 className="text-section-title font-title" tabIndex={-1} ref={heading}>{applicationSteps[step]}</h2>
        <p className="text-label text-muted-foreground">{stepIntroductions[step]}</p>
      </header>
      <form method="post" onSubmit={save} className="space-y-4" aria-busy={pending}>
        <fieldset disabled={pending} className="min-w-0">
          <legend className="sr-only">{applicationSteps[step]} fields</legend>
          {step === 0 && <BusinessFields draft={draft} update={update} />}
          {step === 1 && <ContactFields draft={draft} update={update} />}
          {step === 2 && <ScopeFields draft={draft} update={update} removed={removed} />}
          {step === 3 && <EvidenceFields draft={draft} update={update} />}
          {review && <div className="space-y-4">
            <ApplicationSummary draft={draft} edit={(target) => (
              <Button type="button" variant="link" size="sm" className="min-h-touch" onClick={() => move(target)}>
                Edit <span className="sr-only">{applicationSteps[target]}</span>
              </Button>
            )} />
            <section className="space-y-2 rounded-xl bg-muted p-4" aria-labelledby="supplier-submission">
              <h3 id="supplier-submission" className="text-card-title font-title">Before you submit</h3>
              <p className="text-label">Approval creates your supplier workspace. Business verification and commercial eligibility have their own decisions.</p>
              {!submissionEnabled && <p className="text-label font-semibold">Application submission is currently closed. Your draft stays private.</p>}
              {submissionEnabled && dirty && <p className="text-label">Save your latest changes before submitting.</p>}
              {!!incomplete.length && <ul className="list-disc space-y-1 pl-4 text-label">
                {incomplete.map(({ issue, index }) => <li key={index}>{issue}</li>)}
              </ul>}
            </section>
          </div>}
        </fieldset>
        <WizardActions step={step} final={review} pending={pending} dirty={dirty} feedback={feedback} errorRef={error}
          primaryAvailable={!ready} back={() => move(step - 1)} />
      </form>
      {ready && <MutationForm action={applicantDecision.bind(null, id, version, "submit")} label="Submit application" variant="default" />}
    </div>
  );
}
