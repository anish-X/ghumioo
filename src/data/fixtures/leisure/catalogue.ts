import { destinationOption } from "@/config/destinations";
import type { LeisureCategory } from "@/config/categories";
import type { LeisureContent } from "@/features/catalogue/leisure/types";
import { homepageMedia, homepagePhotoCredits } from "../homepage/content";
import pool from "./pool.webp";
import courtyard from "./courtyard.webp";
import lanes from "./lanes.webp";
import spa from "./spa.webp";
import yoga from "./yoga.webp";

const photos = {
  pool: { src: pool, alt: "An outdoor hotel pool in Pokhara" },
  courtyard: { src: courtyard, alt: "A courtyard pool in Kathmandu" },
  lanes: { src: lanes, alt: "Illustrative indoor swimming lanes" },
  spa: { src: spa, alt: "Illustrative spa treatment room" },
  yoga: { src: yoga, alt: "A yoga group near Begnas, Nepal" },
};

const places = {
  kathmandu: { ...destinationOption("kathmandu"), media: homepageMedia.kathmandu },
  pokhara: { ...destinationOption("pokhara"), media: homepageMedia.phewa },
  bhaktapur: { ...destinationOption("bhaktapur"), media: homepageMedia.bhaktapur },
};

export const leisurePhotoCredits = [
  ...homepagePhotoCredits,
  { title: "Pokhara hotel pool", author: "Gerd Eichmann", url: "https://commons.wikimedia.org/wiki/File:Pokhara-04-Hotel_Barahi-Pool-2013-gje.jpg", license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/" },
  { title: "Kathmandu hotel pool", author: "Stupahall", url: "https://commons.wikimedia.org/wiki/File:SWIMMING_POOL.JPG", license: "CC BY-SA 3.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0/" },
  { title: "Swimming laps", author: "Artem Verbo", url: "https://commons.wikimedia.org/wiki/File:Swimming_laps_(Unsplash_rAyIvNqlwCY).jpg", license: "CC0", licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/" },
  { title: "Amantaka massage room, Laos", author: "Basile Morin", url: "https://commons.wikimedia.org/wiki/File:Spa_massage_parlor_in_Amantaka_luxury_Resort_%26_Hotel_in_Luang_Prabang_Laos.jpg", license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/" },
  { title: "Group yoga at Begnas", author: "Yogacharya Rajendra", url: "https://commons.wikimedia.org/wiki/File:Group_Yogasana_at_Begnas_Yoga_%26_Retreat.jpg", license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/" },
];

export const leisureFixtures: Record<LeisureCategory["id"], LeisureContent> = {
  "swimming-pools": {
    hero: photos.pool,
    description: "Find ideas for outdoor pool days, family swims and indoor lanes.",
    metadataDescription: "Explore Nepal swimming pool ideas in Kathmandu and Pokhara. Compare day passes, timed entry and example adult and child ticket prices.",
    keywordLabel: "Pool or venue", placeholder: "Try a hotel pool",
    browseHeading: "Browse pool experiences", featuredHeading: "Pool pass ideas", destinationHeading: "Find pools by destination",
    formats: [
      { id: "hotel-pool", label: "Hotel pools", icon: "building" },
      { id: "outdoor", label: "Outdoor pools", icon: "sun" },
      { id: "family", label: "Family swims", icon: "waves" },
      { id: "lap", label: "Lap swimming", icon: "clock" },
    ],
    facet: { id: "access", label: "Pass type", options: [{ id: "day-pass", label: "Day pass" }, { id: "timed-entry", label: "Timed entry" }] },
    destinations: [places.kathmandu, places.pokhara],
    examples: [
      {
        kind: "pool", id: "pokhara-hotel", title: "Pokhara hotel pool day pass", destination: "pokhara", area: "Lakeside",
        format: "hotel-pool", access: "day-pass", periods: ["morning", "afternoon"], maxGuests: 8,
        amountMinor: 120000, childAmountMinor: 70000, media: photos.pool,
        terms: "Example day access includes the pool and changing area. Confirm towel hire, child supervision and pool opening hours with the venue.",
      },
      {
        kind: "pool", id: "kathmandu-courtyard", title: "Kathmandu courtyard swim", destination: "kathmandu", area: "Lazimpat",
        format: "outdoor", access: "day-pass", periods: ["morning", "afternoon"], maxGuests: 4, amountMinor: 95000,
        media: photos.courtyard, terms: "This example is for adults. Confirm outdoor pool access, weather closures and locker rules with the venue.",
      },
      {
        kind: "pool", id: "kathmandu-family", title: "Kathmandu family swim session", destination: "kathmandu", area: "Kathmandu Valley",
        format: "family", access: "timed-entry", periods: ["afternoon"], maxGuests: 6,
        amountMinor: 85000, childAmountMinor: 45000, media: photos.courtyard,
        terms: "Example entry is for one afternoon session. Children need adult supervision. Confirm child age bands, swimwear and changing facilities.",
      },
      {
        kind: "pool", id: "pokhara-laps", title: "Pokhara indoor lap swim", destination: "pokhara", area: "Pokhara city",
        format: "lap", access: "timed-entry", periods: ["morning"], maxGuests: 2, amountMinor: 65000,
        media: photos.lanes, terms: "This adult lane example covers one hour. Confirm shared lanes, swimming ability requirements and cap rules.",
      },
    ],
    planning: "Check the pass window, swimwear rules, child supervision and which towels or facilities are included.",
    photoCredits: ["Pokhara hotel pool", "Kathmandu hotel pool", "Swimming laps", "Boudhanath", "Phewa Lake"],
  },
  "spa-wellness": {
    hero: photos.yoga,
    description: "Explore massages, spa rituals, yoga and meditation across Nepal.",
    metadataDescription: "Explore Nepal spa and wellness ideas by treatment, preferred time and duration. Compare example NPR prices per guest for massage, spa rituals, yoga and meditation.",
    keywordLabel: "Treatment or venue", placeholder: "Try a massage",
    browseHeading: "Browse treatments", featuredHeading: "Wellness ideas", destinationHeading: "Explore wellness destinations",
    formats: [
      { id: "massage", label: "Massage", icon: "hand" },
      { id: "ritual", label: "Spa rituals", icon: "sparkles" },
      { id: "yoga", label: "Yoga", icon: "leaf" },
      { id: "meditation", label: "Meditation", icon: "flower" },
    ],
    facet: { id: "duration", label: "Duration", options: [{ id: "under-hour", label: "Under 60 minutes" }, { id: "hour-plus", label: "60 minutes or more" }] },
    destinations: [places.kathmandu, places.pokhara, places.bhaktapur],
    examples: [
      {
        kind: "wellness", id: "kathmandu-massage", title: "Kathmandu relaxation massage", destination: "kathmandu", area: "Thamel",
        format: "massage", duration: 60, periods: ["afternoon", "evening"], maxGuests: 2, amountMinor: 320000, media: photos.spa,
        inclusions: "A 60-minute massage and a short consultation about comfort and pressure.",
        terms: "Confirm arrival time, products used and whether two guests can be seen at the same time.",
      },
      {
        kind: "wellness", id: "pokhara-yoga", title: "Pokhara lakeside yoga", destination: "pokhara", area: "Begnas area",
        format: "yoga", duration: 45, periods: ["morning"], maxGuests: 8, amountMinor: 120000, media: photos.yoga,
        inclusions: "A guided small-group yoga session with a mat.",
        terms: "Check the meeting point, the class level and whether mats are supplied.",
      },
      {
        kind: "wellness", id: "pokhara-ritual", title: "Pokhara spa ritual", destination: "pokhara", area: "Lakeside",
        format: "ritual", duration: 90, periods: ["afternoon"], maxGuests: 2, amountMinor: 490000, media: photos.spa,
        inclusions: "A foot soak, body scrub and quiet rest period within the 90-minute session.",
        terms: "Confirm product ingredients, shower facilities and the exact treatment sequence.",
      },
      {
        kind: "wellness", id: "bhaktapur-meditation", title: "Bhaktapur guided meditation", destination: "bhaktapur", area: "Old town",
        format: "meditation", duration: 30, periods: ["morning", "evening"], maxGuests: 6, amountMinor: 90000, media: homepageMedia.bhaktapur,
        inclusions: "A 30-minute guided group session with a seat or cushion.",
        terms: "Confirm instruction language, seating options and arrival time.",
      },
    ],
    planning: "Confirm treatment length, what the session includes, arrival time and whether your party can attend together.",
    photoCredits: ["Amantaka massage room, Laos", "Group yoga at Begnas", "Boudhanath", "Phewa Lake", "Bhaktapur Durbar Square"],
  },
};
