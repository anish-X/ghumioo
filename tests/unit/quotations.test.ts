import { describe, expect, test } from "vitest";
import { categories } from "@/config/categories";
import type { OpportunityProjection } from "@/features/opportunities/contract";
import { checkDraftScope, draftSchema, emptyQuotation, maxQuotationMinor, moneyToMinor, offerSchema, quotationFields, quotationMoney, quotationPrice, reviseQuotation, validateQuotation } from "@/features/quotations/contract";

const today = "2030-01-01";
const hotel: OpportunityProjection = { category: "hotels-stays", quantity: 2, destinations: ["pokhara"], travellers: 6,
  dates: { mode: "exact", start: "2030-04-03", end: "2030-04-07" } };
const validDraft = {
  ...emptyQuotation(hotel), details: { room: "Family", occupancy: "3", nights: "2", meals: "Breakfast" },
  serviceDate: "2030-04-05", confirmed: true, unitPrice: "1050.01", charge: "200.07", chargeLabel: "Room setup", terms: "Check-in from 2 pm.",
};

describe("supplier quotations", () => {
  test.each(categories.map(({ id }) => id))("uses required structured details for %s", (category) => {
    const projection: OpportunityProjection = { ...hotel, category, dates: { mode: "flexible", durationDays: 5 } };
    const fields = quotationFields(category);
    const input = { ...emptyQuotation(projection), availabilityConditions: "Subject to confirming an afternoon start.",
      confirmed: true, unitPrice: "123.45", terms: "Arrive 20 minutes early." };
    expect(validateQuotation(projection, input, today).errors).toHaveProperty(`detail-${fields[0]?.key}`);
    const details = Object.fromEntries(fields.map((field) => [field.key, "options" in field ? (field.options[0] ?? "") : "1"]));
    const draft = { ...input, details };
    expect(checkDraftScope(projection, draft)).toBe(true);
    expect(checkDraftScope(projection, { ...draft, details: { ...details, unknown: "1" } })).toBe(false);
    const review = validateQuotation(projection, draft, today);
    expect(offerSchema.safeParse(review.offer).success).toBe(true);
    expect(review.offer?.availability.mode).toBe("conditional");
    expect(review.price?.totalMinor).toBe(24690);
  });

  test("validates full quantity, category options, confirmation and exact dates through the last service day", () => {
    const review = validateQuotation(hotel, validDraft, today);
    expect(review.offer?.availability).toEqual({ mode: "dated", start: "2030-04-05", end: "2030-04-07" });
    expect(review.price).toEqual({ quantity: 2, unitPriceMinor: 105001, chargeMinor: 20007, subtotalMinor: 210002, totalMinor: 230009 });
    expect(validateQuotation(hotel, { ...validDraft, serviceDate: "2030-04-06", quantity: 1, confirmed: false,
      details: { room: "Coach", occupancy: "3", nights: "2", meals: "Breakfast" } }, today).errors).toMatchObject({
      quantity: expect.any(String), "detail-room": expect.any(String), serviceDate: expect.any(String), confirmed: expect.any(String),
    });
    expect(validateQuotation(hotel, validDraft, validDraft.serviceDate).errors?.serviceDate).toBeTruthy();
    expect(checkDraftScope(hotel, { ...validDraft, availabilityConditions: "Unrelated mode" })).toBe(false);
    expect(draftSchema.safeParse({ ...validDraft, totalMinor: 1 }).success).toBe(false);
    expect(draftSchema.safeParse({ ...validDraft, terms: "Invalid\0character" }).success).toBe(false);
    expect(validateQuotation(hotel, { ...validDraft, charge: "", terms: "" }, today).errors).toMatchObject({
      chargeLabel: expect.any(String), terms: expect.any(String),
    });
    expect(reviseQuotation(hotel, review.offer!, review.price!)).toEqual({ ...validDraft, confirmed: false });
  });

  test("enforces integer NPR minor units and safe inclusive limits", () => {
    expect(moneyToMinor("1000000000.00")).toBe(maxQuotationMinor);
    expect(moneyToMinor("0.01")).toBe(1);
    for (const amount of ["1000000000.01", "15.001", "1e4", "-1", "Infinity", "2,000", " 10"]) expect(moneyToMinor(amount)).toBeUndefined();
    expect(quotationPrice(200, 500_000_000, 0)?.totalMinor).toBe(maxQuotationMinor);
    expect(quotationPrice(200, 500_000_000, 1)).toBeUndefined();
    expect(quotationPrice(200, Number.MAX_SAFE_INTEGER, 0)).toBeUndefined();
    expect(quotationPrice(2, 100.5, 0)).toBeUndefined();
    expect(quotationMoney(230009)).toBe("NPR 2,300.09");
  });
});
