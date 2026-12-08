"use client";

import { useState } from "react";
import { BedDouble, Bus, CarFront, Check, Footprints, Mountain, Sparkles, Ticket, Waves } from "lucide-react";
import { categories, categoryGroups, type CategoryId } from "@/config/categories";
import { findMarketplaceCategories } from "@/config/marketplace-navigation";
import { serviceFields, type ServiceAttributes } from "@/features/service-scope/contract";
import { Input } from "@/components/ui/input";
import { Choice, Field, SearchField, SelectionChip } from "./fields";

const icons = { stay: BedDouble, experience: Footprints, ticket: Ticket, appointment: Sparkles, rental: CarFront, transfer: CarFront, "group-transport": Bus };

export function CategoryPicker({ selected, toggle, available }: { selected: readonly CategoryId[]; toggle: (id: CategoryId) => void; available?: readonly CategoryId[] }) {
  const [query, setQuery] = useState("");
  const matches = (query.trim() ? findMarketplaceCategories(query) : categories).filter(({id}) => !available || available.includes(id));
  return <section aria-label="Service categories" className="space-y-3">
    <div className="max-w-sm"><SearchField label="Search service categories" placeholder="Hotels, transport, tours…" value={query} change={setQuery} /></div>
    {categoryGroups.map((group) => {
      const items = matches.filter((category) => category.group === group.id);
      if (!items.length) return null;
      return <div key={group.id} className="space-y-1.5">
        <p className="text-xs font-semibold text-muted-foreground">{group.label}</p>
        <div className="grid grid-cols-2 gap-1.5 md:grid-cols-3">
          {items.map(({ id, name, template }) => {
            const Icon = id === "adventure" ? Mountain : id === "swimming-pools" ? Waves : icons[template];
            const active = selected.includes(id);
            return <button key={id} type="button" aria-pressed={active} onClick={() => toggle(id)}
              className={`focus-ring flex min-h-11 min-w-0 items-center gap-1.5 rounded-lg border px-2 py-1.5 leading-tight text-left text-label font-semibold ${active ? "border-primary bg-secondary text-secondary-foreground ring-1 ring-inset ring-primary/45" : "bg-background hover:border-input hover:bg-muted"}`}>
              <Icon aria-hidden className="size-4 shrink-0" /><span className="min-w-0 flex-1 wrap-anywhere">{name}</span>
              {active && <Check aria-hidden className="size-4 shrink-0" />}
            </button>;
          })}
        </div>
      </div>;
    })}
    {!matches.length && <p className="text-label text-muted-foreground">No service categories match your search.</p>}
  </section>;
}

export function ServiceFields({ category, audience, value, change }: {
  category: CategoryId; audience: "request" | "supplier"; value: ServiceAttributes; change: (values: ServiceAttributes) => void;
}) {
  function set(key: string, next: ServiceAttributes[string] | undefined) {
    const attributes = { ...value };
    if (next === undefined) delete attributes[key];
    else attributes[key] = next;
    change(attributes);
  }

  return <div className="grid min-w-0 gap-3 sm:grid-cols-2">
    {serviceFields(category, audience).map((field) => {
      const current = value[field.key];
      if ("maximum" in field) return <Field key={field.key} label={field.label}>
        <Input className="h-11" type="number" min={1} max={field.maximum} value={typeof current === "number" ? current : ""}
          onChange={(event) => set(field.key, event.currentTarget.value ? Number(event.currentTarget.value) : undefined)} />
      </Field>;
      if (!field.multiple) return <Field key={field.key} label={field.label}>
        <Choice value={typeof current === "string" ? current : ""} onChange={(event) => set(field.key, event.currentTarget.value || undefined)}>
          <option value="">{audience === "supplier" ? "Choose if known" : "No preference"}</option>
          {field.options.map((option) => <option key={option}>{option}</option>)}
        </Choice>
      </Field>;
      const selected = Array.isArray(current) ? current : [];
      return <fieldset key={field.key} className="min-w-0 space-y-2 sm:col-span-2">
        <legend className="text-label font-semibold">{field.label}</legend>
        <div className="flex flex-wrap gap-1.5">{field.options.map((label) => <SelectionChip key={label} label={label}
          selected={selected.includes(label)} toggle={() => {
            const next = selected.includes(label) ? selected.filter((item) => item !== label) : [...selected, label];
            set(field.key, next.length ? next : undefined);
          }} />)}</div>
      </fieldset>;
    })}
  </div>;
}
