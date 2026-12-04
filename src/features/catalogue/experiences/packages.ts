import type { ExperiencePackage } from "./types";

export interface ExperiencePreference {
  date: string;
  guests: number;
}

const nepalDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kathmandu", year: "numeric", month: "2-digit", day: "2-digit",
});

export function experienceTravelDay() {
  return nepalDate.format(new Date());
}

export function isExperienceTravelDate(date: string, today = experienceTravelDay()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < today) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(date);
}

export function validExperienceGuestCount(guests: number, max: number) {
  return Number.isInteger(guests) && guests >= 1 && guests <= max;
}

export function experienceTotalMinor(sample: ExperiencePackage, guests: number) {
  if (!validExperienceGuestCount(guests, sample.maxGuests)) return null;
  return sample.amountMinor * guests;
}

export function readExperiencePreference(raw: { date?: string | string[]; guests?: string | string[] }, sample: ExperiencePackage) {
  const date = typeof raw.date === "string" && isExperienceTravelDate(raw.date) ? raw.date : "";
  const count = typeof raw.guests === "string" && /^\d{1,2}$/.test(raw.guests) ? Number(raw.guests) : 0;
  const guests = validExperienceGuestCount(count, sample.maxGuests) ? count : 1;
  return {
    preference: { date, guests },
    adjusted: (raw.date !== undefined && raw.date !== date) || (raw.guests !== undefined && count !== guests),
  };
}

export function experiencePreferenceHref(path: string, { date, guests }: ExperiencePreference) {
  const params = new URLSearchParams();
  if (date) params.set("date", date);
  if (guests > 1) params.set("guests", String(guests));
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}
