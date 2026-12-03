import { stayDestinations, stayListings } from "@/data/fixtures/stays/catalogue";
import { stayFilterGroups, type StayCriteria } from "./search";

const propertyTypes = stayFilterGroups[0].options;

export function findStayListings(criteria: StayCriteria) {
  const { q, destination, rooms, adults, children, filters, sort } = criteria;
  const guestCount = adults + children;
  const words = q.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const kinds = propertyTypes.filter(({ id }) => filters.includes(id)).map(({ id }) => id);
  const matches = stayListings.filter((stay) => {
    const type = propertyTypes.find(({ id }) => id === stay.kind)?.label;
    const region = stayDestinations.find(({ id }) => id === stay.destination)?.region;
    const terms = [stay.title, stay.location, stay.area, stay.roomType, type, region].join(" ").toLowerCase();
    return (!destination || stay.destination === destination)
      && stay.maxGuests * rooms >= guestCount
      && (!kinds.length || kinds.includes(stay.kind))
      && (!filters.includes("breakfast") || stay.breakfast)
      && (!q || (words.length > 0 && words.every((word) => terms.includes(word))));
  });
  if (sort === "nightly-asc") matches.sort((a, b) => a.amountMinor - b.amountMinor);
  return matches;
}
