import { Quantity } from "@/components/authenticated/fields";
import { Input } from "@/components/ui/input";
import type { RequestDraft, ServiceDraft } from "@/features/travel-requests/draft";
import { maxTravellers } from "@/features/travel-requests/planning";
import type { ServiceSchedule } from "@/features/travel-requests/service-schedule";
import { Field } from "./draft-fields";

export function ServiceScheduleFields({ service, draft, today, change }: {
  service: ServiceDraft;
  draft: RequestDraft;
  today: string;
  change: (schedule: ServiceSchedule | undefined) => void;
}) {
  const { category } = service;
  const schedule = service.schedule ?? {};
  const { dates, party, hours } = schedule;
  const hotel = category === "hotels-stays";
  const tour = category === "tours-experiences";
  const update = (patch: Partial<ServiceSchedule>) => {
    const next = { ...schedule, ...patch };
    change(next.dates || next.party || next.hours ? next : undefined);
  };

  return <fieldset className="min-w-0 space-y-3 rounded-lg border p-3">
    <legend className="px-1 text-label font-semibold">Dates and participants</legend>
    <p className="text-label text-muted-foreground">{dates ? "This service uses its own schedule." : "This service follows the dates in Trip details."} {party ? "It has its own party size." : "It uses the trip party."}</p>
    <Field label="Service dates">
      <select className="form-control h-11" value={dates?.mode ?? ""} onChange={event => {
        const mode = event.currentTarget.value;
        update({ dates: mode === "exact" ? { mode, start: "", end: "" }
          : mode === "flexible" ? { mode, durationDays: hotel ? 2 : 1 } : undefined });
      }}>
        <option value="">Use trip dates</option>
        <option value="exact">Set specific dates</option>
        <option value="flexible">Set a flexible duration</option>
      </select>
    </Field>
    {dates?.mode === "exact" && <div className="grid gap-2 sm:grid-cols-2">
      <Field label={hotel ? "Check-in date" : "Service start date"}>
        <Input type="date" min={today} value={dates.start} onChange={event => update({ dates: { ...dates, start: event.currentTarget.value } })} />
      </Field>
      {!tour && <Field label={hotel ? "Check-out date" : "Service end date (optional)"}>
        <Input type="date" min={dates.start || today} value={dates.end} onChange={event => update({ dates: { ...dates, end: event.currentTarget.value } })} />
      </Field>}
      {!hotel && <Field label={tour ? "Meeting time (optional)" : "Pickup time (optional)"}>
        <Input type="time" value={dates.time ?? ""} onChange={event => update({ dates: { ...dates, time: event.currentTarget.value } })} />
      </Field>}
    </div>}
    {dates?.mode === "flexible" && <Quantity label="Service duration (days)" minimum={hotel ? 2 : 1} maximum={365}
      value={dates.durationDays} change={durationDays => update({ dates: { ...dates, durationDays } })} />}
    {tour && <Field label="Requested tour duration in hours (optional)">
      <Input type="number" min={1} max={12} value={hours ?? ""} onChange={event => update({ hours: Number(event.currentTarget.value) || undefined })} />
    </Field>}
    <label className="flex min-h-11 items-center gap-2 text-label">
      <input type="checkbox" checked={Boolean(party)} onChange={event => update({ party: event.currentTarget.checked
        ? { adults: draft.adults, children: draft.children } : undefined })} />
      Set a different party for this service
    </label>
    {party && <div className="grid gap-2 sm:grid-cols-2">
      <Quantity label="Service adults" minimum={1} maximum={maxTravellers - party.children} value={party.adults}
        change={adults => update({ party: { ...party, adults } })} />
      <Quantity label="Service children" maximum={maxTravellers - party.adults} value={party.children}
        change={children => update({ party: { ...party, children } })} />
    </div>}
    <p className="text-meta text-muted-foreground">Times are in Nepal time. Providers receive the schedule and party for this service.</p>
  </fieldset>;
}
