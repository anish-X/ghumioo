import { destinationOption } from "@/config/destinations";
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

const roomExamples = {
  pokhara: { kind: "hotel", maxGuests: 2, breakfast: true, area: "Lakeside" },
  bandipur: { kind: "heritage", maxGuests: 2, breakfast: true, area: "Bandipur Bazaar" },
  ghandruk: { kind: "guesthouse", maxGuests: 2, breakfast: false, area: "Ghandruk village" },
  bhaktapur: { kind: "heritage", maxGuests: 2, breakfast: false, area: "Durbar Square" },
} as const;

export const stayListings = [
  ...Object.entries(roomExamples).flatMap(([id, room]) => {
    const sample = popularStays.find((stay) => stay.id === id);
    if (!sample) return [];
    const { title, location, roomType, media, price } = sample;
    return [{ id, title, location, roomType, media, destination: id, amountMinor: price.amountMinor, ...room }];
  }),
  {
    id: "pokhara-family", title: "Pokhara family stay", location: "Pokhara", roomType: "Family room",
    media: homepageMedia.phewa, destination: "pokhara", amountMinor: 720000,
    kind: "hotel" as const, maxGuests: 4, breakfast: true, area: "Lakeside",
  },
];
