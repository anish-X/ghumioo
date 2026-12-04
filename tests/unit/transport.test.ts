import { describe, expect, it } from "vitest";
import {
  calculateTransportSelection, defaultTransportCriteria, findTransportServices, parseTransportSearch,
  readTransportSelection, transportClock, transportHref,
} from "../../src/features/catalogue/transport/search";
import type { TransportPlace, TransportService } from "../../src/features/catalogue/transport/types";

const airport: TransportPlace = { id: "ktm-airport", label: "Tribhuvan Airport", region: "Kathmandu Valley", kind: "airport", destinationId: "kathmandu" };
const city: TransportPlace = { id: "kathmandu", label: "Kathmandu", region: "Kathmandu Valley", kind: "city", destinationId: "kathmandu" };
const pokhara: TransportPlace = { id: "pokhara", label: "Pokhara", region: "Gandaki", kind: "city", destinationId: "pokhara" };
const routes = [
  { id: "ktm-airport:kathmandu", origin: airport, destination: city },
  { id: "kathmandu:ktm-airport", origin: city, destination: airport },
] as const;
const sedan: TransportService = {
  id: "sedan", slug: "sedan-example", title: "Airport sedan", mode: "private-transfer",
  description: "Private transfer between Kathmandu and Tribhuvan Airport.",
  classification: { id: "airport", label: "Airport transfer" },
  media: { src: "/example", alt: "Illustrative sedan" }, routes,
  options: [{ id: "sedan", name: "Sedan", maxPassengers: 3, maxBags: 2,
    fare: { amountMinor: 180050, basis: "per-vehicle", currency: "NPR" }, pickupTerms: "Confirm the meeting point." }],
};
const van: TransportService = {
  ...sedan, id: "van", slug: "van-example", title: "Airport van",
  options: [{ ...sedan.options[0], id: "van", name: "Van", maxPassengers: 7, maxBags: 6,
    fare: { ...sedan.options[0].fare, amountMinor: 320000 } }],
};
const groups = [
  { id: "type", label: "Route type", options: [sedan.classification] },
  { id: "vehicle", label: "Vehicle", options: [{ id: "sedan", label: "Sedan" }, { id: "van", label: "Van" }] },
];
const clock = { date: "2026-12-04", time: "00:15" };
const preference = { ...defaultTransportCriteria, origin: city.id, destination: airport.id, fromDate: clock.date };

describe("transport planning", () => {
  it("prices one vehicle in integer NPR minor units regardless of passenger count", () => {
    for (const passengers of [1, 2, 3]) {
      const { selection } = calculateTransportSelection(sedan, "sedan", { ...preference, passengers }, clock);
      expect(selection).toMatchObject({ totalMinor: 180050, passengers, vehicles: 1, trip: "one-way", routeId: routes[1].id });
    }
  });

  it("validates option ownership and each vehicle's passenger and luggage capacity", () => {
    expect(calculateTransportSelection(sedan, "van", preference, clock).selection).toBeUndefined();
    expect(calculateTransportSelection(sedan, "sedan", { ...preference, passengers: 4 }, clock).error).toMatch(/3 passengers/);
    expect(calculateTransportSelection(sedan, "sedan", { ...preference, bags: 3 }, clock).error).toMatch(/2 luggage items/);
    expect(calculateTransportSelection(van, "van", { ...preference, passengers: 4, bags: 3 }, clock).selection?.totalMinor).toBe(320000);
    expect(calculateTransportSelection(sedan, "sedan", { ...preference, passengers: 1.5 }, clock).error).toMatch(/passenger count/);
  });

  it("matches only supplied directions and permits a partial lookup", () => {
    const oneWay = [...routes.slice(0, 1), { id: "kathmandu:pokhara", origin: city, destination: pokhara }];
    expect(parseTransportSearch({ origin: airport.id, destination: city.id }, oneWay, groups, clock).error).toBe("");
    expect(parseTransportSearch({ origin: city.id, destination: airport.id }, oneWay, groups, clock).error).toMatch(/direction/);
    expect(parseTransportSearch({ origin: city.id }, oneWay, groups, clock).error).toBe("");
    expect(parseTransportSearch({ origin: airport.id, destination: pokhara.id }, oneWay, groups, clock).error).toMatch(/direction/);
    expect(parseTransportSearch({ origin: city.id, destination: city.id }, oneWay, groups, clock).error).toMatch(/different/);
  });

  it("applies Nepal's date boundary and rejects past, impossible or unsupported preferences", () => {
    expect(transportClock(new Date("2026-12-03T18:30:00Z"))).toEqual(clock);
    expect(parseTransportSearch({ fromDate: "2026-12-03" }, routes, groups, clock).error).toMatch(/later date in Nepal/);
    expect(parseTransportSearch({ fromDate: "2026-12-04" }, routes, groups, clock).error).toBe("");
    expect(parseTransportSearch({ fromDate: "2026-12-04", fromTime: "00:14" }, routes, groups, clock).error).toMatch(/from now onward/);
    expect(parseTransportSearch({ fromDate: "2027-02-29" }, routes, groups, clock).error).toMatch(/valid departure date/);
    expect(parseTransportSearch({ fromTime: "10:00" }, routes, groups, clock).error).toMatch(/for your preferred pickup time/);
    expect(parseTransportSearch({ fromDate: clock.date, fromTime: "24:00" }, routes, groups, clock).error).toMatch(/valid pickup time/);
    expect(parseTransportSearch({ toDate: "2026-12-07" }, routes, groups, clock).error).toMatch(/one-way/);
    expect(parseTransportSearch({ passengers: "0" }, routes, groups, clock).error).toMatch(/passenger count/);
    expect(parseTransportSearch({ origin: [city.id, airport.id] }, routes, groups, clock).error).toMatch(/from the transport catalogue/);
    expect(calculateTransportSelection(sedan, "sedan", { ...preference, fromDate: "" }, clock).error).toMatch(/preferred departure date/);
  });

  it("compares one-vehicle fares after route, capacity and facet filtering", () => {
    expect(findTransportServices([van, sedan], { ...preference, sort: "price-asc" }, groups).map(({ service }) => service.id))
      .toEqual(["sedan", "van"]);
    expect(findTransportServices([sedan, van], { ...preference, sort: "price-desc" }, groups).map(({ service }) => service.id))
      .toEqual(["van", "sedan"]);
    expect(findTransportServices([sedan, van], { ...preference, passengers: 5, filters: ["airport", "sedan", "van"] }, groups)
      .map(({ service, route }) => [service.id, route.id])).toEqual([["van", routes[1].id]]);
  });

  it("round-trips planning preferences and reports unavailable option IDs", () => {
    const href = transportHref("/listings/sedan/sedan-example", { ...preference, bags: 2, fromTime: "13:45" }, "sedan");
    const raw = Object.fromEntries(new URL(href, "https://example.com").searchParams);
    expect(readTransportSelection(raw, sedan, clock)).toMatchObject({
      adjusted: "", optionId: "sedan", preference: { origin: city.id, destination: airport.id, fromDate: clock.date, fromTime: "13:45", bags: 2 },
    });
    expect(readTransportSelection({ ...raw, option: "van" }, sedan, clock)).toMatchObject({
      optionId: "sedan", adjusted: "The requested vehicle option is unavailable for this service.",
    });
  });
});
