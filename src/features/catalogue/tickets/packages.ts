import type { ListingIdentity } from "@/features/listings/identity";
import { defaultTicketCriteria, validTicketDate, type TicketSearchParams } from "./search";

export interface TicketPackageConditions {
  eligibility?: string;
  inclusions?: readonly string[];
  exclusions?: readonly string[];
  cancellation?: string;
  importantInformation: string;
}

export interface TicketFixtureDetail extends ListingIdentity {
  packageId: string;
  overview: string;
  photoCredit: string;
  highlights?: readonly string[];
  conditions?: Omit<TicketPackageConditions, "importantInformation">;
}

export interface TicketSchedule {
  label: string;
  unavailable: string;
}

export interface TicketPackage extends TicketPackageConditions {
  id: string;
  title: string;
  category: string;
  scheduleDescription?: string;
  validity: string;
  price: { amountMinor: number; currency: "NPR"; basis: "ticket" };
  quantity: { min: number; max: number };
}

export interface TicketPreference {
  packageId: string;
  date: string;
  quantity: number;
}

export function validPackageQuantity({ min, max }: TicketPackage["quantity"], quantity: number) {
  return Number.isSafeInteger(quantity) && quantity >= min && quantity <= max;
}

export function readTicketPreference(
  raw: TicketSearchParams,
  packages: readonly [TicketPackage, ...TicketPackage[]],
  schedule?: TicketSchedule,
) {
  const requestedPackage = packages.find(({ id }) => id === raw.package);
  const ticket = requestedPackage ?? packages[0];
  const date = raw.date ?? "";
  const count = typeof raw.quantity === "string" && /^[1-9]\d*$/.test(raw.quantity)
    ? Number(raw.quantity) : NaN;
  const dateValid = typeof date === "string" && (schedule ? date === "" : validTicketDate(date));
  const quantityValid = validPackageQuantity(ticket.quantity, count);

  return {
    preference: {
      packageId: ticket.id,
      date: dateValid ? date : "",
      quantity: quantityValid ? count : ticket.quantity.min,
    } satisfies TicketPreference,
    adjusted: !dateValid || (raw.package !== undefined && !requestedPackage)
      || (raw.quantity !== undefined && !quantityValid),
  };
}

export function ticketPreferenceHref(path: string, preference?: Pick<TicketPreference, "date" | "quantity"> & { packageId?: string }) {
  if (!preference) return path;
  const params = new URLSearchParams();
  if (preference.date) params.set("date", preference.date);
  if (preference.quantity !== defaultTicketCriteria.quantity) params.set("quantity", String(preference.quantity));
  if (preference.packageId) params.set("package", preference.packageId);
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}
