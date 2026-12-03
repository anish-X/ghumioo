type DestinationKind = "city" | "town" | "village" | "area" | "region" | "park" | "reserve";

export const destinations = [
  { id: "pokhara", label: "Pokhara", region: "Gandaki", kind: "city" },
  { id: "kathmandu", label: "Kathmandu", region: "Kathmandu Valley", kind: "city" },
  { id: "chitwan", label: "Chitwan", region: "Bagmati", kind: "region" },
  { id: "bhaktapur", label: "Bhaktapur", region: "Kathmandu Valley", kind: "city" },
  { id: "bandipur", label: "Bandipur", region: "Gandaki", kind: "town" },
  { id: "annapurna", label: "Annapurna", region: "Gandaki", kind: "region" },
  { id: "ghandruk", label: "Ghandruk", region: "Gandaki", kind: "village", parent: "annapurna" },
  { id: "bardiya", label: "Bardiya National Park", region: "Lumbini Province", kind: "park" },
  { id: "koshi-tappu", label: "Koshi Tappu", region: "Koshi Province", kind: "reserve" },
  { id: "thamel", label: "Thamel", region: "Kathmandu Valley", kind: "area", parent: "kathmandu" },
  { id: "lakeside", label: "Lakeside", region: "Gandaki", kind: "area", parent: "pokhara" },
] as const satisfies readonly {
  id: string;
  label: string;
  region: string;
  kind: DestinationKind;
  parent?: string;
}[];

export type Destination = (typeof destinations)[number];
export type DestinationId = Destination["id"];

export function getDestination(id: string) {
  return destinations.find((destination) => destination.id === id);
}

export function destinationHref(id: DestinationId) {
  return `/destinations/${id}` as const;
}

export function destinationOption(id: DestinationId) {
  const destination = getDestination(id);
  if (!destination) throw new Error(`Unknown destination: ${id}`);
  return { id, label: destination.label, region: destination.region };
}
