import { categories } from "@/config/categories";
import { getDestination } from "@/config/destinations";
import { stayListings, stayPhotoCredits } from "@/data/fixtures/stays/catalogue";
import { stayKindNames } from "@/features/catalogue/stays/search";
import type { StayProperty } from "@/features/catalogue/stays/types";

export const staysCategory = categories.find(({ id }) => id === "hotels-stays")!;

const creditTitles = {
  pokhara: "Phewa Lake", bandipur: "Bandipur main street",
  ghandruk: "Ghandruk guesthouse", bhaktapur: "Bhaktapur Durbar Square",
} as const;

export const stayProperties = stayListings.map((source) => {
  const destination = getDestination(source.destination)!;
  const description = `Explore a ${stayKindNames[source.kind].toLowerCase()} example in ${source.area}, with a ${source.roomType.toLowerCase()} for up to ${source.maxGuests} adults.`;
  const property = {
    id: source.propertyId,
    slug: source.slug,
    name: source.title,
    destinationId: source.destination,
    area: source.area,
    kind: source.kind,
    description,
    illustratedBy: source.media,
    rooms: [{
      id: source.roomId, name: source.roomType, type: source.roomType,
      maxGuests: source.maxGuests, maxAdults: source.maxGuests,
      rates: [{
        id: source.breakfast ? "breakfast" : "room-only", roomId: source.roomId,
        name: source.breakfast ? "Breakfast included" : "Room only",
        currency: "NPR", basis: "room-night", amountMinor: source.amountMinor,
        meal: source.breakfast ? "breakfast" : "room-only",
      }],
    }],
  } satisfies StayProperty;
  return {
    ...property, family: "stay" as const, category: staysCategory, destination, source,
    credits: stayPhotoCredits.filter(({ title }) => title === creditTitles[source.destination]),
  };
});

export type StayProduct = (typeof stayProperties)[number];
