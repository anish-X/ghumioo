"use client";

import { useId, useState } from "react";
import { MapPin, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { marketplaceQueryLimit, normalizeMarketplaceQuery } from "@/config/marketplace-navigation";

export interface StaySuggestion {
  id: string;
  name: string;
  kind: "Destination" | "Property";
  keywords: string;
}

export function StayDestinationInput({ value, suggestions, onChange, onSelect }: {
  value: string; suggestions: readonly StaySuggestion[];
  onChange: (value: string) => void; onSelect: (option: StaySuggestion) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const words = normalizeMarketplaceQuery(value).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const options = suggestions.filter(({ name, keywords }) =>
    words.length ? words.every((word) => `${name} ${keywords}`.toLowerCase().includes(word)) : true,
  ).slice(0, 8);
  const current = open ? options[active] : undefined;

  function choose(option: StaySuggestion) {
    onSelect(option);
    setActive(-1);
    setOpen(false);
  }

  return (
    <div className="relative min-w-0 rounded-md bg-muted focus-within:ring-1 focus-within:ring-ring"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setOpen(false);
          setActive(-1);
        }
      }}>
      <label htmlFor={id} className="pointer-events-none absolute top-2 left-10 text-meta text-muted-foreground">Destination or property</label>
      <MapPin className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <Input id={id} name="q" role="combobox" type="text" aria-autocomplete="list"
        aria-expanded={open} aria-controls={open ? `${id}-list` : undefined}
        aria-activedescendant={current ? `${id}-option-${active}` : undefined}
        enterKeyHint="search" autoComplete="off" maxLength={marketplaceQueryLimit}
        placeholder="Where to?" value={value}
        className="h-14 w-full border-transparent bg-transparent pt-5 pr-11 pl-10 text-label font-semibold shadow-none focus-visible:ring-0"
        onFocus={() => setOpen(true)} onClick={() => setOpen(true)}
        onChange={(event) => { onChange(event.target.value); setActive(-1); setOpen(true); }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Escape" && open) {
            event.preventDefault();
            event.stopPropagation();
            setOpen(false);
            setActive(-1);
          } else if (event.key === "Enter" && current) {
            event.preventDefault();
            choose(current);
          } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            setOpen(true);
            const direction = event.key === "ArrowDown" ? 1 : -1;
            if (options.length) {
              const next = active < 0 ? (direction > 0 ? 0 : options.length - 1)
                : (active + direction + options.length) % options.length;
              setActive(next);
              document.getElementById(`${id}-option-${next}`)?.scrollIntoView({ block: "nearest" });
            }
          }
        }} />
      {value && <button type="button" aria-label="Clear destination or property"
        className="focus-ring absolute inset-y-1 right-0 grid w-touch place-items-center rounded-md text-muted-foreground hover:text-foreground"
        onClick={() => { onChange(""); setActive(-1); document.getElementById(id)?.focus(); setOpen(true); }}>
        <X className="size-4" aria-hidden />
      </button>}
      {open && (
        <div className="popup-surface absolute inset-x-0 top-full mt-2 max-h-64 min-w-0 overflow-y-auto p-1.5">
          <ul id={`${id}-list`} role="listbox" aria-label="Accommodation suggestions">
            {options.map((option, index) => (
              <li key={`${option.kind}-${option.id}`} id={`${id}-option-${index}`} role="option"
                aria-selected={active === index} onMouseDown={(event) => event.preventDefault()} onClick={() => choose(option)}
                className="flex min-h-touch cursor-pointer flex-wrap items-center justify-between gap-x-2 rounded-md px-2 py-1.5 text-label hover:bg-accent aria-selected:bg-accent">
                <span className="min-w-0 font-medium">{option.name}</span>
                <span className="text-meta text-muted-foreground">{option.kind}</span>
              </li>
            ))}
          </ul>
          {!options.length && <p role="status" className="px-2 py-2 text-meta text-muted-foreground">No suggestions. Search by keyword to see matching stays.</p>}
        </div>
      )}
    </div>
  );
}
