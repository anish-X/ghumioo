"use client";

import { MapPin } from "lucide-react";
import { useId, useState, type KeyboardEvent } from "react";
import { Input } from "@/components/ui/input";
import { planningDestinations } from "@/features/travel-requests/planning";
import { placeLabel, type DraftPlace } from "@/features/travel-requests/draft";

export { Choice, Field, TextField } from "@/components/authenticated/fields";

export function PlaceField({ label, value, change }: { label: string; value: DraftPlace; change: (value: DraftPlace) => void }) {
  const id = useId();
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(-1);
  const display = query ?? placeLabel(value);
  const term = (query ?? "").trim();
  const options = planningDestinations.filter((place) => place.label.toLowerCase().includes(term.toLowerCase())).map(({ id, label }) =>
    ({ label, value: { known: id, custom: "" } }));
  if (term && !options.some((option) => option.label.toLowerCase() === term.toLowerCase())) {
    options.push({ label: `Use “${term}” as a custom location`, value: { known: "", custom: term } });
  }
  const open = query !== null;

  function select(place: DraftPlace) {
    change(place);
    setActive(-1);
    setQuery(null);
  }

  function navigate(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape" && open) {
      event.preventDefault();
      setQuery(null);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) setQuery("");
      setActive((current) => event.key === "ArrowDown" ? Math.min(current + 1, options.length - 1) : Math.max(current - 1, 0));
    } else if (event.key === "Enter" && open) {
      event.preventDefault();
      const option = options[active] ?? (query ? options[0] : undefined);
      if (option) select(option.value);
    }
  }

  return <div className="relative min-w-0 space-y-1.5">
    <label htmlFor={id} className="block text-label font-semibold">{label}</label>
    <div className="relative">
      <MapPin aria-hidden className="pointer-events-none absolute top-3.5 left-3 size-4 text-muted-foreground" />
      <Input id={id} role="combobox" aria-autocomplete="list" aria-expanded={open}
        aria-controls={open ? `${id}-options` : undefined} aria-activedescendant={open && active >= 0 ? `${id}-option-${active}` : undefined}
        className="h-11 pl-9" placeholder="Search or enter a location" maxLength={100} autoComplete="off"
        value={open && !query && (value.known || value.custom) ? placeLabel(value) : display}
        onFocus={(event) => { event.currentTarget.select(); setActive(-1); setQuery(""); }}
        onClick={() => { if (!open) setQuery(""); }}
        onBlur={() => setQuery(null)}
        onKeyDown={navigate}
        onChange={(event) => {
          const next = event.currentTarget.value;
          setQuery(next);
          setActive(-1);
          if (!next) change({ known: "", custom: "" });
        }} />
    </div>
    {open && <ul id={`${id}-options`} role="listbox" aria-label={`${label} suggestions`}
      className="absolute inset-x-0 top-full z-20 max-h-60 overflow-y-auto overscroll-contain rounded-lg border bg-background p-1 shadow-sticky">
      {options.map(({ label: text, value: option }, index) => <li key={option.known || option.custom} id={`${id}-option-${index}`}
        role="option" aria-selected={active === index}
        ref={(element) => { if (active === index) element?.scrollIntoView({ block: "nearest" }); }}
        className={`flex min-h-11 cursor-pointer items-center rounded-md px-2 text-label wrap-anywhere ${active === index ? "bg-accent" : "hover:bg-muted"}`}
        onMouseDown={(event) => event.preventDefault()} onClick={() => select(option)}>{text}</li>)}
    </ul>}
  </div>;
}
