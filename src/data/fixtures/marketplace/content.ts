import annapurna from "./annapurna.webp";
import bhaktapur from "./bhaktapur.webp";
import phewa from "./phewa.webp";

export const fixtureDetailsHref = "#fixture-details";

export const media = {
  annapurna: { src: annapurna, alt: "Annapurna range above Pokhara and Phewa Lake" },
  bhaktapur: { src: bhaktapur, alt: "Palaces and temples at Bhaktapur Durbar Square" },
  phewa: { src: phewa, alt: "Phewa Lake and the surrounding hills in Pokhara" },
};

export const destinations = [
  { id: "kathmandu", label: "Kathmandu", region: "Kathmandu Valley" },
  { id: "bhaktapur", label: "Bhaktapur", region: "Kathmandu Valley" },
  { id: "pokhara", label: "Pokhara", region: "Gandaki" },
  { id: "bandipur", label: "Bandipur", region: "Gandaki" },
  { id: "chitwan", label: "Chitwan", region: "Bagmati" },
  { id: "lumbini", label: "Lumbini", region: "Lumbini Province" },
] as const;

export const photoCredits = [
  { title: "Phewa Lake", author: "Misan Rai", url: "https://commons.wikimedia.org/wiki/File:Phewa_Lake_,Pokhara_,Nepal.jpg" },
  { title: "Bhaktapur Durbar Square", author: "Safalphotos", url: "https://commons.wikimedia.org/wiki/File:Bhaktapur_Durbar_Square-_Nepal.jpg" },
  { title: "Mountains and Phewa", author: "Arun Prakash Sharma", url: "https://commons.wikimedia.org/wiki/File:Mountains_and_Phewa.jpg" },
];

export const filters = [
  { id: "service-type", label: "Service type", options: [
    { id: "cultural", label: "Culture" },
    { id: "outdoors", label: "Outdoors" },
  ] },
  { id: "length", label: "Duration", options: [
    { id: "half-day", label: "Half day" },
    { id: "full-day", label: "Full day" },
  ] },
] as const;

export const sorting = [
  { id: "recommended", label: "Recommended" },
  { id: "price-asc", label: "Lowest price" },
  { id: "duration-asc", label: "Shortest duration" },
] as const;
