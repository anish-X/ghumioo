import { expect, test } from "vitest";
import { categories } from "@/config/categories";
import { categoryMatching, operatingScopeEligible } from "@/features/geographic-matching/eligibility";
import { distanceWithinRadius, geodesicMetres, geographicBox } from "@/features/geographic-matching/geodesic";
import { serviceGeography, serviceLocationLabels } from "@/features/geographic-matching/service-location";
import { distanceFixtures, originPoint } from "../support/geographic-fixtures";

test.each(distanceFixtures)("WGS84 distance and inclusive membership match reference values: $key", point => {
  const estimate = geodesicMetres(originPoint, point);
  expect(estimate).toBeCloseTo(point.metres, 4);
  expect(distanceWithinRadius(estimate) !== undefined).toBe(point.metres <= 50_000);
  if (point.metres <= 50_000) {
    const [south, north, west, east] = geographicBox(originPoint);
    expect(point.latitude).toBeGreaterThanOrEqual(south!);
    expect(point.latitude).toBeLessThanOrEqual(north!);
    expect(point.longitude).toBeGreaterThanOrEqual(west!);
    expect(point.longitude).toBeLessThanOrEqual(east!);
  }
});

test("missing, invalid and out-of-envelope coordinates fail closed", () => {
  for (const point of [{ latitude: 0, longitude: 0 }, { latitude: NaN, longitude: 85 }, { latitude: 28, longitude: Infinity }]) {
    expect(geodesicMetres(originPoint, point)).toBeUndefined();
  }
});

test.each(categories)("requires reviewed area and relevant verified capabilities for $name", ({ id }) => {
  const policy = categoryMatching[id];
  const projection = { category: id, quantity: 2, destinations: ["kathmandu", "pokhara"] as ("kathmandu" | "pokhara")[],
    travellers: 3, dates: { mode: "flexible" as const, durationDays: 3 } };
  const capabilities = "qualification" in policy ? [policy.qualification] : [];
  const scope = { localities: ["kathmandu", "pokhara"], unitCapacity: 3, partyCapacity: 3, capabilities };
  expect(operatingScopeEligible(projection, {}, scope)).toBe(true);
  expect(operatingScopeEligible(projection, {}, { ...scope, localities: ["kathmandu"] })).toBe(false);
  expect(operatingScopeEligible(projection, {}, { ...scope, unitCapacity: 1 })).toBe(false);
  if (policy.group) expect(operatingScopeEligible(projection, {}, { ...scope, partyCapacity: 2 })).toBe(false);
  if ("qualification" in policy) expect(operatingScopeEligible(projection, {}, { ...scope, capabilities: [] })).toBe(false);
  const key = policy.capabilities[0]!;
  expect(operatingScopeEligible(projection, { [key]: "Required" }, scope)).toBe(false);
  expect(operatingScopeEligible(projection, { [key]: "Required" }, { ...scope, capabilities: [...capabilities, `${key}:Required`] })).toBe(true);
});

test.each(categories)("uses an explicit matching location for $name independently of other stops", ({ id }) => {
  expect(serviceLocationLabels[id]).toBeTruthy();
  const boarding = { known: "kathmandu", custom: "" };
  const overnight = { known: "pokhara", custom: "" };
  expect(serviceGeography(overnight, [boarding, overnight])).toEqual({
    anchor: "pokhara", destinations: ["pokhara", "kathmandu"],
  });
  expect(serviceGeography(null, [boarding, overnight])).toEqual({ anchor: undefined, destinations: [] });
  expect(serviceGeography({ known: "", custom: "Private lodge" }, [overnight])).toEqual({ anchor: undefined, destinations: [] });
});
