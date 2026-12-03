import { describe, expect, it } from "vitest";
import { categories, type CategoryId } from "../../src/config/categories";

const canonicalIds = [
  "tours-experiences",
  "attraction-tickets",
  "hotels-stays",
  "transport",
  "self-drive-cars",
  "bus-rentals",
  "club-tickets",
  "mela-tickets",
  "event-tickets",
  "swimming-pools",
  "spa-wellness",
  "adventure",
  "wildlife",
  "bike-scooter-rentals",
] satisfies CategoryId[];

describe("category registry", () => {
  it("registers all fourteen canonical categories once", () => {
    expect(categories.map(({ id }) => id)).toEqual(canonicalIds);
    expect(new Set(categories.map(({ name }) => name)).size).toBe(14);
  });

  it("gives every category a distinct landing and search URL", () => {
    const routes = categories.flatMap(({ route, searchRoute }) => [route, searchRoute]);
    expect(new Set(routes).size).toBe(28);
    for (const { id, route, searchRoute } of categories) {
      expect(route).toBe(`/categories/${id}`);
      expect(searchRoute).toBe(`${route}/search`);
    }
  });

  it("assigns distinct templates where inventory shapes differ", () => {
    const templates = Object.fromEntries(categories.map(({ id, template }) => [id, template]));
    expect(templates).toMatchObject({
      "tours-experiences": "experience",
      "event-tickets": "ticket",
      "hotels-stays": "stay",
      transport: "transfer",
      "self-drive-cars": "rental",
      "bike-scooter-rentals": "rental",
      "bus-rentals": "group-transport",
      "spa-wellness": "appointment",
    });
  });
});
