import { describe, expect, it } from "vitest";
import { getDestination } from "../../src/config/destinations";
import { categories } from "../../src/config/categories";
import {
  alternateRentalReturns, calculateRentalSelection, emptyRentalCriteria, findRentals,
  parseRentalSearch, readRentalSelection, rentalDuration, rentalHref, rentalPrice,
} from "../../src/features/catalogue/rentals/search";
import type { RentalOffer, RentalTerms } from "../../src/features/catalogue/rentals/types";

const now = new Date("2026-12-03T18:30:00Z");
const kathmandu = getDestination("kathmandu")!;
const pokhara = getDestination("pokhara")!;
const category = categories.find((entry) => entry.id === "self-drive-cars")!;
const terms: RentalTerms = {
  rate: { unit: "day", rounding: "started-24-hours", currency: "NPR", amountMinor: 480050 },
  operatorQuestions: "Confirm collection with the operator.",
};
const compact: RentalOffer = {
  id: "test-car", slug: "test-compact", category, title: "Compact", description: "A compact car",
  pickup: kathmandu, destination: kathmandu, returns: [kathmandu, pokhara], photos: [],
  option: {
    id: "compact-option", representation: "vehicle-class", vehicleClass: { id: "compact", label: "Compact" },
    specifications: { transmission: "Automatic", seats: 5, bags: 2 }, terms,
  },
};
const suv: RentalOffer = {
  ...compact, id: "test-suv", returns: [kathmandu],
  option: {
    ...compact.option, id: "suv-option", vehicleClass: { id: "suv", label: "SUV" },
    specifications: { transmission: "Manual", seats: 5, bags: 4 },
    terms: { ...terms, rate: { ...terms.rate, amountMinor: 790000 }, minimumAge: 25 },
  },
};
const groups = [
  { id: "class", label: "Class", options: [compact.option.vehicleClass, suv.option.vehicleClass] },
  { id: "transmission", label: "Transmission", options: [{ id: "manual", label: "Manual" }, { id: "automatic", label: "Automatic" }] },
];
const interval = { fromDate: "2099-12-04", fromTime: "10:00", toDate: "2099-12-05", toTime: "10:00" };
const preference = { ...emptyRentalCriteria, ...interval, origin: kathmandu.id, destination: pokhara.id };

describe("vehicle rental duration and estimates", () => {
  it.each([
    ["same day", "2099-12-04", "10:00", "2099-12-04", "12:20", 140, 1],
    ["exactly 24 hours", "2099-12-04", "10:00", "2099-12-05", "10:00", 1440, 1],
    ["one minute past the billing boundary", "2099-12-04", "10:00", "2099-12-05", "10:01", 1441, 2],
    ["overnight", "2099-12-04", "23:30", "2099-12-05", "00:15", 45, 1],
    ["month boundary", "2099-11-30", "10:00", "2099-12-01", "13:00", 1620, 2],
    ["year boundary", "2099-12-31", "10:00", "2100-01-02", "10:00", 2880, 2],
  ])("prices %s from elapsed minutes", (_, fromDate, fromTime, toDate, toTime, minutes, units) => {
    expect(rentalDuration({ fromDate, fromTime, toDate, toTime }, true, now)).toEqual({ minutes, error: "" });
    expect(rentalPrice(terms, minutes).price).toMatchObject({
      durationMinutes: minutes, billableUnits: units, unitAmountMinor: 480050, totalMinor: 480050 * units,
    });
  });

  it("validates dates, time syntax, Nepal pickup cutoff, and strict chronology", () => {
    for (const update of [
      { fromDate: "2099-02-29" }, { toDate: "2100-02-30" }, { fromTime: "24:00" }, { toTime: "09:60" },
      { toDate: interval.fromDate, toTime: interval.fromTime }, { toDate: interval.fromDate, toTime: "09:59" },
      { fromDate: "2026-12-04", fromTime: "00:14" },
    ]) expect(rentalDuration({ ...interval, ...update }, true, now).error).toBeTruthy();
    expect(rentalDuration({ ...interval, fromDate: "2026-12-04", fromTime: "00:15" }, true, now).error).toBe("");
  });

  it("enforces supplied minimum and maximum durations and separates a supplied deposit", () => {
    const limited = { ...terms, minimumMinutes: 120, maximumMinutes: 2880, refundableDepositMinor: 600025 };
    expect(rentalPrice(limited, 119).error).toMatch(/at least 2 hr/);
    expect(rentalPrice(limited, 120).price).toMatchObject({ totalMinor: 480050, refundableDepositMinor: 600025 });
    expect(rentalPrice(limited, 2880).price).toMatchObject({ totalMinor: 960100, refundableDepositMinor: 600025 });
    expect(rentalPrice(limited, 2881).error).toMatch(/up to 2 days/);
  });

  it("validates return direction and that the option belongs to its listing", () => {
    expect(alternateRentalReturns([compact, suv], kathmandu.id).map(({ id }) => id)).toEqual([pokhara.id]);
    expect(alternateRentalReturns([compact, suv], pokhara.id)).toEqual([]);
    expect(calculateRentalSelection(compact, suv.option.id, preference, now).error).toMatch(/rental option/);
    expect(calculateRentalSelection(suv, suv.option.id, preference, now).error).toMatch(/supported pickup and return/);
    expect(calculateRentalSelection(suv, suv.option.id, { ...preference, destination: "", age: 24 }, now).error).toMatch(/below/);
    expect(calculateRentalSelection(compact, compact.option.id, { ...preference, destination: "" }, now).selection).toMatchObject({
      listingId: compact.id, optionId: compact.option.id, quantity: 1, destination: kathmandu.id, totalMinor: 480050,
    });
  });

  it("filters by route, class, transmission and age, then sorts the daily rate", () => {
    const offers = [compact, suv];
    expect(findRentals(offers, { ...preference, destination: "", sort: "price-desc" }, groups)).toEqual([suv, compact]);
    expect(findRentals(offers, { ...preference, destination: "", filters: ["automatic", "suv"] }, groups)).toEqual([]);
    expect(findRentals(offers, { ...preference, destination: "", age: 24 }, groups)).toEqual([compact]);
    expect(findRentals(offers, preference, groups)).toEqual([compact]);
  });

  it("round-trips valid legacy criteria and handles unknown returns and option IDs", () => {
    const sameOrigin = rentalHref("/search", { origin: kathmandu.id, destination: kathmandu.id });
    expect(sameOrigin).toBe("/search?origin=kathmandu");
    const raw = Object.fromEntries(new URL(rentalHref("/example", { ...preference, age: 23, licence: "other" }, { optionId: compact.option.id }), "https://example.com").searchParams);
    expect(parseRentalSearch(raw, [compact, suv], groups).error).toBe("");
    expect(readRentalSelection(raw, compact)).toMatchObject({
      optionId: compact.option.id, adjusted: false, preference: { ...interval, origin: kathmandu.id, destination: pokhara.id, age: 23, licence: "other" },
    });
    expect(readRentalSelection(raw, suv)).toMatchObject({ optionId: undefined, adjusted: true, preference: { destination: "" } });
    expect(parseRentalSearch({ ...raw, destination: "bhaktapur" }, [compact, suv], groups).error).toMatch(/supports this pickup/);
    expect(parseRentalSearch({ origin: [kathmandu.id, pokhara.id] }, [compact], groups).error).toMatch(/one value/);
  });
});
