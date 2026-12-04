import type { ExperienceDetailFixture } from "@/features/catalogue/experiences/types";

export const outdoorDetailFixtures: Readonly<Record<string, ExperienceDetailFixture>> = {
  "poon-hill-trek": {
    id: "demo-adventure-001", slug: "poon-hill-sunrise-trek", packageName: "Three-day Poon Hill trek",
    primaryCredit: "Sunrise from Poon Hill",
    highlights: ["Trek through the Annapurna foothills", "Make an early ascent to Poon Hill"],
  },
  "ghandruk-hike": {
    id: "demo-adventure-002", slug: "ghandruk-foothills-hike", packageName: "Guided foothills hike",
    primaryCredit: "Ghandruk guesthouse",
  },
  "phewa-paddle": {
    id: "demo-adventure-003", slug: "phewa-lake-paddle", packageName: "Lakeshore paddle",
    primaryCredit: "Phewa Lake",
    itinerary: ["Start with an orientation", "Paddle near the Phewa lakeshore"],
  },
  "bhaktapur-ride": {
    id: "demo-adventure-004", slug: "bhaktapur-countryside-ride", packageName: "Countryside cycling route",
    primaryCredit: "Bhaktapur Durbar Square",
  },
  "chitwan-jeep": {
    id: "demo-wildlife-001", slug: "chitwan-wildlife-outing", packageName: "Afternoon jeep outing",
    primaryCredit: "Chitwan rhinoceros", inclusions: ["Wildlife guide", "Jeep outing"], exclusions: ["Park entry"],
  },
  "bardiya-jeep": {
    id: "demo-wildlife-002", slug: "bardiya-forest-safari", packageName: "Full-day forest safari",
    primaryCredit: "Khaura River in Bardiya",
  },
  "koshi-birding": {
    id: "demo-wildlife-003", slug: "koshi-tappu-birdwatching", packageName: "Morning birdwatching walk",
    primaryCredit: "Little Watcher by the River", inclusions: ["Guide"],
  },
  "rapti-canoe": {
    id: "demo-wildlife-004", slug: "rapti-river-canoe-outing", packageName: "Morning canoe outing",
    primaryCredit: "Rapti River near Chitwan",
  },
  "bardiya-walk": {
    id: "demo-wildlife-005", slug: "bardiya-riverside-nature-walk", packageName: "Morning riverside walk",
    primaryCredit: "Khaura River in Bardiya", inclusions: ["Guide"],
  },
};
