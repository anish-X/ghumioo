import type { DestinationId } from "@/config/destinations";
import { media, photoCredits } from "../marketplace/content";
import type { CategoryId } from "@/config/categories";
import bandipur from "./bandipur.webp";
import chitwan from "./chitwan.webp";
import hero from "./hero.webp";
import kathmandu from "./kathmandu.webp";
import lodge from "./lodge.webp";
import poonHill from "./poon-hill.webp";

export const homepageMedia = {
  ...media,
  hero: { src: hero, alt: "Phewa Lake and Pokhara below the Annapurna mountains" },
  bandipur: { src: bandipur, alt: "Traditional buildings in Bandipur" },
  chitwan: { src: chitwan, alt: "A rhinoceros in Chitwan National Park" },
  kathmandu: { src: kathmandu, alt: "Boudhanath Stupa in Kathmandu" },
  lodge: { src: lodge, alt: "A guesthouse in Ghandruk" },
  poonHill: { src: poonHill, alt: "The Annapurna mountains at sunrise from Poon Hill" },
};

export const featuredCategories = [
  "tours-experiences", "attraction-tickets", "hotels-stays", "transport",
  "self-drive-cars", "adventure", "spa-wellness",
] as const satisfies readonly CategoryId[];

export const featuredDestinations = [
  { id: "pokhara", media: homepageMedia.phewa },
  { id: "kathmandu", media: homepageMedia.kathmandu },
  { id: "chitwan", media: homepageMedia.chitwan },
  { id: "bhaktapur", media: homepageMedia.bhaktapur },
  { id: "bandipur", media: homepageMedia.bandipur },
  { id: "annapurna", media: homepageMedia.poonHill },
] satisfies readonly { id: DestinationId; media: (typeof homepageMedia)[keyof typeof homepageMedia] }[];

export const recommendedExperiences = [
  { id: "pokhara", sourceKey: "phewa-walk", title: "Phewa lakeside walk", location: "Pokhara", duration: "2 hours", experienceType: "Guided walk", category: "tours-experiences", media: homepageMedia.phewa, price: { amountMinor: 180000, from: true } },
  { id: "kathmandu", sourceKey: "boudhanath-walk", title: "Boudhanath heritage walk", location: "Kathmandu", duration: "Half day", experienceType: "Culture & heritage", category: "tours-experiences", media: homepageMedia.kathmandu, price: { amountMinor: 220000, from: true } },
  { id: "chitwan", sourceKey: "chitwan-jeep", title: "Chitwan wildlife outing", location: "Chitwan", duration: "Half day", experienceType: "Wildlife", category: "wildlife", media: homepageMedia.chitwan, price: { amountMinor: 420000, from: true } },
  { id: "bhaktapur", sourceKey: "bhaktapur-walk", title: "Bhaktapur old-town walk", location: "Bhaktapur", duration: "3 hours", experienceType: "Culture & heritage", category: "tours-experiences", media: homepageMedia.bhaktapur, price: { amountMinor: 210000, from: true } },
] as const;

export const popularStays = [
  { id: "pokhara", title: "Pokhara lakeside stay", location: "Pokhara", roomType: "Double room", occupancy: "2 guests", media: homepageMedia.phewa, price: { amountMinor: 540000, from: true } },
  { id: "bandipur", title: "Bandipur heritage stay", location: "Bandipur", roomType: "Double room", occupancy: "2 guests", media: homepageMedia.bandipur, price: { amountMinor: 460000, from: true } },
  { id: "ghandruk", title: "Ghandruk guesthouse stay", location: "Ghandruk", roomType: "Twin room", occupancy: "2 guests", media: homepageMedia.lodge, price: { amountMinor: 320000, from: true } },
  { id: "bhaktapur", title: "Bhaktapur courtyard stay", location: "Bhaktapur", roomType: "Double room", occupancy: "2 guests", media: homepageMedia.bhaktapur, price: { amountMinor: 480000, from: true } },
];

export const homepagePhotoCredits = [
  ...photoCredits.map((credit) => ({ ...credit, license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/" })),
  { title: "Boudhanath", author: "Vyacheslav Argenberg", url: "https://commons.wikimedia.org/wiki/File:Boudhanath,_Kathmandu,_Nepal.jpg", license: "CC BY 4.0", licenseUrl: "https://creativecommons.org/licenses/by/4.0/" },
  { title: "Bandipur main street", author: "Maesi64", url: "https://commons.wikimedia.org/wiki/File:Bandipur_%E2%80%93_Balabazar_-_01.jpg", license: "CC0 1.0", licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/" },
  ...[
    { title: "Chitwan rhinoceros", author: "Pradhan prarthana", url: "https://commons.wikimedia.org/wiki/File:Chitwan_National_Park-_Rhinoceros.jpg" },
    { title: "Sunrise from Poon Hill", author: "Usha Pande", url: "https://commons.wikimedia.org/wiki/File:Sunrise_behind_the_Annapurna_range._View_from_Poonhill.jpg" },
    { title: "Ghandruk guesthouse", author: "Gerd Eichmann", url: "https://commons.wikimedia.org/wiki/File:Ghandruk-304-Annapurna_Guest_House-2013-gje.jpg" },
  ].map((credit) => ({ ...credit, license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/" })),
];
