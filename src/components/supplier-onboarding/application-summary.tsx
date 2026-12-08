import type { ReactNode } from "react";
import { categories } from "@/config/categories";
import { destinations } from "@/config/destinations";
import { serviceFields } from "@/features/service-scope/contract";
import { applicationEvents, applicationSteps, type ApplicationDraft } from "@/features/supplier-onboarding/application";
import type { ApplicationSnapshot } from "@/server/supplier-onboarding/applications";

export const nepalDate = new Intl.DateTimeFormat("en-NP", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kathmandu" });

export function ScopeDescription({ scope }: { scope: Pick<ApplicationDraft, "categories" | "destinations" | "coverage" | "capability" | "capacity" | "profiles"> }) {
  const services = categories.filter(({ id }) => scope.categories.includes(id));
  const locations = destinations.filter(({ id }) => scope.destinations.includes(id)).map(({ label }) => label).join(", ");
  return <div className="space-y-3">
    {scope.profiles?.length ? <section className="space-y-2">
      <h4 className="text-label font-semibold">Category operating profiles</h4>
      <ul className="divide-y rounded-lg border px-3">
      {services.map(({ id, name }) => {
        const profile = scope.profiles?.find(({ category }) => category === id);
        const entries = profile ? serviceFields(id, "supplier").flatMap(({ key, label }) => {
          const value = profile.attributes[key];
          return value === undefined ? [] : [[label, Array.isArray(value) ? value.join(", ") : String(value)] as const];
        }) : [];
        const destinationsLabel = destinations.filter((item) => profile?.destinations.includes(item.id)).map(({ label }) => label).join(", ");
        return <li key={id} className="space-y-2 py-3">
          <p className="text-label font-semibold">{name}</p>
          <BusinessDetails entries={[["Catalogue destinations", destinationsLabel], ...(profile?.coverage ? [["Additional areas for review", profile.coverage] as const] : []), ...entries]} />
        </li>;
      })}
    </ul></section> : <BusinessDetails entries={[["Service categories", services.map(({ name }) => name).join(", ")]]} />}
    {(locations || scope.coverage || scope.capability || scope.capacity) && <section className="space-y-2 rounded-lg bg-muted/50 p-3">
      <h4 className="text-label font-semibold">Business-wide declarations</h4>
      {(locations || scope.coverage || scope.capacity) && <p className="text-xs text-muted-foreground">Previously saved coverage and capacity apply to the business as a whole.</p>}
      <BusinessDetails entries={[
      ...locations ? [["Previously saved shared destinations", locations] as const] : [],
      ...scope.coverage ? [["Previously saved shared coverage", scope.coverage] as const] : [],
      ...scope.capability ? [["Operational capabilities", scope.capability] as const] : [],
      ...scope.capacity ? [["Previously declared capacity", scope.capacity.toLocaleString("en-NP")] as const] : [],
    ]} /></section>}
    <p className="text-xs text-muted-foreground">Operating capacities are supplier declarations. Availability requires a separate confirmation.</p>
  </div>;
}

export function BusinessDetails({ entries, compact = false }: { entries: readonly (readonly [string, string | undefined])[]; compact?: boolean }) {
  return (
    <dl className={`grid ${compact ? "grid-cols-2 gap-x-3 gap-y-2" : "gap-x-5 gap-y-3 sm:grid-cols-2"}`}>
      {entries.map(([title, value]) => <div key={title} className="min-w-0">
        <dt className="text-label font-semibold">{title}</dt>
        <dd className="wrap-anywhere mt-1 text-label whitespace-pre-wrap text-muted-foreground">{value || "Not provided"}</dd>
      </div>)}
    </dl>
  );
}

export function ApplicationSummary({ draft, edit }: { draft: ApplicationDraft; edit?: (step: number) => ReactNode }) {
  const sections = [
    <BusinessDetails key="business" entries={[
      ["Legal business name", draft.legalName], ["Trading name", draft.tradingName], ["Business type", draft.businessType],
      ["Registration reference", draft.registration], ["Your relationship to the business", draft.relationship], ["Business description", draft.description],
    ]} />,
    <BusinessDetails key="contacts" entries={[
      ["Authorized contact person", draft.contactName], ["Business email", draft.contactEmail], ["Business phone", draft.phone],
      ["Website or business social link", draft.website], ["Business address", draft.address],
    ]} />,
    <ScopeDescription key="scope" scope={draft} />,
    <p key="evidence" className="text-label text-muted-foreground">{draft.evidenceAcknowledged ? "The applicant has reviewed the evidence guidance." : "Evidence guidance awaits acknowledgement."} Document upload is currently unavailable.</p>,
  ];
  return (
    <div className="divide-y rounded-xl border bg-card">
      {sections.map((section, step) => <section key={applicationSteps[step]} className="space-y-3 p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-card-title font-title">{applicationSteps[step]}</h3>{edit?.(step)}
        </div>
        {section}
      </section>)}
    </div>
  );
}

export function ApplicationTimeline({ history }: { history: ApplicationSnapshot["history"] }) {
  return (
    <section className="space-y-3" aria-labelledby="application-timeline">
      <h2 className="text-section-title font-title" id="application-timeline">Application history</h2>
      {!history.length ? <p className="text-label text-muted-foreground">Your application has no review activity yet.</p> : (
        <ol className="divide-y border-y">
          {history.map(({ version, action, feedback, occurredAt }) => (
            <li key={version} className="space-y-1 py-3">
              <h3 className="text-label font-semibold">{applicationEvents[action]}</h3>
              <time className="text-label text-muted-foreground" dateTime={occurredAt.toISOString()}>{nepalDate.format(occurredAt)} Nepal time</time>
              {feedback && <p className="wrap-anywhere whitespace-pre-wrap text-body">{feedback}</p>}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
