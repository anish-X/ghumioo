import { describe, expect, it } from "vitest";
import { leisureFixtures } from "@/data/fixtures/leisure/catalogue";
import { exampleTotal, findLeisureExamples, parseLeisureSearch } from "@/features/catalogue/leisure/search";
import { leisurePackage, leisurePreferenceHref, readLeisurePreference, validateLeisureSelection } from "@/features/catalogue/leisure/selection";
import { canonicalListings } from "@/server/listings/catalogue";

const now = new Date("2026-12-04T18:20:00Z"); // December 5, 00:05 in Kathmandu.
const pool = leisureFixtures["swimming-pools"];
const spa = leisureFixtures["spa-wellness"];
const hotelPass = pool.examples[0]!;
const lapPass = pool.examples[3]!;
const massage = spa.examples[0]!;
const yoga = spa.examples[1]!;
const ritual = spa.examples[2]!;
const nextDate = "2026-12-06";

describe("leisure selection", () => {
  it("prices adult and child admissions in integer minor units", () => {
    const { preference } = readLeisurePreference({ adults: "2", children: "3", date: nextDate, period: "morning" }, hotelPass, now);
    expect(validateLeisureSelection(hotelPass, preference, now)).toBe("");
    expect(exampleTotal(hotelPass, preference)).toBe(450000);
  });

  it("rejects over-capacity, fractional and unsupported child counts", () => {
    const { preference, adjusted } = readLeisurePreference({ adults: "8", children: "1" }, hotelPass, now);
    expect(adjusted).toMatch(/between 1 and 8/);
    expect(preference).toMatchObject({ adults: 8, children: 0 });
    expect(readLeisurePreference({ adults: "1.5", children: "1" }, lapPass, now).preference.adults).toBe(1);
    expect(readLeisurePreference({ children: "1" }, lapPass, now).adjusted).toMatch(/child price/);
    expect(readLeisurePreference({ adults: "3" }, massage, now).adjusted).toMatch(/between 1 and 2 participants/);
  });

  it("checks package membership, including another listing with the same pass type", () => {
    const other = leisurePackage(pool.examples[1]!).id;
    const { preference, adjusted } = readLeisurePreference({ package: other, date: nextDate }, hotelPass, now);
    expect(adjusted).toMatch(/option for this listing/);
    expect(preference.packageId).toBe(leisurePackage(hotelPass).id);
    expect(validateLeisureSelection(hotelPass, { ...preference, packageId: other }, now)).toMatch(/option for this listing/);
  });

  it("requires a visit date and validates calendar dates in Nepal", () => {
    const { preference } = readLeisurePreference({}, hotelPass, now);
    expect(validateLeisureSelection(hotelPass, preference, now)).toBe("Choose a preferred visit date.");
    for (const date of ["2026-12-04", "2027-02-29", "2026-11-31", "5 Dec 2026"]) {
      expect(readLeisurePreference({ date }, hotelPass, now).preference.date).toBe("");
    }
    expect(readLeisurePreference({ date: "2028-02-29" }, hotelPass, now).preference.date).toBe("2028-02-29");
  });

  it("validates exact times without claiming availability", () => {
    for (const time of ["00:04", "24:00", "12:60", "4:30"]) {
      expect(readLeisurePreference({ date: "2026-12-05", time }, massage, now).preference.time).toBe("");
    }
    const { preference } = readLeisurePreference({ date: "2026-12-05", time: "00:05" }, massage, now);
    expect(validateLeisureSelection(massage, preference, now)).toBe("");
    expect(readLeisurePreference({ time: "10:00" }, massage, now).adjusted).toMatch(/Choose a date/);
    expect(readLeisurePreference({ date: nextDate, time: "10:00", period: "afternoon" }, massage, now).adjusted).toMatch(/either a time window/);
  });

  it("only accepts exact times for individual spa treatments and supplied period descriptions", () => {
    expect(readLeisurePreference({ date: nextDate, time: "10:00" }, yoga, now).preference.time).toBe("");
    expect(readLeisurePreference({ date: nextDate, period: "evening" }, hotelPass, now).preference.period).toBe("");
    expect(readLeisurePreference({ date: nextDate, period: "morning" }, yoga, now).adjusted).toBe("");
  });

  it("prices the 60- and 90-minute services by participant at their own rate", () => {
    expect(exampleTotal(massage, { adults: 2, children: 0 })).toBe(640000);
    expect(exampleTotal(ritual, { adults: 2, children: 0 })).toBe(980000);
    expect(leisurePackage(ritual).label).toBe("90-minute session");
  });

  it("sorts price using the same party and intersects distinct filter groups", () => {
    const { criteria } = parseLeisureSearch({ children: "1", sort: "price-asc" }, pool, true);
    expect(findLeisureExamples(pool, criteria).map(({ id }) => id)).toEqual(["kathmandu-family", "pokhara-hotel"]);
    const wellness = parseLeisureSearch({ filter: ["ritual", "hour-plus"] }, spa, false);
    expect(findLeisureExamples(spa, wellness.criteria)).toEqual([ritual]);
  });

  it("adds eight unique canonical identities and serializes only validated preferences", () => {
    const ids = canonicalListings.map(({ id }) => id);
    expect(new Set(ids).size).toBe(59);
    expect(ids).toHaveLength(59);
    expect(ids.filter((id) => /^(pool|wellness)-/.test(id))).toHaveLength(8);
    const { preference } = readLeisurePreference({ date: nextDate, time: "14:30", health: "ignore", adults: ["2", "1"] }, ritual, now);
    expect(leisurePreferenceHref("/product", preference)).toBe("/product?package=pokhara-ritual-ritual&date=2026-12-06&time=14%3A30");
  });
});
