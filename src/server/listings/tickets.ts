import { categories, isTicketBatchCategory } from "@/config/categories";
import { ticketFixtures, ticketPhotoCredits } from "@/data/fixtures/tickets/catalogue";
import type { TicketPackage } from "@/features/catalogue/tickets/packages";
import { ticketQuantities } from "@/features/catalogue/tickets/search";

export const ticketListings = categories.filter(isTicketBatchCategory).flatMap((category) => {
  const content = ticketFixtures[category.id];

  return content.listings.map((source) => {
    const { detail } = source;
    const destination = content.destinations.find(({ id }) => id === source.destination);
    const type = content.types.find(({ id }) => id === source.type);
    const validity = content.facet.options.find(({ id }) => id === source.facet);
    if (!destination || !type || !validity) {
      throw new Error(`Incomplete ${category.name} fixture: ${source.id}`);
    }

    const ticket: TicketPackage = {
      id: detail.packageId,
      title: content.schedule ? source.tier : source.admission,
      category: source.tier,
      scheduleDescription: content.schedule ? source.admission : undefined,
      validity: validity.label,
      price: { amountMinor: source.amountMinor, currency: "NPR", basis: "ticket" },
      quantity: { min: ticketQuantities[0], max: Math.max(...ticketQuantities) },
      ...detail.conditions,
      importantInformation: source.terms,
    };

    return {
      family: "ticket" as const,
      id: detail.id,
      slug: detail.slug,
      source,
      category,
      destination,
      overview: detail.overview,
      highlights: detail.highlights,
      typeLabel: type.label,
      schedule: content.schedule,
      relatedHeading: content.relatedHeading,
      gallery: [source.media],
      credit: ticketPhotoCredits.find(({ title }) => title === detail.photoCredit),
      packages: [ticket] as readonly [TicketPackage, ...TicketPackage[]],
    };
  });
});

export type CanonicalTicketListing = (typeof ticketListings)[number];

export function relatedTickets(listing: CanonicalTicketListing) {
  const others = ticketListings.filter(({ id, category }) => id !== listing.id && category.id === listing.category.id);
  const nearby = (candidate: CanonicalTicketListing) => candidate.destination.id === listing.destination.id;
  return [...others.filter(nearby), ...others.filter((candidate) => !nearby(candidate))].slice(0, 3);
}
