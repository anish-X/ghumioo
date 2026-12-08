"use client";

import { useState } from "react";
import { ClipboardList } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Choice, Field, MultiSelect, TextField } from "@/components/authenticated/fields";
import { CategoryPicker, ServiceFields } from "@/components/authenticated/service-fields";
import { categories, isMobilityCategory, type CategoryId } from "@/config/categories";
import { destinations } from "@/config/destinations";
import { applicantRelationships, businessTypes, topicByTemplate, type ApplicationDraft, type ServiceProfile } from "@/features/supplier-onboarding/application";

type Update = (fields: Partial<ApplicationDraft>) => void;
type Fields = { draft: ApplicationDraft; update: Update };

export function BusinessFields({ draft, update }: Fields) {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Legal business name"><Input className="h-11" autoComplete="organization" value={draft.legalName} maxLength={100} onChange={(event) => update({ legalName: event.currentTarget.value })} /></Field>
        <Field label="Trading name (optional)"><Input className="h-11" value={draft.tradingName} maxLength={100} onChange={(event) => update({ tradingName: event.currentTarget.value })} /></Field>
        <Field label="Business type"><Choice value={draft.businessType} onChange={(event) => update({ businessType: event.currentTarget.value as ApplicationDraft["businessType"] })}>
          <option value="">Choose your business type</option>
          {businessTypes.map((type) => <option key={type}>{type}</option>)}
        </Choice></Field>
        <Field label="Your relationship to the business"><Choice value={draft.relationship} onChange={(event) => update({ relationship: event.currentTarget.value as ApplicationDraft["relationship"] })}>
          <option value="">Choose your relationship</option>
          {applicantRelationships.map((relationship) => <option key={relationship}>{relationship}</option>)}
        </Choice></Field>
      </div>
      {draft.businessType && <div className="space-y-1">
        <Field label="Business registration reference (if applicable)"><Input className="h-11" value={draft.registration} maxLength={120}
          aria-describedby="registration-help" onChange={(event) => update({ registration: event.currentTarget.value })} /></Field>
        <p className="text-label text-muted-foreground" id="registration-help">Enter a business reference if you have one. Leave out personal identification and financial details.</p>
      </div>}
      <TextField label="Business description" value={draft.description} limit={1200} change={(description) => update({ description })} />
    </div>
  );
}

export function ContactFields({ draft, update }: Fields) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <p className="text-label text-muted-foreground sm:col-span-2">Use the contact details your business wants us to use for this application. Your sign-in email is managed separately in Account security.</p>
      <Field label="Authorized contact person"><Input className="h-11" autoComplete="section-business name" value={draft.contactName} maxLength={100} onChange={(event) => update({ contactName: event.currentTarget.value })} /></Field>
      <Field label="Business email"><Input className="h-11" type="email" autoComplete="section-business email" value={draft.contactEmail} maxLength={254} onChange={(event) => update({ contactEmail: event.currentTarget.value })} /></Field>
      <Field label="Business phone"><Input className="h-11" type="tel" autoComplete="section-business tel" value={draft.phone} maxLength={26} onChange={(event) => update({ phone: event.currentTarget.value })} /></Field>
      <Field label="Website or business social link (optional)"><Input className="h-11" type="url" autoComplete="url" value={draft.website} maxLength={240} onChange={(event) => update({ website: event.currentTarget.value })} /></Field>
      <div className="sm:col-span-2"><TextField label="Business address" value={draft.address} limit={300} change={(address) => update({ address })} /></div>
    </div>
  );
}

export function ScopeFields({ draft, update, removed }: Fields & { removed: Map<CategoryId, ServiceProfile> }) {
  const [expanded, setExpanded] = useState<CategoryId | null>(draft.categories.at(-1) ?? null);
  function profileFor(category: CategoryId): ServiceProfile {
    return draft.profiles?.find((profile) => profile.category === category) ??
      { category, destinations: [], coverage: "", attributes: {} };
  }
  function edit(category: CategoryId, patch: Partial<ServiceProfile>) {
    const profiles = draft.categories.map((id) => id === category ? { ...profileFor(id), ...patch } : profileFor(id));
    update({ profiles });
  }
  function toggle(category: CategoryId) {
    const exists = draft.categories.includes(category);
    if (exists) removed.set(category, profileFor(category));
    const selected = exists ? draft.categories.filter((id) => id !== category) : [...draft.categories, category];
    const profiles = selected.map((id) => removed.get(id) && id === category ? removed.get(id)! : profileFor(id));
    if (!exists) setExpanded(category);
    update({ categories: selected, profiles, evidenceAcknowledged: false });
  }
  const hasLegacy = Boolean(draft.destinations.length || draft.coverage || draft.capability || draft.capacity);
  return (
    <div className="space-y-4">
      <CategoryPicker selected={draft.categories} toggle={toggle} />
      <section className="space-y-2 border-t pt-4" aria-labelledby="operating-profiles">
        <h3 id="operating-profiles" className="text-card-title font-title">Operating profiles</h3>
        {draft.categories.length > 0 && <p className="text-label text-muted-foreground">
          {draft.profiles?.filter(({ destinations }) => destinations.length > 0).length ?? 0} of {draft.categories.length} services have catalogue destinations.
        </p>}
        {draft.categories.length === 0 && <p className="text-label text-muted-foreground">Choose a service category to add its coverage and capacity.</p>}
        {draft.categories.map((id) => {
          const category = categories.find((item) => item.id === id)!;
          const profile = profileFor(id);
          const open = expanded === id;
          return <details key={id} open={open} className="min-w-0 rounded-xl border">
            <summary className="focus-ring min-h-12 cursor-pointer rounded-xl px-3 py-3 text-label font-semibold"
              onClick={(event) => { event.preventDefault(); setExpanded(open ? null : id); }}>
              <span className="ml-1">{category.name}</span>
              <span className={`ml-2 font-normal ${profile.destinations.length ? "text-success" : "text-muted-foreground"}`}>
                {profile.destinations.length ? `${profile.destinations.length} ${profile.destinations.length === 1 ? "destination" : "destinations"}` : profile.coverage ? "Manual review" : "Add coverage"}
              </span>
            </summary>
            {open && <div className="space-y-4 border-t p-3 sm:p-4">
              <MultiSelect label="Served destinations" options={destinations} selected={profile.destinations} change={(destinations) => edit(id, { destinations })} />
              <p className="text-xs text-muted-foreground">Use catalogue destinations for matching. Describe other areas for manual review.</p>
              <TextField label={isMobilityCategory(category) ? "Additional service areas or routes (optional)" : "Additional service areas (optional)"}
                value={profile.coverage} change={(coverage) => edit(id, { coverage })} />
              <div className="space-y-2 border-t pt-3">
                <p className="text-label font-semibold">Operating details (optional)</p>
                <ServiceFields category={id} audience="supplier" value={profile.attributes} change={(attributes) => edit(id, { attributes })} />
              </div>
            </div>}
          </details>;
        })}
      </section>
      <TextField label="Operational capabilities (optional)" value={draft.capability} limit={800} change={(capability) => update({ capability })} />
      {hasLegacy && (draft.destinations.length > 0 || draft.coverage || draft.capacity !== null) && <details className="rounded-xl border px-3">
        <summary className="focus-ring min-h-11 cursor-pointer py-3 text-label font-semibold">Previously saved shared scope</summary>
        <div className="space-y-3 border-t py-3">
          <p className="text-label text-muted-foreground">These details were saved across the business. Use the operating profiles to assign coverage and capacity to each service.</p>
          <MultiSelect label="Shared destinations" options={destinations} selected={draft.destinations} change={(destinations) => update({ destinations })} />
          <TextField label="Additional service areas" value={draft.coverage} limit={500} change={(coverage) => update({ coverage })} />
          <Field label="Previously declared capacity"><Input className="h-11" type="number" min={1} max={100000} value={draft.capacity ?? ""}
            onChange={(event) => update({ capacity: event.currentTarget.value ? Number(event.currentTarget.value) : null })} /></Field>
        </div>
      </details>}
    </div>
  );
}

export function EvidenceFields({ draft, update }: Fields) {
  const chosen = categories.filter(({ id }) => draft.categories.includes(id));
  return (
    <div className="space-y-4">
      <ol className="grid gap-2 rounded-xl bg-muted p-3 text-label sm:grid-cols-3">
        <li><strong>Application review</strong><p className="text-muted-foreground">We assess your business details and requested service scope.</p></li>
        <li><strong>Verification</strong><p className="text-muted-foreground">Evidence requirements depend on the approved policy and your services.</p></li>
        <li><strong>Commercial eligibility</strong><p className="text-muted-foreground">Activation requires a separate decision after verification.</p></li>
      </ol>
      <p className="text-label text-muted-foreground">Use this checklist to prepare. Document upload will be available after the evidence policy is approved.</p>
      {chosen.length ? <dl className="divide-y rounded-xl border px-4">
        {chosen.map(({ id, name, template }) => <div className="space-y-1 py-3" key={id}>
          <dt className="flex items-center gap-2 text-label font-semibold"><ClipboardList className="size-4" aria-hidden />{name}</dt><dd className="text-label text-muted-foreground">{topicByTemplate[template]}</dd>
        </div>)}
      </dl> : <p className="text-label text-muted-foreground">Choose service categories to see the relevant review topics.</p>}
      <label className="flex min-h-touch items-center gap-2 text-label font-semibold">
        <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={draft.evidenceAcknowledged}
          onChange={(event) => update({ evidenceAcknowledged: event.currentTarget.checked })} />
        I have reviewed the verification guidance.
      </label>
    </div>
  );
}
