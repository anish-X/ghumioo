"use client";

import { useId, useState } from "react";
import { Check, MapPin } from "lucide-react";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { PickerButton, SearchInput, type SearchOption } from "./search-fields";

export interface DestinationOption extends SearchOption {
  region: string;
}

interface DestinationSelectorProps {
  options: readonly DestinationOption[];
  value: string;
  onChange: (id: string) => void;
  label?: string;
  placeholder?: string;
  compact?: boolean;
}

function DestinationOptions({ options, value, onChange }: DestinationSelectorProps) {
  const [query, setQuery] = useState("");
  const term = query.trim().toLocaleLowerCase();
  const matched = options.filter(({ label, region }) => `${label} ${region}`.toLocaleLowerCase().includes(term));
  const regions = new Map<string, DestinationOption[]>();
  for (const option of matched) {
    const entries = regions.get(option.region);
    if (entries) entries.push(option);
    else regions.set(option.region, [option]);
  }

  return (
    <div className="space-y-4">
      <SearchInput label="Find a destination" value={query} onChange={setQuery} placeholder="Search by city or region" />
      {matched.length === 0 ? (
        <p role="status" className="text-label text-muted-foreground">No matching destinations.</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {Array.from(regions, ([region, entries]) => (
            <div key={region} className="min-w-0 rounded-lg border p-2">
              <h3 className="px-2 pt-1 pb-1 text-label font-semibold">{region}</h3>
              <ul>
                {entries.map(({ id, label, disabled }) => (
                  <li key={id}>
                    <DialogClose asChild>
                      <Button type="button" variant="ghost" disabled={disabled} aria-pressed={id === value}
                        onClick={() => onChange(id)} className="h-auto min-h-touch w-full justify-start px-2 py-2 text-left text-label whitespace-normal">
                        <MapPin className="text-muted-foreground" aria-hidden />
                        <span className="flex-1">{label}</span>
                        {id === value && <Check className="text-primary" aria-hidden />}
                      </Button>
                    </DialogClose>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function DestinationSelector({
  options, value, onChange, label = "Destination", placeholder = "Choose destination", compact,
}: DestinationSelectorProps) {
  const id = useId();
  const selected = options.find((option) => option.id === value);

  return (
    <div className="grid min-w-0 content-start gap-2">
      <label id={`${id}-label`} htmlFor={id} className={compact ? "sr-only" : "field-label"}>{label}</label>
      <Dialog>
        <DialogTrigger asChild>
          <PickerButton id={id} labelId={`${id}-label`} value={selected?.label ?? placeholder}
            icon={compact ? <MapPin className="text-muted-foreground" aria-hidden /> : undefined}
            className={compact ? "h-touch rounded-pill px-3 text-(length:--text-label)" : undefined} />
        </DialogTrigger>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Choose destination</DialogTitle>
            <DialogDescription>Search for a city or browse by region.</DialogDescription>
          </DialogHeader>
          <DestinationOptions options={options} value={value} onChange={onChange} />
          {selected && (
            <DialogClose asChild>
              <Button type="button" variant="outline" className="justify-self-start" onClick={() => onChange("")}>
                Clear destination
              </Button>
            </DialogClose>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
