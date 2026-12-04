import { maxStayGuests, maxStayRooms, stayNights, stayToday, validStayDates } from "./search";
import type { StayParty, StayPreference, StayProperty, StayRoom, StaySelection } from "./types";

export const stayExampleNotice = "Example rates and room preferences. Live availability and reservations require supplier inventory.";

export function stayPartyError({ rooms, adults, children }: StayParty) {
  if (![rooms, adults, children].every(Number.isInteger) ||
      rooms < 1 || rooms > maxStayRooms || adults < 1 || children < 0 || adults + children > maxStayGuests) {
    return "Choose between 1 and 8 rooms and up to 16 guests.";
  }
  if (adults < rooms) return "Choose at least one adult for each room.";
  if (children > 0) return "Child occupancy policies are unavailable for these example stays. Select an adults-only party to continue.";
  return "";
}

export function roomFits(room: StayRoom, party: StayParty) {
  return !stayPartyError(party) && party.adults <= Math.min(room.maxAdults, room.maxGuests) * party.rooms;
}

export function calculateStaySelection(
  property: StayProperty, roomId: string, rateId: string, preference: StayPreference, today = stayToday(),
): { selection: StaySelection; error?: never } | { selection?: never; error: string } {
  const room = property.rooms.find(({ id }) => id === roomId);
  if (!room) return { error: "Choose a room from this property." };
  const rate = room.rates.find(({ id, roomId: forRoom }) => id === rateId && forRoom === room.id);
  if (!rate) return { error: "Choose a rate plan for this room." };

  const partyError = stayPartyError(preference);
  if (partyError) return { error: partyError };
  if (!roomFits(room, preference)) {
    return { error: `This room fits up to ${Math.min(room.maxAdults, room.maxGuests)} adults per room. Adjust your room or guest count.` };
  }
  if (!preference.fromDate || !validStayDates(preference.fromDate, preference.toDate, today)) {
    return { error: "Choose a check-in from today onward and a later check-out." };
  }

  const { adults, rooms, fromDate, toDate } = preference;
  const nights = stayNights(fromDate, toDate);
  const adultsPerRoom = Math.floor(adults / rooms);
  return {
    selection: {
      ...preference, propertyId: property.id, roomId, rateId, nights,
      adultAllocation: Array.from({ length: rooms }, (_, index) => adultsPerRoom + Number(index < adults % rooms)),
      totalMinor: rate.amountMinor * nights * rooms,
    },
  };
}
