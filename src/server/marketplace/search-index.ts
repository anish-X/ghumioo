import type { MarketplaceSearchListing } from "@/config/marketplace-navigation";
import { leisureListings } from "@/server/listings/leisure";
import { stayProperties } from "@/server/listings/stays";
import { experienceListings, listingHref } from "@/server/listings/catalogue";
import { ticketListings } from "@/server/listings/tickets";
import { rentalListings } from "@/server/listings/rentals";
import { charterServices } from "@/server/listings/charters";
import { transportServices } from "@/server/listings/transport";

const ticketSearchKinds = {
  "attraction-tickets": "attraction",
  "club-tickets": "club-ticket",
  "mela-tickets": "mela-ticket",
  "event-tickets": "event-ticket",
} as const;

export const marketplaceSearchListings: readonly MarketplaceSearchListing[] = [
  ...leisureListings.map((listing) => ({
    kind: listing.source.kind,
    id: listing.id,
    name: listing.source.title,
    route: listingHref(listing),
    keywords: [listing.category.name, listing.destination.label, listing.source.area, listing.classification.label, listing.package.label].join(" "),
  })),
  ...experienceListings.map((listing) => ({
    kind: "experience" as const,
    id: listing.id,
    name: listing.source.title,
    route: listingHref(listing),
    keywords: [listing.destination.label, listing.kind, listing.category.name, listing.source.description].join(" "),
  })),
  ...ticketListings.map((listing) => ({
    kind: ticketSearchKinds[listing.category.id],
    id: listing.id,
    name: listing.source.title,
    route: listingHref(listing),
    keywords: [listing.destination.label, listing.source.venue, listing.typeLabel, listing.category.name,
      listing.schedule && listing.destination.region, listing.schedule && listing.source.tier].filter(Boolean).join(" "),
  })),
  ...stayProperties.map((stay) => ({
    kind: "stay" as const,
    id: stay.id,
    name: stay.name,
    route: listingHref(stay),
    keywords: [stay.destination.label, stay.area, stay.kind, stay.source.roomType, "accommodation"].join(" "),
  })),
  ...transportServices.map((service) => ({
    kind: "transport" as const,
    id: service.id,
    name: service.title,
    route: listingHref(service),
    keywords: [service.classification.label, "transport private transfer ride", service.routes[0].origin.label, service.routes[0].destination.label].join(" "),
  })),
  ...charterServices.map((service) => ({
    kind: "charter" as const,
    id: service.id,
    name: service.title,
    route: listingHref(service),
    keywords: [service.category.name, service.vehicle.label, "bus charter group transportation",
      service.routes[0].origin.label, service.routes[0].destination.label].join(" "),
  })),
  ...rentalListings.map((listing) => ({
    kind: "rental" as const,
    id: listing.id,
    name: listing.title,
    route: listingHref(listing),
    keywords: [listing.category.name, listing.pickup.label, listing.option.vehicleClass.label, "vehicle rental"].join(" "),
  })),
];
