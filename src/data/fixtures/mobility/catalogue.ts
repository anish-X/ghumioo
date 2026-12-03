import { destinationOption } from "@/config/destinations";
import type { MobilityCategory } from "@/config/categories";
import type { MobilityContent } from "@/features/catalogue/mobility/types";
import { homepageMedia, homepagePhotoCredits } from "../homepage/content";
import highway from "./highway.webp";
import taxi from "./taxi.webp";
import bus from "./bus.webp";
import motorcycle from "./motorcycle.webp";
import compact from "./compact.webp";
import suv from "./suv.webp";
import scooter from "./scooter.webp";
import van from "./van.webp";

const photos = {
  compact: { src: compact, alt: "Illustrative compact hatchback" },
  suv: { src: suv, alt: "Illustrative compact SUV" },
  scooter: { src: scooter, alt: "Illustrative automatic scooter" },
  van: { src: van, alt: "Illustrative passenger van" },
  highway: { src: highway, alt: "Prithvi Highway at Naubise, Nepal" },
  taxi: { src: taxi, alt: "A taxi on a street in Kathmandu" },
  bus: { src: bus, alt: "Tourist buses parked in Pokhara" },
  motorcycle: { src: motorcycle, alt: "A rider on a road in rural Nepal" },
};
const places = {
  ktm: destinationOption("kathmandu"),
  airport: { id: "ktm-airport", label: "Tribhuvan Airport", region: "Kathmandu Valley" },
  pokhara: destinationOption("pokhara"),
  chitwan: destinationOption("chitwan"),
  bhaktapur: destinationOption("bhaktapur"),
};

export const mobilityPhotoCredits = [
  ...homepagePhotoCredits,
  { title: "Suzuki Swift", author: "Vauxford", url: "https://commons.wikimedia.org/wiki/File:2018_Suzuki_Swift_SZ5_Boosterjet_SHVS_1.0_Front.jpg", license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/" },
  { title: "Suzuki Jimny", author: "EurovisionNim", url: "https://commons.wikimedia.org/wiki/File:Suzuki_Jimny,_2020_front_01.jpg", license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/" },
  { title: "Honda Activa", author: "Dkworld9", url: "https://commons.wikimedia.org/wiki/File:Honda_Activa.jpg", license: "CC BY-SA 3.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0/" },
  { title: "Toyota Hiace", author: "Rutger van der Maar", url: "https://commons.wikimedia.org/wiki/File:Toyota_Hiace_front.jpg", license: "CC BY 2.0", licenseUrl: "https://creativecommons.org/licenses/by/2.0/" },
  { title: "Prithvi Highway", author: "Gaurav Dhwaj Khadka", url: "https://commons.wikimedia.org/wiki/File:Prithvi_Highway.jpg", license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/" },
  { title: "Kathmandu taxi", author: "Ralf Lotys (Sicherlich)", url: "https://commons.wikimedia.org/wiki/File:2009-03_Kathmandu_01.jpg", license: "CC BY 3.0", licenseUrl: "https://creativecommons.org/licenses/by/3.0/" },
  { title: "Tourist Bus Park, Pokhara", author: "Anup Sadi", url: "https://commons.wikimedia.org/wiki/File:Tourist_bus_park_pokhara_(3).jpg", license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/" },
  { title: "Road transportation in rural Nepal", author: "Adman Payne", url: "https://commons.wikimedia.org/wiki/File:Road_transportation_in_rural_Nepal.jpg", license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/" },
];

export const mobilityFixtures: Record<MobilityCategory["id"], MobilityContent> = {
  transport: {
    description: "Plan a private airport pickup or a point-to-point ride in Nepal.",
    metadataDescription: "Explore Nepal private transport examples for airport transfers and point-to-point rides. Compare passenger and luggage capacity and NPR trip prices.",
    featuredHeading: "Private transfer examples",
    discoveryHeading: "Explore popular routes",
    hero: photos.taxi,
    places: [places.airport, places.ktm, places.bhaktapur, places.pokhara],
    filters: [
      { id: "route", label: "Route type", options: [{ id: "airport", label: "Airport transfer" }, { id: "point-to-point", label: "Point-to-point" }] },
      { id: "vehicle", label: "Vehicle", options: [{ id: "sedan", label: "Sedan" }, { id: "van", label: "Van" }] },
    ],
    listings: [
      { id: "airport-sedan", title: "Kathmandu airport sedan", origin: "ktm-airport", destination: "kathmandu", reversible: true, filters: ["airport","sedan"], seats: 3, bags: 2, amountMinor: 180000, media: photos.taxi, terms: "Confirm the terminal meeting point and waiting allowance. Share flight details with the operator when arranging the pickup." },
      { id: "airport-van", title: "Kathmandu airport van", origin: "ktm-airport", destination: "kathmandu", reversible: true, filters: ["airport","van"], seats: 7, bags: 6, amountMinor: 320000, media: photos.van, terms: "Confirm vehicle and luggage limits, airport meeting instructions and any extra waiting fees." },
      { id: "valley-ride", title: "Kathmandu–Bhaktapur sedan", origin: "kathmandu", destination: "bhaktapur", reversible: true, filters: ["point-to-point","sedan"], seats: 3, bags: 2, amountMinor: 270000, media: photos.taxi, terms: "Agree on a pickup landmark and drop-off point. Stops and parking can affect the final price." },
      { id: "pokhara-ride", title: "Kathmandu–Pokhara private van", origin: "kathmandu", destination: "pokhara", reversible: true, filters: ["point-to-point","van"], seats: 7, bags: 6, amountMinor: 1680000, media: photos.van, terms: "Confirm pickup, breaks and luggage with the driver. Road and traffic conditions affect journey time." },
    ],
    discovery: [
      { label: "Tribhuvan Airport to Kathmandu", description: "Airport arrivals", origin: "ktm-airport", destination: "kathmandu", media: photos.taxi },
      { label: "Kathmandu to Tribhuvan Airport", description: "Airport departures", origin: "kathmandu", destination: "ktm-airport", media: homepageMedia.kathmandu },
      { label: "Kathmandu to Pokhara", description: "Intercity transfer", origin: "kathmandu", destination: "pokhara", media: photos.highway },
    ],
    planning: "Confirm pickup landmarks, luggage space, waiting time and whether parking and tolls are included.",
    photoCredits: ["Kathmandu taxi", "Toyota Hiace", "Prithvi Highway", "Boudhanath"],
  },
  "self-drive-cars": {
    description: "Compare car classes, pickup cities and sample daily rates for self-drive trips.",
    metadataDescription: "Explore self-drive car rental examples in Nepal. Compare Kathmandu and Pokhara pickups, return locations, transmission and NPR rates per vehicle per day.",
    featuredHeading: "Self-drive car examples",
    discoveryHeading: "Choose a pickup city",
    hero: photos.suv,
    places: [places.ktm, places.pokhara, places.bhaktapur],
    filters: [
      { id: "class", label: "Vehicle class", options: [{ id: "compact", label: "Compact" }, { id: "suv", label: "SUV" }] },
      { id: "transmission", label: "Transmission", options: [{ id: "automatic", label: "Automatic" }, { id: "manual", label: "Manual" }] },
    ],
    listings: [
      { id: "kathmandu-compact", title: "Kathmandu compact automatic", origin: "kathmandu", alternateReturn: "pokhara", filters: ["compact","automatic"], seats: 5, bags: 2, transmission: "Automatic", minimumAge: 21, amountMinor: 480000, media: photos.compact, terms: "Example minimum age is 21. Confirm licence acceptance, deposit, insurance excess, mileage and any one-way fee." },
      { id: "kathmandu-suv", title: "Kathmandu manual SUV", origin: "kathmandu", filters: ["suv","manual"], seats: 5, bags: 4, transmission: "Manual", minimumAge: 25, amountMinor: 790000, media: photos.suv, terms: "Example minimum age is 25. Ask about road restrictions, insurance, fuel and deposit before choosing a vehicle." },
      { id: "pokhara-compact", title: "Pokhara compact manual", origin: "pokhara", alternateReturn: "kathmandu", filters: ["compact","manual"], seats: 5, bags: 2, transmission: "Manual", minimumAge: 21, amountMinor: 440000, media: photos.compact, terms: "Example minimum age is 21. Confirm mileage, fuel policy and the documents needed at pickup." },
      { id: "bhaktapur-suv", title: "Bhaktapur automatic SUV", origin: "bhaktapur", filters: ["suv","automatic"], seats: 5, bags: 3, transmission: "Automatic", minimumAge: 25, amountMinor: 760000, media: photos.suv, terms: "Example minimum age is 25. Confirm licence, deposit and the pickup point outside pedestrian areas." },
    ],
    discovery: [
      { label: "Kathmandu", description: "City pickup and return", origin: "kathmandu", media: homepageMedia.kathmandu },
      { label: "Pokhara", description: "Gandaki pickup", origin: "pokhara", media: homepageMedia.phewa },
      { label: "Bhaktapur", description: "Valley pickup", origin: "bhaktapur", media: homepageMedia.bhaktapur },
    ],
    planning: "Confirm licence acceptance, deposit, insurance excess, mileage and one-way fees with the rental operator.",
    photoCredits: ["Suzuki Swift", "Suzuki Jimny", "Phewa Lake", "Bhaktapur Durbar Square", "Boudhanath"],
  },
  "bus-rentals": {
    description: "Plan a charter for your group with route and seating requirements up front.",
    metadataDescription: "Explore Nepal bus charter examples for groups. Compare minibus and coach seating, route coverage and sample NPR prices per trip.",
    featuredHeading: "Group charter examples",
    discoveryHeading: "Explore charter routes",
    hero: photos.bus,
    places: [places.ktm, places.pokhara, places.chitwan, places.bhaktapur],
    filters: [
      { id: "class", label: "Vehicle class", options: [{ id: "minibus", label: "Minibus" }, { id: "coach", label: "Coach" }] },
    ],
    listings: [
      { id: "pokhara-coach", title: "Kathmandu–Pokhara coach", origin: "kathmandu", destination: "pokhara", reversible: true, filters: ["coach"], seats: 35, bags: 25, amountMinor: 4900000, media: photos.bus, terms: "Example is a one-way charter with driver. Confirm stopovers, luggage hold, tolls and parking on a custom quotation." },
      { id: "pokhara-minibus", title: "Kathmandu–Pokhara minibus", origin: "kathmandu", destination: "pokhara", reversible: true, filters: ["minibus"], seats: 16, bags: 12, amountMinor: 3350000, media: photos.van, terms: "Example is a one-way charter with driver. Confirm luggage, meeting point and stops with the operator." },
      { id: "chitwan-coach", title: "Kathmandu–Chitwan coach", origin: "kathmandu", destination: "chitwan", reversible: true, filters: ["coach"], seats: 42, bags: 30, amountMinor: 5200000, media: photos.bus, terms: "Confirm accessibility, loading space and the route before requesting a final quotation." },
      { id: "valley-minibus", title: "Kathmandu Valley minibus", origin: "kathmandu", destination: "bhaktapur", reversible: true, filters: ["minibus"], seats: 18, bags: 10, amountMinor: 1580000, media: photos.van, terms: "Arrange pickup and drop-off near vehicle-accessible gates and allow for parking charges." },
    ],
    discovery: [
      { label: "Kathmandu to Pokhara", description: "Intercity charters", origin: "kathmandu", destination: "pokhara", media: homepageMedia.phewa },
      { label: "Kathmandu to Chitwan", description: "Group and school trips", origin: "kathmandu", destination: "chitwan", media: homepageMedia.chitwan },
      { label: "Kathmandu to Bhaktapur", description: "Valley outings", origin: "kathmandu", destination: "bhaktapur", media: homepageMedia.bhaktapur },
    ],
    planning: "Include scheduled stops, return legs, accessibility needs and luggage when requesting a group quotation.",
    photoCredits: ["Tourist Bus Park, Pokhara", "Toyota Hiace", "Phewa Lake", "Bhaktapur Durbar Square", "Chitwan rhinoceros"],
  },
  "bike-scooter-rentals": {
    description: "Explore scooter and motorcycle rentals by pickup city, class and daily rate.",
    metadataDescription: "Explore Nepal bike and scooter rental examples. Compare pickup and return, automatic scooters, manual motorcycles and NPR rates per vehicle per day.",
    featuredHeading: "Bike and scooter examples",
    discoveryHeading: "Explore pickup locations",
    hero: photos.motorcycle,
    places: [places.ktm, places.pokhara, places.bhaktapur],
    filters: [
      { id: "class", label: "Vehicle type", options: [{ id: "scooter", label: "Scooter" }, { id: "motorcycle", label: "Motorcycle" }] },
      { id: "transmission", label: "Transmission", options: [{ id: "automatic", label: "Automatic" }, { id: "manual", label: "Manual" }] },
    ],
    listings: [
      { id: "pokhara-scooter", title: "Pokhara automatic scooter", origin: "pokhara", filters: ["scooter","automatic"], seats: 2, transmission: "Automatic", minimumAge: 18, amountMinor: 140000, media: photos.scooter, terms: "Example minimum age is 18. Confirm the required licence class, helmet provision and deposit." },
      { id: "kathmandu-bike", title: "Kathmandu manual motorcycle", origin: "kathmandu", alternateReturn: "pokhara", filters: ["motorcycle","manual"], seats: 2, transmission: "Manual", minimumAge: 21, amountMinor: 285000, media: photos.motorcycle, terms: "Example minimum age is 21. Confirm licence, insurance, road restrictions and collection arrangements." },
      { id: "kathmandu-scooter", title: "Kathmandu city scooter", origin: "kathmandu", filters: ["scooter","automatic"], seats: 2, transmission: "Automatic", minimumAge: 18, amountMinor: 160000, media: photos.scooter, terms: "Example minimum age is 18. Ask about helmet fit, deposit and fuel policy." },
      { id: "bhaktapur-bike", title: "Bhaktapur manual motorcycle", origin: "bhaktapur", filters: ["motorcycle","manual"], seats: 2, transmission: "Manual", minimumAge: 21, amountMinor: 245000, media: photos.motorcycle, terms: "Example minimum age is 21. Confirm rider and passenger equipment, mileage and return instructions." },
    ],
    discovery: [
      { label: "Pokhara", description: "Lakeside pickup", origin: "pokhara", media: homepageMedia.phewa },
      { label: "Kathmandu", description: "City pickup", origin: "kathmandu", media: homepageMedia.kathmandu },
      { label: "Bhaktapur", description: "Valley pickup", origin: "bhaktapur", media: homepageMedia.bhaktapur },
    ],
    planning: "Check the licence class, helmet provision, deposit and insurance before arranging your rental.",
    photoCredits: ["Road transportation in rural Nepal", "Honda Activa", "Phewa Lake", "Boudhanath", "Bhaktapur Durbar Square"],
  },
};
