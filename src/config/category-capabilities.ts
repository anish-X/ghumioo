import { categories, type CategoryId } from "./categories";

export const consumerQuotationCategories = ["hotels-stays", "transport", "bus-rentals", "tours-experiences"] as const;
export type ConsumerQuotationCategory = typeof consumerQuotationCategories[number];

export function supportsConsumerQuotation(value: unknown): value is ConsumerQuotationCategory {
  return consumerQuotationCategories.some(category => category === value);
}

export const categoryCapabilities = Object.fromEntries(categories.map(({ id }) => [id, {
  catalogue: true,
  consumerQuotation: supportsConsumerQuotation(id),
  quoteFirst: id === "bus-rentals",
}])) as Record<CategoryId, { catalogue: boolean; consumerQuotation: boolean; quoteFirst: boolean }>;

export const consumerQuotationScopeMessage = "Choose Hotels & Stays, Transport, Bus Rentals or Tours & Experiences for a custom quote.";
