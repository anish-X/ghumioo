import { z } from "zod";
import type { CategoryId } from "@/config/categories";

type Attribute =
  | { key: string; label: string; options: readonly string[]; multiple?: boolean }
  | { key: string; label: string; maximum: number };

type ServiceContract = {
  unit: string;
  preference: string;
  typeLabel: string;
  types: readonly string[];
  request: readonly Attribute[];
  supplier: readonly Attribute[];
};

const count = (key: string, label: string, maximum = 200): Attribute => ({ key, label, maximum });
const choice = (key: string, label: string, options: readonly string[], multiple = false): Attribute => ({ key, label, options, multiple });
const duration = count("duration", "Service duration (days)", 365);
const hours = count("hours", "Duration (hours)", 24);
const languages = choice("languages", "Service languages", ["Nepali", "English", "Hindi", "Chinese", "French", "German", "Other"], true);
const participants = count("capacity", "Guests per group");
const facilities = choice("facilities", "Facilities", ["Breakfast", "Wi-Fi", "Parking", "Accessible room", "Family rooms"], true);
const transmission = choice("transmission", "Transmission", ["Automatic", "Manual"]);
const route = choice("route", "Service type", ["One way", "Return", "Multi-day", "Multiple stops"]);
const session = choice("session", "Session preference", ["Morning", "Afternoon", "Evening", "Any time"]);
const ticketFields = {
  unit: "Tickets",
  preference: "Admission preference",
  typeLabel: "Admission type",
  request: [session],
  supplier: [count("capacity", "Guests per session", 100_000), choice("sessions", "Operating sessions", ["Morning", "Afternoon", "Evening"], true)],
};
const experienceFields = {
  unit: "Participants",
  preference: "Tour or activity preference",
  typeLabel: "Experience type",
  request: [hours, session],
  supplier: [participants, languages],
};

export const serviceContracts = {
  "hotels-stays": {
    unit: "Rooms", preference: "Room or stay preference", typeLabel: "Property type",
    types: ["Hotel", "Heritage stay", "Guesthouse", "Resort", "Homestay", "Apartment"],
    request: [count("capacity", "Guests per room"), choice("comfort", "Comfort preference", ["Budget", "Mid-range", "Premium"]), facilities],
    supplier: [count("rooms", "Rooms in scope", 100_000), count("capacity", "Guests at full capacity", 100_000), facilities],
  },
  transport: {
    unit: "Transfers", preference: "Transfer preference", typeLabel: "Vehicle preference",
    types: ["Car", "SUV", "Van", "Minibus", "Coach"],
    request: [count("capacity", "Passengers"), route, count("bags", "Luggage pieces")],
    supplier: [count("fleet", "Fleet vehicles", 100_000), count("capacity", "Seats per vehicle"), route],
  },
  "self-drive-cars": {
    unit: "Vehicles", preference: "Vehicle preference", typeLabel: "Vehicle class",
    types: ["Economy", "Compact", "Sedan", "SUV", "4WD", "People carrier"],
    request: [count("capacity", "Seats per vehicle"), transmission, duration],
    supplier: [count("fleet", "Fleet vehicles", 100_000), count("capacity", "Seats per vehicle"), transmission],
  },
  "bus-rentals": {
    unit: "Vehicles", preference: "Charter preference", typeLabel: "Vehicle preference",
    types: ["Minibus", "Coach"],
    request: [count("capacity", "Passengers"), route, count("bags", "Luggage pieces")],
    supplier: [count("fleet", "Fleet vehicles", 100_000), count("capacity", "Seats per vehicle"), route],
  },
  "bike-scooter-rentals": {
    unit: "Vehicles", preference: "Bike or scooter preference", typeLabel: "Vehicle class",
    types: ["Scooter", "Motorcycle", "Mountain bike", "Electric scooter"],
    request: [transmission, duration], supplier: [count("fleet", "Fleet vehicles", 100_000), transmission],
  },
  "tours-experiences": { ...experienceFields, request: [hours, session, choice("languages", "Tour language", ["English","Nepali","Hindi"]), choice("group", "Group preference", ["Private group","Shared group"]), choice("accessibility", "Accessibility requirement", ["Step-free route"])], types: ["Guided sightseeing", "Cultural tour", "Food experience", "Walking tour", "Multi-day tour"] },
  adventure: {
    ...experienceFields,
    types: ["Trekking", "Rafting", "Paragliding", "Bungee jumping", "Zipline", "Mountain biking"],
    request: [...experienceFields.request, choice("level", "Experience level", ["First time", "Some experience", "Experienced"])],
  },
  wildlife: { ...experienceFields, types: ["Jeep safari", "Birdwatching", "Guided nature walk", "Canoe trip"] },
  "attraction-tickets": { ...ticketFields, types: ["General admission", "Guided entry", "Combined ticket"] },
  "club-tickets": { ...ticketFields, types: ["General entry", "Reserved table", "Event entry"] },
  "mela-tickets": { ...ticketFields, types: ["Day entry", "Family admission", "Multi-day pass"] },
  "event-tickets": { ...ticketFields, types: ["General admission", "Reserved seating", "Multi-day pass"] },
  "swimming-pools": { ...ticketFields, types: ["Day pass", "Lap swim", "Family swim", "Private session"] },
  "spa-wellness": {
    unit: "Appointments", preference: "Treatment preference", typeLabel: "Treatment",
    types: ["Massage", "Spa access", "Yoga", "Wellness package"],
    request: [session, count("minutes", "Treatment duration (minutes)", 720)],
    supplier: [count("capacity", "Simultaneous appointments"), languages],
  },
} satisfies Record<CategoryId, ServiceContract>;

export const attributesSchema = z.record(
  z.string().max(24),
  z.union([z.string().max(48), z.number().int().min(1).max(100_000), z.array(z.string().max(48)).min(1).max(12)]),
);
export type ServiceAttributes = z.infer<typeof attributesSchema>;

export const serviceFields = (category: CategoryId, audience: "request" | "supplier"): readonly Attribute[] => {
  const contract = serviceContracts[category];
  return [choice("subtype", contract.typeLabel, contract.types, audience === "supplier"), ...contract[audience]];
};

export function attributesIssue(category: CategoryId, audience: "request" | "supplier", attributes: ServiceAttributes) {
  const fields = serviceFields(category, audience);
  for (const [key, value] of Object.entries(attributes)) {
    const field = fields.find((item) => item.key === key);
    if (!field) return "Check the attributes for this service category.";
    const values = Array.isArray(value) ? value : [value];
    if ("maximum" in field ? typeof value !== "number" || value < 1 || value > field.maximum :
      Boolean(field.multiple) !== Array.isArray(value) ||
      values.some((item) => typeof item !== "string" || !field.options.includes(item)) ||
      new Set(values).size !== values.length) return `Check ${field.label.toLowerCase()} for this service.`;
  }
}
