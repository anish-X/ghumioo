import { stayDestinations, stayListings } from "@/data/fixtures/stays/catalogue";
import { getDestination } from "@/config/destinations";
import { stayProperties } from "@/server/listings/stays";
import { roomFits } from "./selection";
import { stayFilterGroups, stayKindNames, type StayCriteria } from "./search";

const kinds = stayFilterGroups[0].options;
const roomTypes = stayFilterGroups[1].options;
const lakeside = getDestination("lakeside")!;
export const staySearchDestinations = [...stayDestinations, { id: lakeside.id, name: lakeside.label, region: "Pokhara" }];
export const stayDestinationIds = staySearchDestinations.map(({ id }) => id);

export function findStayProperties(criteria: StayCriteria) {
  const { q, destination, filters, sort } = criteria;
  const words = q.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const selectedKinds = kinds.filter(({ id }) => filters.includes(id)).map(({ id }) => id);
  const selectedRooms = roomTypes.filter(({ id }) => filters.includes(id)).map(({ id }) => id);
  const matches = stayProperties.filter((stay) => {
    const { source } = stay;
    const terms = [stay.name, stay.destination.label, stay.destination.region, stay.area, source.roomType,
      stayKindNames[stay.kind]].join(" ").toLowerCase();
    const matchesDestination = !destination || stay.destinationId === destination || (destination === "lakeside" && stay.area === "Lakeside");
    return matchesDestination
      && (!selectedKinds.length || selectedKinds.includes(stay.kind))
      && (!q || (words.length > 0 && words.every((word) => terms.includes(word))))
      && stay.rooms.some((room) => roomFits(room, criteria)
        && (!selectedRooms.length || selectedRooms.some((id) => id === room.id))
        && room.rates.some(({ meal }) => !filters.includes("breakfast") || meal === "breakfast"));
  });
  if (sort !== "recommended") {
    const direction = sort === "nightly-asc" ? 1 : -1;
    matches.sort((a, b) => direction * (a.source.amountMinor - b.source.amountMinor));
  }
  return matches;
}

export function findStayListings(criteria: StayCriteria): typeof stayListings {
  return findStayProperties(criteria).map(({ source }) => source);
}
