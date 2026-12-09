import { z } from "zod";
import { maxQuotationMinor, minorToMoney, moneyToMinor, validityOptions } from "./contract";

const availability = z.enum(["confirmed", "conditional"]);
const member = z.strictObject({ lineId: z.uuid(), availability: availability.or(z.literal("")), allocation: z.string().max(16) });
export const packageDraftSchema = z.strictObject({
  currency: z.literal("NPR"),
  total: z.string().max(16),
  priceMode: z.enum(["total", "itemized"]),
  validityHours: z.enum(validityOptions),
  services: z.array(member).min(1).max(4),
});
export type PackageDraft = z.infer<typeof packageDraftSchema>;

export const packageTermsSchema = z.strictObject({
  currency: z.literal("NPR"),
  totalMinor: z.number().int().min(1).max(maxQuotationMinor),
  availability: z.record(z.uuid(), availability),
  allocations: z.record(z.uuid(), z.number().int().min(0).max(maxQuotationMinor)).nullable(),
});
export type PackageTerms = z.infer<typeof packageTermsSchema>;
type Line = { id: string; projection: { dates: { mode: "exact" | "flexible" } } };

export function coversPackage(draft: PackageDraft, lines: Line[]) {
  const assigned = new Set(draft.services.map(line => line.lineId));
  return assigned.size === draft.services.length && assigned.size === lines.length && lines.every(line => assigned.has(line.id));
}

export function reviewPackage(draft: PackageDraft, lines: Line[]): PackageTerms | string {
  if (!coversPackage(draft, lines)) return "Include every service from the granted package exactly once.";
  const totalMinor = moneyToMinor(draft.total);
  if (!totalMinor) return "Enter a positive NPR package total within the supported limit, with up to two decimal places.";
  const valid = new Map(lines.map(line => [line.id, line.projection.dates.mode === "exact"]));
  const terms: PackageTerms = { currency: draft.currency, totalMinor, availability: {}, allocations: draft.priceMode === "itemized" ? {} : null };
  let sum = BigInt(0);
  for (const line of draft.services) {
    if (!line.availability) return "Choose availability for every requested service.";
    if (line.availability === "confirmed" && !valid.get(line.lineId)) return "Choose reconfirmation for services with flexible dates.";
    terms.availability[line.lineId] = line.availability;
    if (terms.allocations) {
      const minor = moneyToMinor(line.allocation);
      if (minor === undefined) return "Enter a valid NPR allocation for every service. Zero is allowed.";
      terms.allocations[line.lineId] = minor;
      sum += BigInt(minor);
    }
  }
  if (terms.allocations && sum !== BigInt(totalMinor)) return "The itemized amounts must add up exactly to the package total.";
  return terms;
}

export function packageDraft(lines: Line[], previous?: PackageTerms): PackageDraft {
  return {
    currency: "NPR", total: previous ? minorToMoney(previous.totalMinor) : "",
    validityHours: "24", priceMode: previous?.allocations ? "itemized" : "total",
    services: lines.map(({ id }) => ({
      lineId: id, availability: previous?.availability[id] ?? "",
      allocation: previous?.allocations?.[id] === undefined ? "" : minorToMoney(previous.allocations[id]),
    })),
  };
}

export const packageComparisonPath = (request: string) => `/account/travel-requests/${request}/package-quotations`;

export function packageAvailability(conditional: boolean, response: {
  outcome: "confirmed" | "declined" | null; authorityLive: boolean; validUntil: Date | null;
} | undefined, now: Date): "ready" | "required" | "pending" | "declined" | "unavailable" {
  if (!conditional) return "ready";
  if (!response) return "required";
  if (!response.outcome) return "pending";
  if (response.outcome === "declined") return "declined";
  return response.authorityLive && response.validUntil && response.validUntil > now ? "ready" : "unavailable";
}
