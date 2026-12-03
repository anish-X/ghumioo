import { describe, expect, it } from "vitest";
import { categories, categoryGroups } from "../../src/config/categories";
import { findMarketplaceCategories, findMarketplaceResults, getPlannedMarketplacePage, normalizeMarketplaceQuery } from "../../src/config/marketplace-navigation";

describe("marketplace navigation", () => {
  it("places each registry category in one menu group", () => {
    const grouped = categoryGroups.flatMap((group) => group.categories.map(({ id }) => id));
    expect(grouped.sort()).toEqual(categories.map(({ id }) => id).sort());
  });

  it("normalizes free text and finds categories by common search terms", () => {
    expect(normalizeMarketplaceQuery("  airport   transfer ")).toBe("airport transfer");
    expect(findMarketplaceCategories("Airport Transfer").map(({ id }) => id)).toEqual(["transport"]);
    expect(findMarketplaceCategories("!?!")).toEqual([]);
    expect(normalizeMarketplaceQuery("a".repeat(130))).toHaveLength(100);
  });

  it("keeps destination and category discovery distinct", () => {
    expect(findMarketplaceResults("  bHaKTaPuR ")).toEqual([
      { kind: "destination", id: "bhaktapur", name: "Bhaktapur", route: "/destinations/bhaktapur" },
    ]);
    expect(findMarketplaceResults("airport transfer").map(({ kind, id }) => [kind, id])).toEqual([["category", "transport"]]);
    expect(findMarketplaceResults("")).toHaveLength(categories.length);
    expect(findMarketplaceResults("!?!")).toEqual([]);
  });

  it("resolves only known planned routes", () => {
    expect(getPlannedMarketplacePage("/categories/swimming-pools")).toBeUndefined();
    expect(getPlannedMarketplacePage("/categories/transport")).toBeUndefined();
    expect(getPlannedMarketplacePage("/categories/adventure")).toBeUndefined();
    expect(getPlannedMarketplacePage("/account/saved")?.title).toBe("Wishlist");
    expect(getPlannedMarketplacePage("/categories/unknown")).toBeUndefined();
  });
});
