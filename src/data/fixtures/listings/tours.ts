import type { CardMedia } from "@/components/marketplace/card-image";
import pottery from "./bhaktapur-pottery.webp";

interface TourDetailFixture {
  id: string;
  slug: string;
  packageName: string;
  highlights: readonly string[];
  inclusions?: readonly string[];
  exclusions?: readonly string[];
  additionalPhoto?: CardMedia;
}

export const potteryPhotoCredit = {
  title: "Pottery Square, Bhaktapur",
  author: "Vít Baisa",
  url: "https://commons.wikimedia.org/wiki/File:Pottery_square,_Bhaktapur.JPG",
  license: "CC BY-SA 4.0",
  licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
};

export const tourDetailFixtures: Readonly<Record<string, TourDetailFixture>> = {
  "bhaktapur-walk": {
    id: "demo-tour-001",
    slug: "bhaktapur-old-town-walk",
    packageName: "Old-town walking itinerary",
    highlights: ["Meet near Durbar Square", "Explore old-town squares and pottery lanes on foot"],
    exclusions: ["Old-town entry fee"],
    additionalPhoto: { src: pottery, alt: "Clay pots drying in Bhaktapur’s Pottery Square" },
  },
  "boudhanath-walk": {
    id: "demo-tour-002",
    slug: "boudhanath-heritage-walk",
    packageName: "Heritage walking itinerary",
    highlights: ["Begin near Boudhanath Stupa", "Explore surrounding lanes and courtyards"],
    inclusions: ["Walking guide"],
    exclusions: ["Site entry", "Food", "Transport"],
  },
  "phewa-walk": {
    id: "demo-tour-003",
    slug: "phewa-lakeside-walk",
    packageName: "Lakeside walking itinerary",
    highlights: ["Start in Lakeside", "Stop along the lakefront for views and photographs"],
    exclusions: ["Boat hire", "Meals"],
  },
  "bandipur-village": {
    id: "demo-tour-004",
    slug: "bandipur-village-visit",
    packageName: "Village walking itinerary",
    highlights: ["Walk through Bandipur Bazaar", "Climb to a viewpoint above the village"],
  },
  "bhaktapur-day-trip": {
    id: "demo-tour-005",
    slug: "bhaktapur-heritage-day-trip",
    packageName: "Heritage day itinerary",
    highlights: ["Explore courtyards and pottery workshops", "Spend time in Bhaktapur’s markets"],
    inclusions: ["Guide", "Time for a lunch break"],
    exclusions: ["Entry fees", "Meals", "Transfers"],
    additionalPhoto: { src: pottery, alt: "Clay pots drying in Bhaktapur’s Pottery Square" },
  },
};
