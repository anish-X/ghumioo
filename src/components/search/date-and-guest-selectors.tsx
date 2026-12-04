"use client";

import { useSyncExternalStore } from "react";
import { CalendarDays, Minus, Plus, Users } from "lucide-react";
import type { DateRange } from "react-day-picker";
import { Popover as PopoverPrimitive } from "radix-ui";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { SearchPicker } from "./search-fields";

const dateLabel = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
const dayAndMonth = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

interface DateSelectorProps {
  value?: Date;
  onChange: (date: Date | undefined) => void;
  label?: string;
  earliest?: Date;
  compact?: boolean;
  transport?: boolean;
  hideChevron?: boolean;
}

export function DateSelector({ value, onChange, label = "Travel date", earliest, compact, transport, hideChevron }: DateSelectorProps) {
  return (
    <SearchPicker label={label} value={value ? dateLabel.format(value) : "Select date"}
      className={compact ? "w-88 max-w-[calc(100vw-1.5rem)]" : transport ? "w-84" : "w-88"}
      compact={compact} transport={transport} hideChevron={hideChevron}
      icon={compact || transport ? <CalendarDays className="text-muted-foreground" aria-hidden /> : undefined}>
      <Calendar mode="single" selected={value} onSelect={onChange} defaultMonth={value ?? earliest}
        disabled={earliest ? { before: earliest } : undefined} className="mx-auto p-0" />
      {(value || transport) && (
        <div className={transport ? "flex items-center justify-between gap-2" : "contents"}>
          {value && <Button type="button" variant="ghost" size="sm" onClick={() => onChange(undefined)}>Clear date</Button>}
          {transport && <PopoverPrimitive.Close asChild><Button type="button" size="sm" className="ml-auto">Done</Button></PopoverPrimitive.Close>}
        </div>
      )}
    </SearchPicker>
  );
}

interface DateRangeSelectorProps {
  value?: DateRange;
  onChange: (range: DateRange | undefined) => void;
  label?: string;
  earliest?: Date;
  minDays?: number;
  accommodation?: boolean;
}

const wideCalendar = "(min-width: 768px)";

function subscribeToCalendarWidth(onChange: () => void) {
  const query = window.matchMedia(wideCalendar);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export function DateRangeSelector({ value, onChange, label = "Check-in and check-out", earliest, minDays = 1, accommodation }: DateRangeSelectorProps) {
  const wide = useSyncExternalStore(subscribeToCalendarWidth, () => window.matchMedia(wideCalendar).matches, () => false);
  let summary = "Select date range";
  if (value?.from) {
    const from = dateLabel.format(value.from);
    const rangeStart = value.to && value.from.getFullYear() === value.to.getFullYear() ? dayAndMonth.format(value.from) : from;
    summary = value.to
      ? `${rangeStart} – ${dateLabel.format(value.to)}`
      : `From ${from}`;
  }

  return (
    <SearchPicker label={label} value={summary} className={accommodation ? "w-max" : "w-88"}
      accommodation={accommodation} icon={accommodation ? <CalendarDays aria-hidden className="text-muted-foreground" /> : undefined}>
      <Calendar mode="range" numberOfMonths={accommodation && wide ? 2 : 1} resetOnSelect={accommodation}
        showOutsideDays={!accommodation} startMonth={accommodation ? earliest : undefined}
        today={accommodation ? earliest : undefined} selected={value} onSelect={onChange} defaultMonth={value?.from ?? earliest}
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
  accommodation?: boolean;
}

export function GuestSelector({ value, onChange, maxGuests = 16, maxRooms = 8, accommodation }: GuestSelectorProps) {
  const total = value.adults + value.children;
  const roomLabel = value.rooms === undefined ? "" : ` · ${value.rooms} ${value.rooms === 1 ? "room" : "rooms"}`;

  return (
    <SearchPicker label={value.rooms === undefined ? "Guests" : "Guests and rooms"} accommodation={accommodation}
      icon={accommodation ? <Users aria-hidden className="text-muted-foreground" /> : undefined}
      value={`${total} ${total === 1 ? "guest" : "guests"}${roomLabel}`}>
      <Counter label="Adults" value={value.adults} minimum={accommodation ? Math.min(value.adults, value.rooms ?? 1) : 1} maximum={maxGuests - value.children}
        onChange={(adults) => onChange({ ...value, adults })} />
      {(!accommodation || value.children > 0) && <Counter label="Children" value={value.children} minimum={0} maximum={accommodation ? value.children : maxGuests - value.adults}
        onChange={(children) => onChange({ ...value, children })} />}
      {value.rooms !== undefined && (
        <Counter label="Rooms" value={value.rooms} minimum={1} maximum={accommodation ? Math.min(maxRooms, value.adults) : maxRooms} onChange={(rooms) => onChange({ ...value, rooms })} />
      )}
      {accommodation && <p className="text-meta text-muted-foreground">Example rates cover adults. Add at least one adult for each room.</p>}
    </SearchPicker>
  );
}
