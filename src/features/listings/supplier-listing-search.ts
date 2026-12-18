import { z } from "zod";
import type { CardMedia } from "@/components/marketplace/card-image";
import { getDestination, type Destination, type DestinationId } from "@/config/destinations";
import type { TransportPlace, TransportRoute } from "@/features/catalogue/transport/types";
import { normalizeMarketplaceQuery } from "@/config/marketplace-navigation";
import type { PublishedCategoryListing, PublishedSupplierListing } from "@/server/listings/public-supplier-listings";
import { supplierListingTemplates } from "./supplier-listing";
import { upcomingTourDates } from "./supplier-tour";

type Query = Record<string, string | string[] | undefined>;

export function findCategorySupplierListings(listings: readonly PublishedCategoryListing[], raw: Query) {
  const keys = ["q", "destination", "origin", "date", "fromDate", "toDate", "fromTime", "toTime",
    "passengers", "bags", "rooms", "adults", "children", "quantity", "period", "age", "licence"];
  if (keys.some(key => Array.isArray(raw[key]))) return [];
  const single = (key: string) => typeof raw[key] === "string" ? raw[key] : undefined;
  const words = normalizeMarketplaceQuery(single("q") ?? "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const origin = single("origin");
  const destination = single("destination");
  const start = single("date") || single("fromDate");
  const end = single("toDate");
  if (end && (!start || !z.iso.date().safeParse(end).success)) return [];
  const integer = (key: string, fallback: number) => {
    const value = single(key);
    return value === undefined || value === "" ? fallback : /^\d{1,4}$/.test(value) ? Number(value) : NaN;
  };
  const rooms = integer("rooms", 1);
  const adults = integer("adults", 1);
  const children = integer("children", 0);
  const guests = adults + children;
  const quantity = integer("quantity", 1);
  const passengers = integer("passengers", 1);
  const bags = integer("bags", 0);
  const age = integer("age", 0);
  const licence = single("licence");
  if (![rooms, guests, quantity, passengers].every(n => n > 0) || !Number.isFinite(bags) || !Number.isFinite(age)) return [];

  const matches = listings.filter(listing => {
    const { category, content } = listing;
    const { details } = content;
    const template = supplierListingTemplates[category];
    const rental = template.unit === "vehicle per day";
    if (origin && (rental ? listing.destination.id : details.origin) !== origin) return false;
    if (destination && listing.destination.id !== destination) return false;
    if (rental && destination && origin && origin !== destination) return false;
    const description = [content.title, content.description, listing.destination.label, getDestination(String(details.origin))?.label, listing.supplier,
      ...Object.values(details)].join(" ").toLowerCase();
    if (!words.every(word => description.includes(word))) return false;

    const upcoming = upcomingTourDates(content.dates);
    if (start && !upcoming.includes(start)) return false;
    if (end && start) {
      const from = Date.parse(`${start}T00:00:00Z`);
      const until = Date.parse(`${end}T00:00:00Z`);
      const nights = (until - from) / 86_400_000;
      if (!Number.isInteger(nights) || nights < (rental ? 0 : 1) || nights > upcoming.length) return false;
      const duration = nights + (rental ? 1 : 0);
      if (!Array.from({ length: duration }, (_, index) =>
        upcoming.includes(new Date(from + index * 86_400_000).toISOString().slice(0, 10))).every(Boolean)) return false;
    }
    const fromTime = single("fromTime");
    const toTime = single("toTime");
    if ((fromTime && details.start !== fromTime) || (toTime && details.end !== toTime)) return false;
    const period = single("period");
    if ((period === "morning" && String(details.start) >= "12:00") ||
        (period === "afternoon" && (String(details.start) < "12:00" || String(details.start) >= "17:00")) ||
        (period === "evening" && String(details.start) < "17:00")) return false;
    if (rental && ((age > 0 && age < Number(details.age)) ||
        (licence && details.licence !== "both" && details.licence !== licence))) return false;
    if (category === "hotels-stays") {
      const filters = Array.isArray(raw.filter) ? raw.filter : [raw.filter];
      const property = filters.filter(value => value === "hotel" || value === "heritage" || value === "guesthouse");
      const room = filters.filter(value => value === "double-room" || value === "twin-room" || value === "family-room");
      return (!property.length || property.some(value => value === details.propertyType)) &&
        (!room.length || room.some(value => value === details.roomType)) &&
        (!filters.includes("breakfast") || details.meals === "breakfast") && rooms <= Number(details.rooms) &&
        integer("adults", 2) + children <= rooms * Number(details.occupancy);
    }
    if (template.unit === "ticket") return quantity <= Number(details.quantity);
    if (template.unit === "charter trip" || template.unit === "vehicle / one-way trip") {
      return passengers <= Number(details.capacity) && bags <= Number(details.bags);
    }
    return rental || guests <= Number(details.capacity);
  });
  const sort = single("sort");
  if (sort === "price-asc" || sort === "nightly-asc") matches.sort((a, b) => a.content.priceNpr - b.content.priceNpr);
  if (sort === "price-desc" || sort === "nightly-desc") matches.sort((a, b) => b.content.priceNpr - a.content.priceNpr);
  if (sort === "duration-asc") matches.sort((a, b) => Number(a.content.details.duration ?? 0) - Number(b.content.details.duration ?? 0));
  return matches;
}

export function supplierSearchDestinations(
  samples: readonly { id: DestinationId; label: string; region: string; media: CardMedia }[],
  listings: readonly PublishedSupplierListing[] = [],
) {
  const places = new Map(samples.map(place => [place.id, place]));
  for (const { destination, content } of listings) {
    if (!places.has(destination.id)) places.set(destination.id, { ...destination, media: content.photos[0] });
  }
  return [...places.values()];
}

export function supplierTransportRoutes(listings: readonly PublishedCategoryListing[] = []): TransportRoute[] {
  const place = (destination: Destination): TransportPlace => ({
    ...destination, kind: "city", destinationId: destination.id,
  });
  return listings.flatMap(({ content, destination }) => {
    const origin = getDestination(String(content.details.origin));
    return origin ? [{ id: `${origin.id}:${destination.id}`, origin: place(origin), destination: place(destination) }] : [];
  });
}
