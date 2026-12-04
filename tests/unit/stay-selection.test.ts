import { describe, expect, it } from "vitest";
import { readStayPreference } from "../../src/features/catalogue/stays/preferences";
import { parseStaySearch, stayNights, stayToday, validStayDates } from "../../src/features/catalogue/stays/search";
import { calculateStaySelection } from "../../src/features/catalogue/stays/selection";
import type { StayProperty } from "../../src/features/catalogue/stays/types";

const property: StayProperty = {
  id: "demo-test-stay", slug: "test-stay", name: "Test stay", destinationId: "pokhara",
  area: "Lakeside", kind: "hotel", description: "Test property.",
  illustratedBy: { src: "/test.jpg", alt: "Test photo" },
  rooms: [{
    id: "double-room", name: "Double room", type: "Double room", maxGuests: 2, maxAdults: 2,
    rates: [{ id: "breakfast", roomId: "double-room", name: "Breakfast included", currency: "NPR",
      basis: "room-night", amountMinor: 540000, meal: "breakfast" }],
  }],
};
const room = property.rooms[0];
const rate = room.rates[0];
const today = "2026-12-03";
const oneNight = { fromDate: today, toDate: "2026-12-04", rooms: 1, adults: 2, children: 0 };

describe("stay dates and example pricing", () => {
  it("uses the Nepal calendar date around local midnight", () => {
    expect(stayToday(new Date("2026-12-02T18:14:59Z"))).toBe("2026-12-02");
    expect(stayToday(new Date("2026-12-02T18:15:00Z"))).toBe(today);
  });

  it("charges one nightly room rate for one night", () => {
    expect(calculateStaySelection(property, room.id, rate.id, oneNight, today).selection)
      .toMatchObject({ nights: 1, totalMinor: 540000, adultAllocation: [2] });
  });

  it("multiplies by nights and identical rooms, independent of guests", () => {
    const preference = { ...oneNight, toDate: "2026-12-06", rooms: 2, adults: 3 };
    expect(calculateStaySelection(property, room.id, rate.id, preference, today).selection)
      .toMatchObject({ nights: 3, totalMinor: 3240000, adultAllocation: [2, 1] });
    expect(calculateStaySelection(property, room.id, rate.id, { ...preference, adults: 4 }, today).selection?.totalMinor)
      .toBe(3240000);
  });

  it("counts calendar nights across months, leap days and New Year", () => {
    expect(stayNights("2026-12-30", "2027-01-02")).toBe(3);
    expect(stayNights("2028-02-28", "2028-03-01")).toBe(2);
    expect(stayNights("2027-03-13", "2027-03-15")).toBe(2);
  });

  it.each([
    ["2026-12-03", "2026-12-03"], ["2026-12-04", "2026-12-03"], ["2026-12-02", "2026-12-04"],
    ["2027-02-30", "2027-03-02"], ["2026-12-03", ""], ["", ""],
  ])("rejects %s through %s for review", (fromDate, toDate) => {
    expect(calculateStaySelection(property, room.id, rate.id, { ...oneNight, fromDate, toDate }, today).error).toMatch(/check-in/);
    if (fromDate || toDate) expect(validStayDates(fromDate, toDate, today)).toBe(false);
  });
});

describe("stay occupancy and option identity", () => {
  it.each([
    [{ rooms: 2, adults: 1 }, /one adult/], [{ rooms: 1, adults: 3 }, /up to 2/],
    [{ rooms: 9, adults: 10 }, /between 1 and 8/], [{ adults: 2.5 }, /between 1 and 8/],
    [{ adults: 17 }, /up to 16/], [{ children: 1 }, /Child occupancy/],
  ])("rejects unsupported occupancy %j", (overrides, message) => {
    expect(calculateStaySelection(property, room.id, rate.id, { ...oneNight, ...overrides }, today).error).toMatch(message);
  });

  it("uses different capacity for the family room", () => {
    const familyRoom = { ...room, id: "family-room", maxAdults: 4, maxGuests: 4,
      rates: [{ ...rate, roomId: "family-room", amountMinor: 720000 }] } as const;
    const family = { ...property, rooms: [familyRoom] } as const;
    expect(calculateStaySelection(family, familyRoom.id, familyRoom.rates[0].id, { ...oneNight, adults: 4 }, today).selection)
      .toMatchObject({ totalMinor: 720000 });
  });

  it("rejects room and rate identifiers outside the selected property and room", () => {
    expect(calculateStaySelection(property, "family-room", rate.id, oneNight, today).error).toMatch(/property/);
    expect(calculateStaySelection(property, room.id, "room-only", oneNight, today).error).toMatch(/rate plan/);
    const differentRoom = { ...property, rooms: [{ ...room, rates: [{ ...rate, roomId: "other" }] }] } as const;
    expect(calculateStaySelection(differentRoom, room.id, rate.id, oneNight, today).error).toMatch(/rate plan/);
  });

  it("flags malformed URL inputs and recovers invalid shared room preferences", () => {
    expect(parseStaySearch({ adults: ["2", "3"], fromDate: "" }, []).invalidCounts).toBe(true);
    expect(parseStaySearch({ rooms: "00", destination: "unsupported" }, []).unknownDestination).toBe(true);
    expect(readStayPreference({ room: "unknown", rate: "room-only", children: "1" }, property, [])).toMatchObject({
      adjusted: true, roomId: room.id, rateId: rate.id, criteria: { rooms: 1, adults: 2, children: 1 },
    });
  });
});
