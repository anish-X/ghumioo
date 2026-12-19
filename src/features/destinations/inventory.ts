import { categories, isLeisureCategory, isTicketBatchCategory, type Category } from "@/config/categories";
import type { DestinationId } from "@/config/destinations";
import { findMarketplaceCategories } from "@/config/marketplace-navigation";
import { experienceFixtures } from "@/data/fixtures/experiences/catalogue";
import { leisureFixtures } from "@/data/fixtures/leisure/catalogue";
import { mobilityFixtures } from "@/data/fixtures/mobility/catalogue";
import { ticketFixtures } from "@/data/fixtures/tickets/catalogue";
import { defaultExperienceCriteria, experienceSearchHref, findExperienceListings } from "@/features/catalogue/experiences/search";
import { defaultLeisureCriteria, findLeisureExamples, leisureHref } from "@/features/catalogue/leisure/search";
import { charterHref, compareCharters, defaultCharterCriteria } from "@/features/catalogue/charters/search";
import { charterServices } from "@/server/listings/charters";
import { findStayListings } from "@/features/catalogue/stays/listings";
import { defaultStayCriteria, staySearchHref } from "@/features/catalogue/stays/search";
import { defaultTicketCriteria, findTicketListings, ticketSearchHref } from "@/features/catalogue/tickets/search";
import { defaultTransportCriteria, findTransportServices, transportHref } from "@/features/catalogue/transport/search";
import { emptyRentalCriteria, findRentals, rentalHref } from "@/features/catalogue/rentals/search";
import { rentalsForCategory } from "@/server/listings/rentals";
import { transportContent, transportServices } from "@/server/listings/transport";

function getCategoryInventory(category: Category, destination: DestinationId, q: string, words: string[]) {
  const path = category.searchRoute;
  const criteria = { destination, q };

  if (category.template === "stay") return {
    href: staySearchHref(path, criteria),
    examples: findStayListings({ ...defaultStayCriteria, ...criteria }),
  };

  if (category.template === "experience") return {
    href: experienceSearchHref(path, criteria),
    examples: findExperienceListings(experienceFixtures[category.id], { ...defaultExperienceCriteria, ...criteria }),
  };

  if (isTicketBatchCategory(category)) return {
    href: ticketSearchHref(path, criteria),
    examples: findTicketListings(ticketFixtures[category.id], { ...defaultTicketCriteria, ...criteria }),
  };

  if (isLeisureCategory(category)) return {
    href: leisureHref(path, criteria),
    examples: findLeisureExamples(leisureFixtures[category.id], { ...defaultLeisureCriteria, ...criteria }),
  };

  if (category.id === "transport") {
    const filters = { ...defaultTransportCriteria, origin: destination };
    const examples = findTransportServices(transportServices, filters, transportContent.filters)
      .filter(({ service }) => !q || words.every((word) => service.title.toLowerCase().includes(word)))
      .map(({ service }) => service.source);
    return { href: transportHref(path, filters), examples };
  }

  if (category.template === "rental") {
    const filters = { ...emptyRentalCriteria, origin: destination };
    const examples = findRentals(rentalsForCategory(category.id), filters, mobilityFixtures[category.id].filters)
      .filter(({ title }) => !q || words.every((word) => title.toLowerCase().includes(word)))
      .map(({ source }) => source);
    return { href: rentalHref(path, filters), examples };
  }

  if (category.id === "bus-rentals") {
    const filters = { ...defaultCharterCriteria, origin: destination };
    const examples = compareCharters(charterServices, filters)
      .filter(({ service }) => !q || words.every((word) => service.title.toLowerCase().includes(word)))
      .map(({ service }) => service.source);
    return { href: charterHref(path, filters), examples };
  }
}

export function getDestinationInventory(destination: DestinationId, query: string, supplierCategories: readonly Category["id"][] = []) {
  const words = query.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (query && !words.length) return [];
  const matchingCategories = new Set(findMarketplaceCategories(query).map(({ id }) => id));
  return categories.flatMap((category) => {
    const inventory = getCategoryInventory(category, destination, matchingCategories.has(category.id) ? "" : query, words);
    return inventory && (inventory.examples.length || supplierCategories.includes(category.id)) ? [{ category, ...inventory }] : [];
  });
}

export type DestinationInventory = ReturnType<typeof getDestinationInventory>[number];
