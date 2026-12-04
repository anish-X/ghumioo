import { destinationOption, type DestinationId } from "@/config/destinations";
import type { StayKind } from "@/features/catalogue/stays/types";
import { homepageMedia, homepagePhotoCredits, popularStays } from "../homepage/content";

export const stayDestinations = ([
  { ...destinationOption("pokhara"), media: homepageMedia.phewa },
  { ...destinationOption("bandipur"), media: homepageMedia.bandipur },
  { ...destinationOption("ghandruk"), region: "Annapurna foothills", media: homepageMedia.lodge },
  { ...destinationOption("bhaktapur"), media: homepageMedia.bhaktapur },
] as const).map(({ label, ...destination }) => ({ ...destination, name: label }));

export const stayHero = homepageMedia.lodge;
export const stayPhotoCredits = homepagePhotoCredits.filter(({ title }) =>
  ["Phewa Lake", "Bandipur main street", "Ghandruk guesthouse", "Bhaktapur Durbar Square"].includes(title),
);

const roomExamples = [
  { id: "pokhara", propertyId: "demo-stay-001", slug: "pokhara-lakeside-stay", roomId: "double-room",
    kind: "hotel", maxGuests: 2, breakfast: true, area: "Lakeside" },
  { id: "bandipur", propertyId: "demo-stay-002", slug: "bandipur-heritage-stay", roomId: "double-room",
    kind: "heritage", maxGuests: 2, breakfast: true, area: "Bandipur Bazaar" },
  { id: "ghandruk", propertyId: "demo-stay-003", slug: "ghandruk-guesthouse-stay", roomId: "twin-room",
    kind: "guesthouse", maxGuests: 2, breakfast: false, area: "Ghandruk village" },
  { id: "bhaktapur", propertyId: "demo-stay-004", slug: "bhaktapur-courtyard-stay", roomId: "double-room",
    kind: "heritage", maxGuests: 2, breakfast: false, area: "Durbar Square" },
] as const satisfies readonly { id: DestinationId; propertyId: string; slug: string; roomId: string;
  kind: StayKind; maxGuests: number; breakfast: boolean; area: string }[];

export const stayListings = [
  ...roomExamples.map((room) => {
    const sample = popularStays.find(({ id }) => id === room.id);
    if (!sample) throw new Error(`Missing stay fixture: ${room.id}`);
    const { title, location, roomType, media, price } = sample;
    return { ...room, title, location, roomType, media, destination: room.id, amountMinor: price.amountMinor };
  }),
  {
    id: "pokhara-family", propertyId: "demo-stay-005", slug: "pokhara-family-stay", roomId: "family-room",
    title: "Pokhara family stay", location: "Pokhara", roomType: "Family room",
    media: homepageMedia.phewa, destination: "pokhara" as const, amountMinor: 720000,
    kind: "hotel" as const, maxGuests: 4, breakfast: true, area: "Lakeside",
  },
];
