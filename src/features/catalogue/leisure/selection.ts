import { dayPeriods, leisureToday, validLeisureDate, type LeisureCriteria, type LeisureSearchParams } from "./search";
import type { DayPeriod, LeisureExample } from "./types";

export interface LeisurePreference {
  packageId: string;
  date: string;
  period: DayPeriod | "";
  time: string;
  adults: number;
  children: number;
}

const nepalTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kathmandu", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function leisurePackage(example: LeisureExample) {
  return example.kind === "pool"
    ? { id: `${example.id}-${example.access}`, label: example.access === "day-pass" ? "Day pass" : "Timed entry" }
    : { id: `${example.id}-${example.format}`, label: `${example.duration}-minute session` };
}

export function takesAppointmentTime(example: LeisureExample) {
  return example.kind === "wellness" && (example.format === "massage" || example.format === "ritual");
}

function timingError(example: LeisureExample, { date, period, time }: LeisurePreference, now: Date) {
  if (!validLeisureDate(date, now)) return "Choose a valid date from today onward in Nepal.";
  if (period && !example.periods.includes(period)) return "Choose a preference listed for this option.";
  if (!time) return "";
  if (!takesAppointmentTime(example)) return "Choose a listed time window for this option.";
  if (!date) return "Choose a date for your preferred appointment time.";
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return "Enter a valid appointment time.";
  if (period) return "Choose either a time window or an exact preferred time.";
  if (date === leisureToday(now) && time < nepalTime.format(now)) return "Choose a preferred time from now onward in Nepal.";
  return "";
}

function quantityError(example: LeisureExample, { adults, children }: LeisurePreference) {
  if (!Number.isInteger(adults) || !Number.isInteger(children) || adults < 1 || children < 0 ||
      adults + children > example.maxGuests) {
    return `Choose between 1 and ${example.maxGuests} ${example.kind === "pool" ? "guests, including at least one adult" : "participants"}.`;
  }
  if (children && (example.kind !== "pool" || example.childAmountMinor === undefined)) {
    return "This option does not have a child price.";
  }
  return "";
}

export function validateLeisureSelection(example: LeisureExample, preference: LeisurePreference, now = new Date()) {
  if (preference.packageId !== leisurePackage(example).id) return "Choose an option for this listing.";
  if (!preference.date) return example.kind === "pool" ? "Choose a preferred visit date." : "Choose a preferred session date.";
  return timingError(example, preference, now) || quantityError(example, preference);
}

export function readLeisurePreference(raw: LeisureSearchParams, example: LeisureExample, now = new Date()) {
  const single = (key: string) => typeof raw[key] === "string" ? raw[key] : "";
  const count = (key: string, fallback: number) =>
    raw[key] === undefined ? fallback : /^\d{1,2}$/.test(single(key)) ? Number(single(key)) : NaN;
  const requestedPeriod = single("period");
  const period = dayPeriods.find(({ id }) => id === requestedPeriod)?.id ?? "";
  const requestedPackage = single("package");
  const packageId = leisurePackage(example).id;
  const preference: LeisurePreference = {
    packageId, date: single("date"), period, time: single("time"),
    adults: count("adults", 1), children: count("children", 0),
  };
  const errors: string[] = [];

  if (raw.package !== undefined && packageId !== requestedPackage) errors.push("Choose an option for this listing.");
  if (raw.date !== undefined && (!preference.date || !validLeisureDate(preference.date, now))) {
    preference.date = "";
    errors.push("Choose a valid date from today onward in Nepal.");
  }
  if (raw.period !== undefined && (!period || !example.periods.includes(period))) {
    preference.period = "";
    errors.push("Choose a preference listed for this option.");
  }
  if (raw.time !== undefined) {
    const error = preference.time ? timingError(example, preference, now) : "Enter a valid appointment time.";
    if (error) {
      preference.time = "";
      errors.push(error);
    }
  }
  const partyError = quantityError(example, preference);
  if (partyError) {
    errors.push(partyError);
    if (!Number.isInteger(preference.adults) || preference.adults < 1 || preference.adults > example.maxGuests) preference.adults = 1;
    preference.children = 0;
  }

  return { preference, adjusted: errors.join(" ") };
}

export function leisurePreferenceHref(path: string, preference: Partial<LeisurePreference>) {
  const query = new URLSearchParams();
  if (preference.packageId) query.set("package", preference.packageId);
  if (preference.date) query.set("date", preference.date);
  if (preference.period) query.set("period", preference.period);
  if (preference.time) query.set("time", preference.time);
  if (preference.adults && preference.adults !== 1) query.set("adults", String(preference.adults));
  if (preference.children) query.set("children", String(preference.children));
  return query.size ? `${path}?${query}` : path;
}

export function leisureSearchPreference({ date, period, adults, children }: LeisureCriteria) {
  return { date, period, adults, children };
}
