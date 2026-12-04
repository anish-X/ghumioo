import { describe, expect, it } from "vitest";
import { charterQuotationHref, readCharterQuotation } from "../../src/features/catalogue/charters/quotation";
import {
  compareCharters, defaultCharterCriteria, readCharterPreference, reviewCharter,
} from "../../src/features/catalogue/charters/search";
import type { CharterService } from "../../src/features/catalogue/charters/types";
import type { TransportPlace } from "../../src/features/catalogue/transport/types";

const kathmandu: TransportPlace = { id: "kathmandu", label: "Kathmandu", region: "Kathmandu Valley", kind: "city", destinationId: "kathmandu" };
const pokhara: TransportPlace = { id: "pokhara", label: "Pokhara", region: "Gandaki", kind: "city", destinationId: "pokhara" };
const chitwan: TransportPlace = { id: "chitwan", label: "Chitwan", region: "Terai", kind: "city", destinationId: "chitwan" };
const places = [kathmandu, pokhara, chitwan];
const coach: CharterService = {
  id: "demo-charter-001", slug: "kathmandu-pokhara-coach", title: "Kathmandu–Pokhara coach",
  classification: "group-charter", description: "One-way group charter.",
  routes: [{ id: "kathmandu:pokhara", origin: kathmandu, destination: pokhara, arrangement: "one-way" }],
  vehicle: { id: "coach", label: "Coach", seats: 35, bags: 25 }, media: { src: "/coach", alt: "Coach" },
  terms: { fare: { amountMinor: 4900000, currency: "NPR", basis: "per-trip" }, driverIncluded: true, summary: "One-way charter with driver." },
};
const minibus: CharterService = {
  ...coach, id: "demo-charter-002", slug: "kathmandu-pokhara-minibus",
  vehicle: { id: "minibus", label: "Minibus", seats: 16, bags: 12 },
  terms: { ...coach.terms, fare: { ...coach.terms.fare, amountMinor: 3350000 } },
};
const clock = { date: "2026-12-04", time: "10:01" };
const preference = {
  ...defaultCharterCriteria, origin: "kathmandu", destination: "pokhara", fromDate: clock.date, fromTime: "14:30",
};

describe("group charter planning", () => {
  it("uses one integer NPR trip fare for groups of 20 and 30", () => {
    for (const passengers of [20, 30, 35]) {
      expect(reviewCharter(coach, { ...preference, passengers }, { clock })).toMatchObject({
        status: "example", serviceId: coach.id, vehicleOptionId: "coach", routeId: coach.routes[0].id,
        preference: { passengers }, vehicles: 1, currency: "NPR", totalMinor: 4900000,
      });
    }
  });

  it("requires a quotation for excess seats or bags and treats unsupplied luggage as unconfirmed", () => {
    expect(reviewCharter(coach, { ...preference, passengers: 36 }, { clock })).toMatchObject({
      status: "quotation-required", reason: "This vehicle seats up to 35 passengers.",
    });
    expect(reviewCharter(coach, { ...preference, bags: 26 }, { clock })).toMatchObject({
      status: "quotation-required", reason: "This vehicle carries up to 25 bags.",
    });
    const unknownLuggage = { ...coach, vehicle: { ...coach.vehicle, bags: undefined } };
    expect(reviewCharter(unknownLuggage, { ...preference, bags: 1 }, { clock })).toMatchObject({
      status: "quotation-required", reason: "Luggage capacity needs supplier confirmation.",
    });
  });

  it("uses explicit route directions and quotes unsupported itinerary types and fleet sizes", () => {
    for (const itinerary of ["return", "multi-day", "multiple-stops"] as const) {
      expect(reviewCharter(coach, preference, { clock, itinerary }).status).toBe("quotation-required");
    }
    expect(reviewCharter(coach, preference, { clock, vehicles: 2 }).status).toBe("quotation-required");
    const reverse = { ...preference, origin: "pokhara", destination: "kathmandu" };
    expect(reviewCharter(coach, reverse, { clock }).status).toBe("quotation-required");
    expect(reviewCharter({ ...coach, routes: [coach.routes[0], {
      ...coach.routes[0], id: "pokhara:kathmandu", origin: pokhara, destination: kathmandu,
    }] }, reverse, { clock })).toMatchObject({ status: "example", routeId: "pokhara:kathmandu", totalMinor: 4900000 });
  });

  it("checks Nepal-local date/time, group, luggage and stop inputs", () => {
    for (const raw of [
      { passengers: "0" }, { passengers: "3.5" }, { bags: "-1" }, { bags: "51" },
      { origin: ["kathmandu", "pokhara"] }, { destination: "unlisted-city" },
      { fromDate: "2026-12-03" }, { fromDate: "2027-02-29" },
      { fromDate: clock.date, fromTime: "10:00" }, { fromDate: clock.date, fromTime: "24:00" },
      { fromDate: ["2026-12-04", "2026-12-04"] }, { fromTime: "14:00" },
    ]) expect(readCharterPreference(raw, places, clock).error).toBeTruthy();
    expect(readCharterPreference({ fromDate: clock.date, fromTime: clock.time }, places, clock).error).toBe("");
    expect(readCharterPreference({ fromDate: clock.date }, places, clock).error).toBe("");
    expect(reviewCharter(coach, { ...preference, fromDate: "", fromTime: "" }, { clock }).status).toBe("invalid");
  });

  it("compares only the requested direction, party fit and supported filters by example fare", () => {
    const ids = (criteria: Partial<typeof preference>) => compareCharters([coach, minibus], { ...preference, ...criteria })
      .map(({ service }) => service.id);
    expect(ids({ sort: "price-asc" })).toEqual([minibus.id, coach.id]);
    expect(ids({ sort: "price-desc" })).toEqual([coach.id, minibus.id]);
    expect(ids({ passengers: 36 })).toEqual([]);
    expect(ids({ bags: 20, filters: ["coach", "seats-30"] })).toEqual([coach.id]);
    expect(ids({ filters: ["minibus", "bags-20"] })).toEqual([]);
    expect(ids({ origin: "chitwan" })).toEqual([]);
  });

  it("round-trips allowlisted quotation context without travel notes or search facets", () => {
    const draft = {
      ...preference, fromDate: "2099-12-04", origin: "chitwan", passengers: 50, bags: 30,
      sourceListingId: coach.id, vehicle: "coach" as const, itinerary: "multiple-stops" as const,
      customerNotes: "private note", filters: ["coach"], sort: "price-desc",
    };
    const href = charterQuotationHref(draft);
    expect(href).not.toMatch(/private|filter=|sort=/);
    const raw = Object.fromEntries(new URL(href, "https://example.com").searchParams);
    expect(readCharterQuotation(raw, places, [coach])).toMatchObject({
      sourceCategory: "bus-rentals", origin: "chitwan", destination: "pokhara", passengers: 50, bags: 30,
      fromDate: "2099-12-04", fromTime: "14:30", itinerary: "multiple-stops", sourceListingId: coach.id,
    });
    expect(readCharterQuotation({ ...raw, origin: "<unknown>", listing: "invalid", itinerary: "custom", notes: "private" },
      places, [coach])).toMatchObject({ origin: "", sourceListingId: undefined, itinerary: undefined });
  });
});
