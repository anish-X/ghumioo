import { z } from "zod";

export const hotelReconfirmation = "Reconfirm availability and exact dates before booking.";
export const hotelSchedules = ["Check-in from 2 pm · Check-out by 11 am", "Check-in from 3 pm · Check-out by noon"] as const;
export const hotelClasses = ["Hotel", "Guesthouse", "Lodge"] as const;
export const hotelAmenities = ["None stated", "Wi-Fi", "Hot water", "Air conditioning", "Parking"] as const;
export const hotelCancellation = ["Free cancellation until 48 hours before check-in", "Non-refundable", "Free cancellation until 24 hours before check-in"] as const;
export const chargeBases = ["Per room per night", "Per room per stay", "Per night", "Per booking"] as const;
export const hotelFeeTypes = ["No additional charge", "Service charge", "Cleaning charge"] as const;
export const hotelTaxModes = ["Included in the quoted rate", "Charged separately"] as const;
export const hotelStandardTerms = "Standard accommodation terms.";
export const hotelInclusions = ["", "Linen and towels included."] as const;
export const hotelExclusions = ["", "Transfers excluded.", "Personal expenses excluded."] as const;

const hotelChoices = {
  classification: z.enum(hotelClasses),
  amenity: z.enum(hotelAmenities),
  schedule: z.enum(hotelSchedules),
  cancellation: z.enum(hotelCancellation),
  feeType: z.enum(hotelFeeTypes),
  feeBasis: z.enum(chargeBases),
  taxMode: z.enum(hotelTaxModes),
  taxBasis: z.enum(chargeBases),
};
const capacity = z.number().int().min(0).max(200);
const amount = z.number().int().min(0).max(100_000_000_000);

export const hotelDraftSchema = z.strictObject({
  ...hotelChoices,
  adults: z.string().max(3),
  children: z.string().max(3),
  tax: z.string().max(16),
});
export const hotelOfferSchema = z.strictObject({
  ...hotelChoices,
  adults: capacity.min(1),
  children: capacity,
  rateMinor: amount.min(1),
  feeMinor: amount,
  taxMinor: amount,
});

export type HotelDraft = z.infer<typeof hotelDraftSchema>;
export type HotelOffer = z.infer<typeof hotelOfferSchema>;
export type HotelGuests = { adults: number; children: number };
export const initialHotelDraft: HotelDraft = {
  classification: "Hotel", amenity: "None stated", schedule: hotelSchedules[0], cancellation: hotelCancellation[0],
  adults: "", children: "0", feeType: "No additional charge", feeBasis: "Per booking",
  taxMode: hotelTaxModes[0], taxBasis: "Per booking", tax: "",
};

export function hotelChargeTotal(amountMinor: number, basis: HotelOffer["feeBasis"], rooms: number, nights: number) {
  const units = { "Per room per night": rooms * nights, "Per room per stay": rooms, "Per night": nights, "Per booking": 1 };
  return amountMinor * units[basis];
}

export function hotelRoomOccupancy(value: string) {
  return /^\d{1,3}$/.test(value) && Number(value) <= 200 ? Number(value) : undefined;
}
