import { supportsConsumerQuotation, type ConsumerQuotationCategory } from "@/config/category-capabilities";

const independentAnchors = {
  "hotels-stays": "overnight-stay",
  transport: "pickup",
  "bus-rentals": "first-boarding",
} as const satisfies Record<Exclude<ConsumerQuotationCategory, "tours-experiences">, string>;

// This classifies the full submitted scope. It confers no supplier access.
export function consumerRoutingPolicy(categories: readonly unknown[]) {
  if (!categories.length || !categories.every(supportsConsumerQuotation) || new Set(categories).size !== categories.length) {
    return { kind: "unsupported" } as const;
  }
  const independent = categories.filter(category => category !== "tours-experiences");
  const hotelAndBus = independent.includes("hotels-stays") && independent.includes("bus-rentals");

  if (independent.length === categories.length && (categories.length === 1 || (categories.length === 2 && hotelAndBus))) {
    return {
      kind: "independent",
      scopes: independent.map(category => ({ category, anchor: independentAnchors[category] })),
    } as const;
  }
  if (independent.length === 0) return { kind: "tour", anchor: "trip-start" } as const;
  if (independent.length !== categories.length && hotelAndBus) return { kind: "package", anchor: "trip-start" } as const;
  return { kind: "unconfirmed" } as const;
}
