import { expect, it } from "vitest";
import { experienceTotalMinor, isExperienceTravelDate, readExperiencePreference } from "../../src/features/catalogue/experiences/packages";
import type { ExperiencePackage } from "../../src/features/catalogue/experiences/types";

const sample: ExperiencePackage = {
  id: "sample", name: "Experience sample", currency: "NPR", basis: "per-person", amountMinor: 210025, maxGuests: 4,
};

it("multiplies the per-person NPR price in integer minor units", () => {
  expect(experienceTotalMinor(sample, 1)).toBe(210025);
  expect(experienceTotalMinor(sample, 3)).toBe(630075);
  expect(experienceTotalMinor(sample, 4)).toBe(840100);
});

it("rejects participant counts outside the package capacity", () => {
  for (const count of [0, -1, 1.5, 5, NaN, Infinity]) expect(experienceTotalMinor(sample, count)).toBeNull();
  expect(readExperiencePreference({ guests: ["2", "4"], date: "2099-02-30" }, sample))
    .toEqual({ preference: { guests: 1, date: "" }, adjusted: true });
  expect(readExperiencePreference({ guests: "5", date: "2099-02-28" }, sample))
    .toEqual({ preference: { guests: 1, date: "2099-02-28" }, adjusted: true });
});

it("accepts today's date and validates real calendar dates", () => {
  expect(isExperienceTravelDate("2028-02-29", "2028-02-29")).toBe(true);
  expect(isExperienceTravelDate("2028-02-28", "2028-02-29")).toBe(false);
  expect(isExperienceTravelDate("2028-04-31", "2028-02-29")).toBe(false);
});
