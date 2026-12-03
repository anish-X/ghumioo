export type CategoryTemplate =
  | "experience"
  | "ticket"
  | "stay"
  | "transfer"
  | "rental"
  | "group-transport"
  | "appointment";

const navigationGroups = [
  { id: "things-to-do", label: "Things to do" },
  { id: "stays", label: "Stays" },
  { id: "transport", label: "Transport & rentals" },
  { id: "events", label: "Events & nightlife" },
] as const;

type NavigationGroupId = (typeof navigationGroups)[number]["id"];

const categoryDefinitions = [
  { id: "tours-experiences", name: "Tours & Experiences", template: "experience", group: "things-to-do" },
  { id: "attraction-tickets", name: "Attraction Tickets", template: "ticket", group: "things-to-do" },
  { id: "hotels-stays", name: "Hotels & Stays", template: "stay", group: "stays" },
  { id: "transport", name: "Transport", template: "transfer", group: "transport" },
  { id: "self-drive-cars", name: "Self-drive Cars", template: "rental", group: "transport" },
  { id: "bus-rentals", name: "Bus Rentals", template: "group-transport", group: "transport" },
  { id: "club-tickets", name: "Club Tickets", template: "ticket", group: "events" },
  { id: "mela-tickets", name: "Mela Tickets", template: "ticket", group: "events" },
  { id: "event-tickets", name: "Event Tickets", template: "ticket", group: "events" },
  { id: "swimming-pools", name: "Swimming Pools", template: "ticket", group: "things-to-do" },
  { id: "spa-wellness", name: "Spa & Wellness", template: "appointment", group: "things-to-do" },
  { id: "adventure", name: "Adventure", template: "experience", group: "things-to-do" },
  { id: "wildlife", name: "Wildlife", template: "experience", group: "things-to-do" },
  { id: "bike-scooter-rentals", name: "Bike & Scooter Rentals", template: "rental", group: "transport" },
] as const satisfies readonly {
  id: string;
  name: string;
  template: CategoryTemplate;
  group: NavigationGroupId;
}[];

export type CategoryId = (typeof categoryDefinitions)[number]["id"];

export const categories = Object.freeze(
  categoryDefinitions.map(
    (category) =>
      ({
        ...category,
        route: `/categories/${category.id}`,
        searchRoute: `/categories/${category.id}/search`,
      }) as const,
  ),
);

export type Category = (typeof categories)[number];

export const categoryGroups = navigationGroups.map((group) => ({
  ...group,
  categories: categories.filter((category) => category.group === group.id),
}));

export type CategoryGroup = (typeof categoryGroups)[number];

const ticketBatchIds = ["attraction-tickets", "club-tickets", "mela-tickets", "event-tickets"] as const;
export type TicketBatchCategory = Extract<Category, { id: (typeof ticketBatchIds)[number] }>;

export function isTicketBatchCategory(category: Category): category is TicketBatchCategory {
  return ticketBatchIds.some((id) => id === category.id);
}

export type MobilityCategory = Extract<Category, { template: "transfer" | "rental" | "group-transport" }>;

export function isMobilityCategory(category: Category): category is MobilityCategory {
  return category.template === "transfer" || category.template === "rental" || category.template === "group-transport";
}

export type LeisureCategory = Extract<Category, { id: "swimming-pools" | "spa-wellness" }>;

export function isLeisureCategory(category: Category): category is LeisureCategory {
  return category.id === "swimming-pools" || category.id === "spa-wellness";
}
