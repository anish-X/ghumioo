import { DiscoveryListingCard } from "@/components/marketplace/listing-cards";
import type { DestinationId } from "@/config/destinations";
import { canonicalListings, listingHref } from "@/server/listings/catalogue";
import { stayKindNames } from "./stays/search";
import { transportHref, transportPriceUnit } from "./transport/search";
import type { TransportRoute } from "./transport/types";
import { charterPriceUnit } from "./charters/search";

type Listing = (typeof canonicalListings)[number];

export function discoveryCover(listing: Listing) {
  switch (listing.family) {
    case "experience": return listing.cardPhoto ?? listing.gallery[0];
    case "stay": return listing.illustratedBy;
    case "rental": return listing.photos[0];
    case "transport":
    case "charter": return listing.media;
    default: return listing.gallery[0];
  }
}

export function CatalogueDiscoveryCard({ listing, fromDestination, href: preferredHref, route }: { listing: Listing; fromDestination?: DestinationId; href?: string; route?: TransportRoute }) {
  const href = preferredHref ?? listingHref(listing);
  const media = discoveryCover(listing);

  switch (listing.family) {
    case "experience":
      return <DiscoveryListingCard title={listing.source.title} href={href} location={listing.destination.label}
        kind={listing.kind} media={media}
        details={listing.source.duration} price={{ amountMinor: listing.source.amountMinor }} unit="guest" />;
    case "ticket":
      return <DiscoveryListingCard title={listing.source.title} href={href} location={listing.source.venue}
        kind={listing.typeLabel} media={media} mediaLabel={fromDestination && "Illustrative photo"}
        details={[...new Set([listing.source.admission, listing.source.tier])].join(" · ")}
        price={{ amountMinor: listing.source.amountMinor }} unit="ticket" />;
    case "stay": {
      const [room] = listing.rooms;
      return <DiscoveryListingCard title={listing.name} href={href} location={listing.destination.label}
        kind={stayKindNames[listing.kind]} media={media} mediaLabel="Area photo"
        details={`${room.name} · Up to ${room.maxAdults} adults`}
        price={{ amountMinor: room.rates[0].amountMinor }} unit="room per night" />;
    }
    case "rental": {
      const { specifications, terms, vehicleClass } = listing.option;
      return <DiscoveryListingCard title={listing.title} href={href} location={listing.pickup.label}
        kind={vehicleClass.label} media={media} fit="contain" mediaLabel={fromDestination && "Vehicle-class photo"}
        details={`${specifications.transmission} · ${specifications.seats} seats`}
        price={{ amountMinor: terms.rate.amountMinor }} unit="vehicle per day" />;
    }
    case "transport":
    case "charter": {
      const direction = route ?? listing.routes.find(({ origin }) => origin.id === fromDestination);
      const { origin, destination } = direction ?? listing.routes[0];
      const routeHref = direction && !preferredHref ? transportHref(href, { origin: origin.id, destination: destination.id }) : href;
      const { kind, capacity, bags, amountMinor } = listing.family === "transport" ? {
        kind: listing.options[0].name,
        capacity: listing.options[0].maxPassengers,
        bags: listing.options[0].maxBags,
        amountMinor: listing.options[0].fare.amountMinor,
      } : {
        kind: listing.vehicle.label,
        capacity: listing.vehicle.seats,
        bags: listing.vehicle.bags,
        amountMinor: listing.terms.fare.amountMinor,
      };
      return <DiscoveryListingCard title={listing.title} href={routeHref}
        location={`${origin.label} to ${destination.label}`} kind={kind} media={media} fit="contain" mediaLabel={fromDestination && media && "Vehicle-class photo"}
        details={`${capacity} seats${bags === undefined ? "" : ` · ${bags} bags`}`}
        price={{ amountMinor }} unit={listing.family === "transport" ? transportPriceUnit : charterPriceUnit} />;
    }
    case "leisure":
      return <DiscoveryListingCard title={listing.source.title} href={href} location={listing.destination.label}
        kind={listing.classification.label} media={media} mediaLabel={fromDestination && "Illustrative photo"}
        details={listing.source.kind === "pool" ? listing.package.label : `${listing.source.duration} minutes`}
        price={{ amountMinor: listing.source.amountMinor }} unit={listing.source.kind === "pool" ? "adult admission" : "participant"} />;
  }
}
