import { parseStaySearch, staySearchHref, type StayCriteria, type StaySearchParams } from "./search";
import type { StayProperty } from "./types";

export function readStayPreference(raw: StaySearchParams, property: StayProperty, destinationIds: readonly string[]) {
  const { criteria, invalidDates, invalidCounts, unknownDestination } = parseStaySearch(raw, destinationIds);
  const room = property.rooms.find(({ id }) => id === raw.room) ?? property.rooms[0];
  const rate = room.rates.find(({ id, roomId }) => id === raw.rate && roomId === room.id) ?? room.rates[0];
  const adjusted = invalidDates || invalidCounts || unknownDestination ||
    (raw.room !== undefined && raw.room !== room.id) || (raw.rate !== undefined && raw.rate !== rate.id);

  return {
    criteria,
    roomId: room.id,
    rateId: rate.id,
    adjusted,
  };
}

export function stayPreferenceHref(path: string, criteria: StayCriteria, roomId?: string, rateId?: string) {
  const href = staySearchHref(path, criteria);
  if (!roomId && !rateId) return href;

  const query = new URLSearchParams(href.split("?")[1]);
  if (roomId) query.set("room", roomId);
  if (rateId) query.set("rate", rateId);
  return `${path}?${query}`;
}
