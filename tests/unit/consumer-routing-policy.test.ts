import { expect, test } from "vitest";
import { categories } from "@/config/categories";
import { supportsConsumerQuotation } from "@/config/category-capabilities";
import { consumerRoutingPolicy } from "@/features/travel-requests/routing-policy";

const hotel = "hotels-stays";
const transport = "transport";
const bus = "bus-rentals";
const tour = "tours-experiences";

test.each([
  [[hotel], "independent"],
  [[transport], "independent"],
  [[bus], "independent"],
  [[tour], "tour"],
  [[hotel, transport], "independent"],
  [[hotel, bus], "independent"],
  [[hotel, tour], "package"],
  [[transport, bus], "independent"],
  [[transport, tour], "package"],
  [[bus, tour], "package"],
  [[hotel, transport, bus], "independent"],
  [[hotel, transport, tour], "package"],
  [[hotel, bus, tour], "package"],
  [[transport, bus, tour], "package"],
  [[hotel, transport, bus, tour], "package"],
] as const)("classifies %j as %s regardless of input order", (scope, kind) => {
  expect(consumerRoutingPolicy(scope).kind).toBe(kind);
  expect(consumerRoutingPolicy([...scope].reverse()).kind).toBe(kind);
  const plan = consumerRoutingPolicy(scope);
  if (plan.kind === "independent") expect(plan.scopes.map(line => line.category)).toEqual(scope);
  else if (plan.kind !== "unsupported") expect(plan.anchor).toBe("trip-start");
});

test("keeps distinct overnight, pickup and boarding anchors and records the confirmed Tour start", () => {
  expect(consumerRoutingPolicy([hotel, bus])).toEqual({ kind: "independent", scopes: [
    { category: hotel, anchor: "overnight-stay" }, { category: bus, anchor: "first-boarding" },
  ] });
  expect(consumerRoutingPolicy([transport])).toEqual({ kind: "independent", scopes: [{ category: transport, anchor: "pickup" }] });
  expect(consumerRoutingPolicy([tour])).toEqual({ kind: "tour", anchor: "trip-start" });
  expect(consumerRoutingPolicy([hotel, bus, tour])).toEqual({ kind: "package", anchor: "trip-start" });
});

test("fails closed for empty, repeated, forged and catalogue-only categories", () => {
  const catalogueOnly = categories.map(({ id }) => id).filter(id => !supportsConsumerQuotation(id));
  expect(catalogueOnly).toHaveLength(10);
  for (const id of catalogueOnly) {
    expect(consumerRoutingPolicy([id])).toEqual({ kind: "unsupported" });
    expect(consumerRoutingPolicy([hotel, id])).toEqual({ kind: "unsupported" });
  }
  for (const selection of [[], [hotel, hotel], ["unknown"], [null]]) {
    expect(consumerRoutingPolicy(selection)).toEqual({ kind: "unsupported" });
  }
});
