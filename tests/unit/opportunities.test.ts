import { describe, expect, it } from "vitest";
import { categories } from "@/config/categories";
import { evaluateSupplier, opportunityCategory, projectionSchema, serviceDestinations } from "@/features/opportunities/contract";

const approvedHotel = {
  approvedCategory: true, active: true, verified: true, commerciallyEligible: true,
  profiles: [{ category: "hotels-stays", destinations: ["pokhara"] }, { category: "bus-rentals", destinations: ["kathmandu"] }],
};

describe("opportunity policy", () => {
  it("uses the canonical categories and matches each line with its approved destinations", () => {
    expect(opportunityCategory.options).toEqual(categories.map(({ id }) => id));
    expect(evaluateSupplier(approvedHotel, "hotels-stays", ["pokhara"])).toEqual({ candidate: true, eligible: true, reasons: [] });
    expect(evaluateSupplier(approvedHotel, "bus-rentals", ["kathmandu"]).eligible).toBe(true);
    expect(evaluateSupplier(approvedHotel, "bus-rentals", ["pokhara"]).reasons).toEqual(["destination_outside_coverage"]);
    expect(evaluateSupplier(approvedHotel, "bus-rentals", ["kathmandu", "pokhara"]).eligible).toBe(false);
  });

  it("requires structured coverage and every organization eligibility decision", () => {
    expect(evaluateSupplier({
      ...approvedHotel, verified: false, commerciallyEligible: false, active: false, profiles: null,
    }, "hotels-stays", ["pokhara"])).toEqual({
      candidate: true, eligible: false,
      reasons: ["organization_inactive", "verification_required", "commercial_eligibility_required", "structured_coverage_required"],
    });
    expect(evaluateSupplier({ ...approvedHotel, approvedCategory: false }, "hotels-stays", ["pokhara"]).eligible).toBe(false);
    expect(evaluateSupplier(approvedHotel, "hotels-stays", ["lakeside"]).eligible).toBe(false);
  });

  it("uses only canonical explicit service locations or an unambiguous primary destination", () => {
    expect(serviceDestinations("hotels-stays", null, "pokhara", "kathmandu", true)).toEqual(["pokhara"]);
    expect(serviceDestinations("hotels-stays", [], "pokhara", "kathmandu", false)).toEqual([]);
    expect(serviceDestinations("bus-rentals", [], "pokhara", "kathmandu", true)).toEqual([]);
    expect(serviceDestinations("bus-rentals", [{ known: "kathmandu", custom: "" }], "pokhara", "kathmandu", false)).toEqual(["kathmandu"]);
    expect(serviceDestinations("bus-rentals", [{ known: "", custom: "Private lodge" }], "pokhara", "pokhara", true)).toEqual([]);
    expect(serviceDestinations("bus-rentals", [{ known: "mustang", custom: "" }], "pokhara", "pokhara", true)).toEqual([]);
  });

  it("strictly allowlists the projection and date window", () => {
    const projection = { category: "hotels-stays", quantity: 2, destinations: ["pokhara"], travellers: 4,
      dates: { mode: "exact", start: "2099-01-02", end: "2099-01-04" } };
    expect(projectionSchema.parse(projection)).toEqual(projection);
    expect(projectionSchema.safeParse({ ...projection, budgetMinor: 5000 }).success).toBe(false);
    expect(projectionSchema.safeParse({ ...projection, dates: { ...projection.dates, pickupTime: "08:30" } }).success).toBe(false);
    expect(projectionSchema.safeParse({ ...projection, destinations: ["Private lodge"] }).success).toBe(false);
  });

  it("requires an authorized recipient and checks declared room and fleet units only where comparable", () => {
    const supplier = { ...approvedHotel, hasAuthorizedRecipient: false, profiles: [
      { category: "hotels-stays", destinations: ["pokhara"], attributes: { rooms: 2 } },
      { category: "bus-rentals", destinations: ["pokhara"], attributes: { fleet: 1 } },
      { category: "transport", destinations: ["pokhara"], attributes: { fleet: 1 } },
    ] };
    expect(evaluateSupplier(supplier, "hotels-stays", ["pokhara"], 3).reasons)
      .toEqual(["authorized_member_required", "quantity_exceeds_declared_capacity"]);
    const eligible = { ...supplier, hasAuthorizedRecipient: true };
    expect(evaluateSupplier(eligible, "hotels-stays", ["pokhara"], 2).eligible).toBe(true);
    expect(evaluateSupplier(eligible, "bus-rentals", ["pokhara"], 2).reasons).toEqual(["quantity_exceeds_declared_capacity"]);
    expect(evaluateSupplier(eligible, "transport", ["pokhara"], 2).eligible).toBe(true);
    expect(evaluateSupplier(approvedHotel, "hotels-stays", ["pokhara"], 2).eligible).toBe(true);
  });
});
