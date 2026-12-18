import { z } from "zod";
import { categories, type CategoryId } from "@/config/categories";
import { marketplaceDestinationsHref } from "@/config/marketplace-navigation";

export const websiteContentPath = "/operations/foundation/website-content";
export type EditorialTarget = "home" | "help" | CategoryId;
export const editablePages: readonly { id: EditorialTarget; label: string; path: string }[] = [
  { id: "home", label: "Homepage", path: "/" },
  { id: "help", label: "Help", path: "/help" },
  ...categories.map(({ id, name, route }) => ({ id, label: name, path: route })),
];

export function editablePage(target: unknown) {
  return editablePages.find(({ id }) => id === target);
}

export const announcementDestinations = {
  destinations: { label: "All destinations", href: marketplaceDestinationsHref },
  help: { label: "Help", href: "/help" },
  partners: { label: "Become a Supplier", href: "/partners" },
} as const;

export const heroOptions = { hero: "Pokhara and Annapurna", kathmandu: "Boudhanath, Kathmandu" } as const;

function plainText(max: number) {
  return z.string().trim().min(1, "Enter text for this field.").max(max)
    .refine(value => !/[<>\p{Cc}\p{Bidi_Control}]/u.test(value), "Use plain text without markup or control characters.");
}

const heroFields = { heading: plainText(72), description: plainText(220) };
export const homeSchema = z.strictObject({
  ...heroFields,
  heroAsset: z.enum(["hero", "kathmandu"]),
  ideasTitle: plainText(55),
  experiencesTitle: plainText(55),
  staysTitle: plainText(55),
  partnersLabel: plainText(32),
  announcement: plainText(160).or(z.literal("")),
  announcementDestination: z.enum(["destinations", "help", "partners"]),
});

export const categorySchema = z.strictObject({
  ...heroFields,
  seoTitle: plainText(64),
  seoDescription: plainText(180),
});

const helpTopic = z.strictObject({ title: plainText(70), description: plainText(260), label: plainText(40) });
export const helpSchema = z.strictObject({
  ...heroFields,
  finding: helpTopic,
  trips: helpTopic,
  quotations: helpTopic,
});

export type HomeContent = z.infer<typeof homeSchema>;
export type CategoryContent = z.infer<typeof categorySchema>;
export type HelpContent = z.infer<typeof helpSchema>;
export const helpTopics = { finding: "Finding a place or experience", trips: "Trips and bookings", quotations: "Custom trip quotations" } as const;
export const helpTopicKeys = Object.keys(helpTopics) as (keyof typeof helpTopics)[];

export function contentSchema(target: EditorialTarget) {
  if (target === "home") return homeSchema;
  if (target === "help") return helpSchema;
  return categorySchema;
}

export const homeDefaults: HomeContent = {
  heading: "Explore Nepal",
  description: "Find your next adventure, a place to stay and everything along the way.",
  heroAsset: "hero",
  ideasTitle: "Travel ideas",
  experiencesTitle: "Recommended experiences",
  staysTitle: "Hotels and stays",
  partnersLabel: "Become a Supplier",
  announcement: "",
  announcementDestination: "help",
};

export const helpDefaults: HelpContent = {
  heading: "Help",
  description: "Find answers about browsing and planning your trip with Ghumioo.",
  finding: {
    title: helpTopics.finding,
    description: "Search for a place, a category or a listing by name. You can also browse all destinations.",
    label: "Browse destinations",
  },
  trips: {
    title: helpTopics.trips,
    description: "The current catalogue shows sample itineraries and rates. My Trips is where reservations will appear when booking opens.",
    label: "My Trips",
  },
  quotations: {
    title: helpTopics.quotations,
    description: "Travel Bidding explains the planned process for requesting and comparing private supplier offers.",
    label: "Custom Travel Quotes",
  },
};

export const categoryIntroDefaults = {
  "hotels-stays": "Find lakeside hotels, heritage stays and mountain guesthouses across Nepal.",
  transport: "Private airport and city-to-city transfers in Nepal.",
  "bus-rentals": "Private coaches and minibuses for group trips across Nepal.",
  "self-drive-cars": "Pick up a car and explore Nepal at your own pace.",
  "bike-scooter-rentals": "Find a scooter or motorcycle for your route through Nepal.",
} as const;
