import { destinationOption } from "@/config/destinations";
import { homepageMedia as media, homepagePhotoCredits } from "../homepage/content";
import type { ExperienceCategory, ExperienceCategoryContent } from "@/features/catalogue/experiences/types";
import { potteryPhotoCredit } from "../listings/tours";
import bardiya from "./bardiya.webp";
import koshiTappu from "./koshi-tappu.webp";
import rapti from "./rapti.webp";

export const wildlifeMedia = {
  bardiya: { src: bardiya, alt: "The Khaura River winding through the forest in Bardiya National Park" },
  koshiTappu: { src: koshiTappu, alt: "A little pratincole on the banks of the Koshi River" },
  rapti: { src: rapti, alt: "The Rapti River near Chitwan National Park" },
};

export const experiencePhotoCredits = [
  ...homepagePhotoCredits,
  potteryPhotoCredit,
  {
    title: "Khaura River in Bardiya", author: "Shadow Ayush",
    url: "https://commons.wikimedia.org/wiki/File:Aerial_shot_of_the_Khaura_River_and_the_tree_canopy,_Bardiya_National_Park.jpg",
    license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
  },
  {
    title: "Little Watcher by the River", author: "Nishant Sharma Parajuli",
    url: "https://commons.wikimedia.org/wiki/File:Little_Watcher_by_the_River.jpg",
    license: "CC0 1.0", licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
  },
  {
    title: "Rapti River near Chitwan", author: "Silu0211",
    url: "https://commons.wikimedia.org/wiki/File:Chitwan_National_Park_(Rapti_River).jpg",
    license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
  },
];

export const experienceFixtures: Record<ExperienceCategory["id"], ExperienceCategoryContent> = {
  "tours-experiences": {
    description: "Find heritage walks, lakeside outings and village day trips across Nepal.",
    metadataDescription: "Explore Nepal tour ideas from Boudhanath and Bhaktapur heritage walks to Pokhara lakeside outings and Bandipur village visits.",
    keywordPlaceholder: "Try a heritage walk",
    hero: media.bhaktapur,
    activityHeading: "Browse by experience",
    activities: [
      { id: "heritage", label: "Heritage walks", icon: "landmark" },
      { id: "scenic", label: "Scenic walks", icon: "walk" },
      { id: "village", label: "Village visits", icon: "village" },
      { id: "day-trip", label: "Day trips", icon: "compass" },
    ],
    destinationHeading: "Explore by destination",
    destinations: [
      { ...destinationOption("kathmandu"), media: media.kathmandu },
      { ...destinationOption("bhaktapur"), media: media.bhaktapur },
      { ...destinationOption("pokhara"), media: media.phewa },
      { ...destinationOption("bandipur"), media: media.bandipur },
    ],
    listingHeading: "Popular tours and experiences",
    filters: [
      { id: "duration", label: "Duration", options: [{ id: "short", label: "Under 4 hours" }, { id: "long", label: "4 hours or more" }] },
      { id: "language", label: "Guide language", options: [{ id: "english", label: "English" }, { id: "nepali", label: "Nepali" }] },
    ],
    listings: [
      {
        id: "boudhanath-walk", title: "Boudhanath heritage walk", destination: "kathmandu", activity: "heritage", duration: "Half day",
        durationMinutes: 240, maxGuests: 8, media: media.kathmandu, amountMinor: 220000, filters: ["long", "english", "nepali"],
        description: "Begin near the stupa and explore the surrounding lanes and courtyards on foot.",
        terms: "Example inclusions cover a walking guide. Allow separately for site entry, food and transport.",
      },
      {
        id: "phewa-walk", title: "Phewa lakeside walk", destination: "pokhara", activity: "scenic", duration: "2 hours",
        durationMinutes: 120, maxGuests: 12, media: media.phewa, amountMinor: 180000, filters: ["short", "english", "nepali"],
        description: "Follow the lakefront from Lakeside, with stops for views and photographs.",
        terms: "The example starts in Lakeside. Boat hire and meals are separate.",
      },
      {
        id: "bhaktapur-walk", title: "Bhaktapur old-town walk", destination: "bhaktapur", activity: "heritage", duration: "3 hours",
        durationMinutes: 180, maxGuests: 8, media: media.bhaktapur, amountMinor: 210000, filters: ["short", "english"],
        description: "Meet near Durbar Square and walk through the old town’s squares and pottery lanes.",
        terms: "Allow for uneven paving and a separate old-town entry fee.",
      },
      {
        id: "bandipur-village", title: "Bandipur village visit", destination: "bandipur", activity: "village", duration: "3 hours",
        durationMinutes: 180, maxGuests: 10, media: media.bandipur, amountMinor: 240000, filters: ["short", "nepali"],
        description: "Walk the bazaar and climb to a viewpoint above the village.",
        terms: "The example begins in Bandipur and includes sections on steps and sloping paths.",
      },
      {
        id: "bhaktapur-day-trip", title: "Bhaktapur heritage day trip", destination: "bhaktapur", activity: "day-trip", duration: "6 hours",
        durationMinutes: 360, maxGuests: 6, media: media.bhaktapur, amountMinor: 390000, filters: ["long", "english", "nepali"],
        description: "Spend a day around Bhaktapur’s courtyards, pottery workshops and markets.",
        terms: "The example covers a guide and time for lunch. Entry, meals and transfers are separate.",
      },
    ],
    planning: {
      title: "Plan around your guide and meeting point",
      description: "Check the guide language, walking time, where the tour starts and which entry fees or transfers are included.",
    },
    photoCredits: ["Phewa Lake", "Mountains and Phewa", "Bhaktapur Durbar Square", potteryPhotoCredit.title, "Boudhanath", "Bandipur main street"],
  },
  adventure: {
    description: "Find treks, day hikes, paddles and rides in Nepal’s hills and mountains.",
    metadataDescription: "Explore Nepal adventure ideas including Annapurna treks, Ghandruk hikes, Phewa Lake paddling and Bhaktapur cycling. Compare difficulty and example prices.",
    keywordPlaceholder: "Try trekking",
    hero: media.annapurna,
    activityHeading: "Browse outdoor activities",
    activities: [
      { id: "trek", label: "Trekking", icon: "mountain" },
      { id: "hike", label: "Day hikes", icon: "walk" },
      { id: "paddle", label: "Paddling", icon: "waves" },
      { id: "cycle", label: "Cycling", icon: "bike" },
    ],
    destinationHeading: "Where to go outdoors",
    destinations: [
      { ...destinationOption("annapurna"), media: media.poonHill },
      { ...destinationOption("ghandruk"), media: media.lodge },
      { ...destinationOption("pokhara"), media: media.phewa },
      { ...destinationOption("bhaktapur"), media: media.bhaktapur },
    ],
    listingHeading: "Explore adventure activities",
    filters: [
      { id: "difficulty", label: "Difficulty", options: [{ id: "easy", label: "Easy" }, { id: "moderate", label: "Moderate" }, { id: "challenging", label: "Challenging" }] },
    ],
    listings: [
      {
        id: "poon-hill-trek", title: "Poon Hill sunrise trek", destination: "annapurna", activity: "trek", duration: "3 days",
        durationMinutes: 4320, maxGuests: 8, media: media.poonHill, amountMinor: 1840000, filters: ["challenging"],
        description: "A multi-day route through the Annapurna foothills with an early climb to Poon Hill.",
        terms: "The example assumes experience with long days on steep trails. Check permits, lodging and gear with the operator.",
      },
      {
        id: "ghandruk-hike", title: "Ghandruk foothills hike", destination: "ghandruk", activity: "hike", duration: "6 hours",
        durationMinutes: 360, maxGuests: 8, media: media.lodge, amountMinor: 520000, filters: ["moderate"],
        description: "A guided walk through stone paths and terraced hillsides around Ghandruk.",
        terms: "Expect stairs and uneven trail surfaces. Ask about shoes, drinking water and transport to the trailhead.",
      },
      {
        id: "phewa-paddle", title: "Phewa Lake paddle", destination: "pokhara", activity: "paddle", duration: "2 hours",
        durationMinutes: 120, maxGuests: 4, media: media.phewa, amountMinor: 320000, filters: ["easy"],
        description: "A short paddle near the lakeshore with an orientation before setting out.",
        terms: "Confirm swimming requirements, flotation equipment and weather policies with an operator.",
      },
      {
        id: "bhaktapur-ride", title: "Bhaktapur countryside ride", destination: "bhaktapur", activity: "cycle", duration: "4 hours",
        durationMinutes: 240, maxGuests: 6, media: media.bhaktapur, amountMinor: 460000, filters: ["moderate"],
        description: "A ride from Bhaktapur through village roads and the valley’s agricultural outskirts.",
        terms: "Confident cycling on mixed roads is expected. Confirm bike fit, helmet provision and route conditions.",
      },
    ],
    planning: {
      title: "Check difficulty and equipment",
      description: "Confirm fitness and age requirements, what gear the operator supplies, and how weather or route conditions affect the trip.",
    },
    photoCredits: ["Mountains and Phewa", "Sunrise from Poon Hill", "Ghandruk guesthouse", "Phewa Lake", "Bhaktapur Durbar Square"],
  },
  wildlife: {
    description: "Explore Nepal’s national parks, river habitats and wetlands with a guide.",
    metadataDescription: "Explore Nepal wildlife through safari, birdwatching and nature walk ideas for Chitwan, Bardiya and Koshi Tappu, with sample per-guest prices.",
    keywordPlaceholder: "Try birdwatching",
    hero: wildlifeMedia.bardiya,
    activityHeading: "Ways to see wildlife",
    activities: [
      { id: "jeep", label: "Jeep safaris", icon: "car" },
      { id: "birding", label: "Birdwatching", icon: "bird" },
      { id: "nature-walk", label: "Nature walks", icon: "trees" },
      { id: "canoe", label: "Canoe outings", icon: "boat" },
    ],
    destinationHeading: "Explore parks and reserves",
    destinations: [
      { ...destinationOption("chitwan"), label: "Chitwan National Park", media: media.chitwan },
      { ...destinationOption("bardiya"), media: wildlifeMedia.bardiya },
      { ...destinationOption("koshi-tappu"), media: wildlifeMedia.koshiTappu },
    ],
    listingHeading: "Explore wildlife experiences",
    filters: [
      { id: "session", label: "Session", options: [{ id: "morning", label: "Morning" }, { id: "afternoon", label: "Afternoon" }, { id: "full-day", label: "Full day" }] },
    ],
    listings: [
      {
        id: "chitwan-jeep", title: "Chitwan wildlife outing", destination: "chitwan", activity: "jeep", duration: "Half day",
        durationMinutes: 240, maxGuests: 6, media: media.chitwan, amountMinor: 420000, filters: ["afternoon"],
        description: "An example afternoon drive through forest and grassland with a wildlife guide.",
        terms: "Allow separately for park entry. Sightings depend on wildlife movement and conditions.",
      },
      {
        id: "bardiya-jeep", title: "Bardiya forest safari", destination: "bardiya", activity: "jeep", duration: "Full day",
        durationMinutes: 480, maxGuests: 6, media: wildlifeMedia.bardiya, amountMinor: 760000, filters: ["full-day"],
        description: "A day among forest tracks and river viewpoints in Bardiya.",
        terms: "Check park entry, route access and food arrangements with the operator.",
      },
      {
        id: "koshi-birding", title: "Koshi Tappu birdwatching", destination: "koshi-tappu", activity: "birding", duration: "3 hours",
        durationMinutes: 180, maxGuests: 8, media: wildlifeMedia.koshiTappu, amountMinor: 360000, filters: ["morning"],
        description: "A morning walk along the wetlands and riverbanks with a guide.",
        terms: "Bring binoculars if available. Confirm reserve entry and access conditions before travelling.",
      },
      {
        id: "rapti-canoe", title: "Rapti River canoe outing", destination: "chitwan", activity: "canoe", duration: "2 hours",
        durationMinutes: 120, maxGuests: 5, media: wildlifeMedia.rapti, amountMinor: 280000, filters: ["morning"],
        description: "An example morning canoe trip focused on the river and its banks.",
        terms: "Confirm flotation equipment, age rules, park entry and river conditions.",
      },
      {
        id: "bardiya-walk", title: "Bardiya riverside nature walk", destination: "bardiya", activity: "nature-walk", duration: "3 hours",
        durationMinutes: 180, maxGuests: 5, media: wildlifeMedia.bardiya, amountMinor: 380000, filters: ["morning"],
        description: "A guided walk from the park’s edge towards river and forest observation points.",
        terms: "Follow the guide’s instructions on approach and distance. Confirm walking access and fees.",
      },
    ],
    planning: {
      title: "Check access and park entry",
      description: "Confirm entry fees, permitted routes and guide requirements before travelling. Follow your guide’s instructions around wildlife.",
    },
    photoCredits: ["Chitwan rhinoceros", "Khaura River in Bardiya", "Little Watcher by the River", "Rapti River near Chitwan"],
  },
};
