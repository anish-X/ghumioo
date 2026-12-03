"use client";

import { CalendarDays, Minus, Plus } from "lucide-react";
import type { DateRange } from "react-day-picker";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { SearchPicker } from "./search-fields";

const dateLabel = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

interface DateSelectorProps {
  value?: Date;
  onChange: (date: Date | undefined) => void;
  label?: string;
  earliest?: Date;
  compact?: boolean;
}

export function DateSelector({ value, onChange, label = "Travel date", earliest, compact }: DateSelectorProps) {
  return (
    <SearchPicker label={label} value={value ? dateLabel.format(value) : "Select date"}
      className={compact ? "w-88 max-w-[calc(100vw-1.5rem)]" : "w-88"}
      compact={compact} icon={compact ? <CalendarDays className="text-muted-foreground" aria-hidden /> : undefined}>
      <Calendar mode="single" selected={value} onSelect={onChange} defaultMonth={value ?? earliest}
        disabled={earliest ? { before: earliest } : undefined} className="mx-auto p-0" />
      {value && <Button type="button" variant="ghost" size="sm" onClick={() => onChange(undefined)}>Clear date</Button>}
    </SearchPicker>
  );
}

interface DateRangeSelectorProps {
  value?: DateRange;
  onChange: (range: DateRange | undefined) => void;
  label?: string;
  earliest?: Date;
  minDays?: number;
}

export function DateRangeSelector({ value, onChange, label = "Check-in and check-out", earliest, minDays = 1 }: DateRangeSelectorProps) {
  const summary = value?.from && value.to
    ? dateLabel.formatRange(value.from, value.to)
    : value?.from ? `From ${dateLabel.format(value.from)}` : "Select date range";

  return (
    <SearchPicker label={label} value={summary} className="w-88">
      <Calendar mode="range" selected={value} onSelect={onChange} defaultMonth={value?.from ?? earliest}
        min={minDays} disabled={earliest ? { before: earliest } : undefined} className="mx-auto p-0" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-meta text-muted-foreground" aria-live="polite">{summary}</p>
        {value?.from && <Button type="button" variant="ghost" size="sm" onClick={() => onChange(undefined)}>Clear dates</Button>}
      </div>
    </SearchPicker>
  );
}

export interface GuestSelection {
  adults: number;
  children: number;
  rooms?: number;
}

interface CounterProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  minimum: number;
  maximum: number;
}

function Counter({ label, value, onChange, minimum, maximum }: CounterProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-label font-semibold">{label}</span>
      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" size="icon-sm" aria-label={`Remove one from ${label.toLowerCase()}`}
          onClick={() => onChange(Math.max(minimum, value - 1))} disabled={value <= minimum}><Minus aria-hidden /></Button>
        <output className="min-w-6 text-center text-body tabular-nums" aria-label={label}>{value}</output>
        <Button type="button" variant="outline" size="icon-sm" aria-label={`Add one to ${label.toLowerCase()}`}
          onClick={() => onChange(Math.min(maximum, value + 1))} disabled={value >= maximum}><Plus aria-hidden /></Button>
      </div>
    </div>
  );
}

interface GuestSelectorProps {
  value: GuestSelection;
  onChange: (guests: GuestSelection) => void;
  maxGuests?: number;
  maxRooms?: number;
}

export function GuestSelector({ value, onChange, maxGuests = 16, maxRooms = 8 }: GuestSelectorProps) {
  const total = value.adults + value.children;
  const roomLabel = value.rooms === undefined ? "" : ` · ${value.rooms} ${value.rooms === 1 ? "room" : "rooms"}`;

  return (
    <SearchPicker label={value.rooms === undefined ? "Guests" : "Guests and rooms"}
      value={`${total} ${total === 1 ? "guest" : "guests"}${roomLabel}`}>
      <Counter label="Adults" value={value.adults} minimum={1} maximum={maxGuests - value.children}
        onChange={(adults) => onChange({ ...value, adults })} />
      <Counter label="Children" value={value.children} minimum={0} maximum={maxGuests - value.adults}
        onChange={(children) => onChange({ ...value, children })} />
      {value.rooms !== undefined && (
        <Counter label="Rooms" value={value.rooms} minimum={1} maximum={maxRooms} onChange={(rooms) => onChange({ ...value, rooms })} />
      )}
    </SearchPicker>
  );
}
