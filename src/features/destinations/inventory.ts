import { categories, isLeisureCategory, isMobilityCategory, isTicketBatchCategory, type Category } from "@/config/categories";
import type { DestinationId } from "@/config/destinations";
import { findMarketplaceCategories } from "@/config/marketplace-navigation";
import { experienceFixtures } from "@/data/fixtures/experiences/catalogue";
import { leisureFixtures } from "@/data/fixtures/leisure/catalogue";
import { mobilityFixtures } from "@/data/fixtures/mobility/catalogue";
import { ticketFixtures } from "@/data/fixtures/tickets/catalogue";
import { defaultExperienceCriteria, experienceSearchHref, findExperienceListings } from "@/features/catalogue/experiences/search";
import { defaultLeisureCriteria, findLeisureExamples, leisureHref } from "@/features/catalogue/leisure/search";
import { defaultMobilityCriteria, findMobilityListings, mobilityHref, type MobilityCriteria } from "@/features/catalogue/mobility/search";
import { findStayListings } from "@/features/catalogue/stays/listings";
import { defaultStayCriteria, staySearchHref } from "@/features/catalogue/stays/search";
import { defaultTicketCriteria, findTicketListings, ticketSearchHref } from "@/features/catalogue/tickets/search";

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

  if (isMobilityCategory(category)) {
    const content = mobilityFixtures[category.id];
    const rental = category.template === "rental";
    const outgoing = { ...defaultMobilityCriteria, origin: destination };
    const matches = (filters: MobilityCriteria) => findMobilityListings(content, filters, rental)
      .filter(({ title }) => !q || words.every((word) => title.toLowerCase().includes(word)));
    const departures = matches(outgoing);
    // Rentals are tied to their pickup location. Driver-operated rides can also serve this place as a drop-off.
    const filters = departures.length || rental ? outgoing : { ...defaultMobilityCriteria, destination };
    return { href: mobilityHref(path, filters), examples: filters === outgoing ? departures : matches(filters) };
  }
}

export function getDestinationInventory(destination: DestinationId, query: string) {
  const words = query.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (query && !words.length) return [];
  const matchingCategories = new Set(findMarketplaceCategories(query).map(({ id }) => id));
  return categories.flatMap((category) => {
    const inventory = getCategoryInventory(category, destination, matchingCategories.has(category.id) ? "" : query, words);
    return inventory?.examples.length ? [{ category, ...inventory }] : [];
  });
}

export type DestinationInventory = ReturnType<typeof getDestinationInventory>[number];
