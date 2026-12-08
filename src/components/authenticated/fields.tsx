"use client";

import { Check, Minus, Plus, Search } from "lucide-react";
import { useId, useState, type ComponentProps, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block min-w-0 space-y-1.5 text-label font-semibold"><span>{label}</span>{children}</label>;
}

export function Choice({ children, ...props }: ComponentProps<"select">) {
  return <select {...props} className="form-control h-11 w-full font-normal">{children}</select>;
}

export function TextField({ label, value, change, limit = 240 }: { label: string; value: string; change: (value: string) => void; limit?: number }) {
  return <Field label={label}><textarea value={value} onChange={(event) => change(event.currentTarget.value)}
    maxLength={limit} rows={3} className="form-control min-h-20 w-full px-3 py-2 font-normal" /></Field>;
}

export function Quantity({ label, value, minimum = 0, maximum, change }: {
  label: string; value: number; minimum?: number; maximum: number; change: (value: number) => void;
}) {
  const id = useId();
  return <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2">
    <label htmlFor={id} className="text-label font-semibold">{label}</label>
    <div className="flex items-center gap-1">
      <Button type="button" size="icon-sm" variant="ghost" aria-label={`Decrease ${label.toLowerCase()}`}
        disabled={value <= minimum} onClick={() => change(value - 1)}><Minus aria-hidden /></Button>
      <Input id={id} type="number" min={minimum} max={maximum} className="h-11 w-15 px-1 text-center tabular-nums"
        value={value || (minimum > 0 ? "" : 0)} onChange={(event) => change(Number(event.currentTarget.value))} />
      <Button type="button" size="icon-sm" variant="ghost" aria-label={`Increase ${label.toLowerCase()}`}
        disabled={value >= maximum} onClick={() => change(Math.max(minimum, value + 1))}><Plus aria-hidden /></Button>
    </div>
  </div>;
}

export function Segmented<T extends string>({ label, options, value, change }: {
  label: string; options: readonly [T, string][]; value: T; change: (value: T) => void;
}) {
  const name = useId();
  return <fieldset className="min-w-0 space-y-2">
    <legend className="text-label font-semibold">{label}</legend>
    <div className="inline-flex max-w-full flex-wrap gap-1 rounded-lg bg-muted p-1">
      {options.map(([id, text]) => <label key={id} className="cursor-pointer">
        <input className="peer sr-only" type="radio" name={name} checked={value === id} onChange={() => change(id)} />
        <span className="flex min-h-11 items-center rounded-md border border-transparent px-3 text-label peer-checked:border-border peer-checked:bg-background peer-checked:font-semibold peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2">{text}</span>
      </label>)}
    </div>
  </fieldset>;
}

export function SelectionChip({ label, selected, toggle }: { label: string; selected: boolean; toggle: () => void }) {
  return <button type="button" aria-pressed={selected} onClick={toggle}
    className={`focus-ring flex min-h-11 max-w-full items-center gap-1.5 rounded-lg border px-3 text-left text-label ${selected ? "border-primary bg-secondary text-secondary-foreground" : "border-input hover:bg-muted"}`}>
    {selected && <Check className="size-4 shrink-0" aria-hidden />}{label}
  </button>;
}

export function MultiSelect<T extends string>({ label, options, selected, change }: {
  label: string; options: readonly { id: T; label: string }[]; selected: readonly T[]; change: (values: T[]) => void;
}) {
  const [query, setQuery] = useState("");
  const matches = options.filter((item) => item.label.toLowerCase().includes(query.trim().toLowerCase()) || selected.includes(item.id));
  return <fieldset className="min-w-0 space-y-2">
    <legend className="text-label font-semibold">{label}</legend>
    <Field label={`Search ${label.toLowerCase()}`}>
      <Input type="search" className="h-11" value={query} onChange={(event) => setQuery(event.currentTarget.value)} />
    </Field>
    <div className="flex flex-wrap gap-1.5">
      {matches.map(({ id, label }) => <SelectionChip key={id} label={label} selected={selected.includes(id)} toggle={() =>
        change(selected.includes(id) ? selected.filter((value) => value !== id) : [...selected, id])} />)}
      {!matches.length && <p className="text-label text-muted-foreground">No matches. Try another search.</p>}
    </div>
  </fieldset>;
}

export function SearchField({ label, value, change, placeholder }: {
  label: string; value: string; change: (value: string) => void; placeholder?: string;
}) {
  return <Field label={label}>
    <span className="relative block">
      <Search className="pointer-events-none absolute top-3.5 left-3 size-4 text-muted-foreground" aria-hidden />
      <Input className="h-11 pl-9" type="search" placeholder={placeholder} value={value} onChange={(event) => change(event.currentTarget.value)} />
    </span>
  </Field>;
}
