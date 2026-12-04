import { destinationOption } from "@/config/destinations";
import { homepageMedia as media, homepagePhotoCredits } from "../homepage/content";
import type { TicketBatchCategory } from "@/config/categories";
import type { TicketContent } from "@/features/catalogue/tickets/types";
import thamel from "./thamel.webp";
import jatra from "./jatra.webp";
import music from "./music.webp";

export const thamelMedia = { src: thamel, alt: "Thamel’s streets after dark in Kathmandu" };
const festival = { src: jatra, alt: "Crowds at Indra Jatra in Kathmandu Durbar Square" };
const stage = { src: music, alt: "A band performing live in Kathmandu" };

export const ticketPhotoCredits = [
  ...homepagePhotoCredits,
  { title: "Thamel at Night", author: "Saddam Hussain Ansari", url: "https://commons.wikimedia.org/wiki/File:Thamel_at_Night_-_Kathmandu,_Nepal_(20).jpg", license: "CC BY 4.0", licenseUrl: "https://creativecommons.org/licenses/by/4.0/" },
  { title: "Indra Jatra at Kathmandu Durbar Square", author: "Shadow Ayush", url: "https://commons.wikimedia.org/wiki/File:Indra_Jatra,_Kathmandu_Durbar_Square.jpg", license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/" },
  { title: "Kathmandu Rock Band", author: "NaturalSoundsYEAH!", url: "https://commons.wikimedia.org/wiki/File:Kathmandu_Rock_Band.jpg", license: "CC BY-SA 4.0", licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/" },
];

const places = {
  kathmandu: { ...destinationOption("kathmandu"), media: media.kathmandu },
  bhaktapur: { ...destinationOption("bhaktapur"), media: media.bhaktapur },
  pokhara: { ...destinationOption("pokhara"), media: media.phewa },
  bandipur: { ...destinationOption("bandipur"), media: media.bandipur },
  thamel: { ...destinationOption("thamel"), region: "Kathmandu", media: thamelMedia },
  lakeside: { ...destinationOption("lakeside"), region: "Pokhara", media: media.phewa },
};

export const ticketFixtures: Record<TicketBatchCategory["id"], TicketContent> = {
  "attraction-tickets": {
    hero: media.bhaktapur,
    description: "Explore heritage sites, museums, gardens and viewpoints across Nepal.",
    metadataDescription: "Explore Nepal attraction ticket ideas for heritage sites, museums, gardens and viewpoints. Compare sample admission tiers and NPR prices.",
    keywordLabel: "Attraction or venue", placeholder: "Try a museum",
    dateLabel: "Visit date",
    formatLabel: "Attraction type", resultsDescription: "Browse attractions across Nepal", relatedHeading: "Related attractions",
    browseHeading: "Browse by attraction",
    featuredHeading: "Attraction ideas", destinationHeading: "Find attractions by destination",
    types: [
      { id: "heritage", label: "Heritage sites", icon: "landmark" },
      { id: "museum", label: "Museums", icon: "gallery" },
      { id: "garden", label: "Parks & gardens", icon: "trees" },
      { id: "viewpoint", label: "Viewpoints", icon: "mountain" },
    ],
    facet: { id: "validity", label: "Entry validity", options: [
      { id: "timed-entry", label: "Timed entry" }, { id: "day-entry", label: "Day entry" },
    ] },
    destinations: [places.kathmandu, places.bhaktapur, places.pokhara, places.bandipur],
    listings: [
      {
        id: "bhaktapur-heritage", title: "Bhaktapur heritage square pass", destination: "bhaktapur",
        venue: "Durbar Square area", type: "heritage", facet: "day-entry", admission: "One daytime entry",
        tier: "General admission", amountMinor: 85000, media: media.bhaktapur,
        terms: "The example covers one entry. Confirm the gate, any visitor fee categories and included sites with the venue.",
        detail: {
          id: "demo-attraction-001", slug: "bhaktapur-heritage-square-pass", packageId: "general-admission",
          overview: "Plan a daytime visit to the Durbar Square area in Bhaktapur. The example pass covers one entry.",
          photoCredit: "Bhaktapur Durbar Square",
          conditions: { eligibility: "Confirm visitor fee categories with the venue.", inclusions: ["One daytime entry"] },
        },
      },
      {
        id: "kathmandu-museum", title: "Kathmandu museum entry", destination: "kathmandu",
        venue: "Kathmandu heritage district", type: "museum", facet: "timed-entry", admission: "Timed gallery entry",
        tier: "General admission", amountMinor: 65000, media: media.kathmandu,
        terms: "The sample ticket covers one gallery visit. Confirm slot timing, last entry and photography rules.",
        detail: {
          id: "demo-attraction-002", slug: "kathmandu-museum-entry", packageId: "general-admission",
          overview: "Explore an example museum visit in Kathmandu’s heritage district. This ticket covers one gallery visit.",
          photoCredit: "Boudhanath",
          conditions: { inclusions: ["One gallery visit"] },
        },
      },
      {
        id: "pokhara-garden", title: "Pokhara lakeside garden pass", destination: "pokhara",
        venue: "Phewa lakeside area", type: "garden", facet: "day-entry", admission: "Daytime admission",
        tier: "Standard entry", amountMinor: 45000, media: media.annapurna,
        terms: "The sample includes walking paths. Confirm garden access and closure dates with the operator.",
        detail: {
          id: "demo-attraction-003", slug: "pokhara-lakeside-garden-pass", packageId: "standard-entry",
          overview: "Plan a daytime garden visit in the Phewa lakeside area of Pokhara. The sample pass includes walking paths.",
          photoCredit: "Mountains and Phewa",
          highlights: ["Walk the garden paths."],
          conditions: { inclusions: ["Access to walking paths"] },
        },
      },
      {
        id: "bandipur-view", title: "Bandipur hillside viewpoint entry", destination: "bandipur",
        venue: "Bandipur bazaar area", type: "viewpoint", facet: "timed-entry", admission: "Timed viewpoint visit",
        tier: "Standard entry", amountMinor: 50000, media: media.bandipur,
        terms: "Check the approach, opening hours and weather conditions before travelling.",
        detail: {
          id: "demo-attraction-004", slug: "bandipur-hillside-viewpoint-entry", packageId: "standard-entry",
          overview: "Plan a visit to a hillside viewpoint in the Bandipur bazaar area. This example uses timed admission.",
          photoCredit: "Bandipur main street",
        },
      },
    ],
    planning: "Check opening hours, the entrance location, ticket validity and any documents needed at the gate.",
    photoCredits: ["Bhaktapur Durbar Square", "Boudhanath", "Phewa Lake", "Mountains and Phewa", "Bandipur main street"],
  },
  "club-tickets": {
    hero: thamelMedia,
    description: "Explore DJ sets, live music and club entry in Nepal.",
    metadataDescription: "Explore Nepal club ticket ideas in Thamel and Pokhara. Compare evening and late sessions, admission tiers and sample per-ticket rates.",
    keywordLabel: "Club, venue or night", placeholder: "Try a DJ set",
    schedule: { label: "Session", unavailable: "A night and start time are unavailable for this example." },
    formatLabel: "Nightlife type", resultsDescription: "Compare nightlife and club entry examples",
    relatedHeading: "More nightlife tickets", collectionHeading: "Browse by session",
    browseHeading: "Find your night out",
    featuredHeading: "Club entry ideas", destinationHeading: "Explore nightlife districts",
    types: [
      { id: "dj", label: "DJ sets", icon: "disc" },
      { id: "live", label: "Live sets", icon: "music" },
      { id: "rooftop", label: "Rooftops", icon: "roof" },
      { id: "club", label: "Club entry", icon: "mic" },
    ],
    facet: { id: "session", label: "Session", options: [
      { id: "evening", label: "Evening" }, { id: "late-night", label: "Late night" },
    ] },
    destinations: [places.thamel, places.lakeside],
    listings: [
      {
        id: "thamel-dj", title: "Thamel DJ night", destination: "thamel",
        venue: "Thamel club district", type: "dj", facet: "late-night", admission: "Late-night session",
        tier: "General admission", amountMinor: 160000, media: thamelMedia,
        terms: "Check minimum age, accepted photo ID, dress code and last entry directly with the venue.",
        detail: {
          id: "demo-club-001", slug: "thamel-dj-night", packageId: "general-admission",
          overview: "This late-night DJ example is set in Kathmandu’s Thamel club district.",
          photoCredit: "Thamel at Night",
        },
      },
      {
        id: "thamel-live", title: "Thamel live set", destination: "thamel",
        venue: "Thamel club district", type: "live", facet: "evening", admission: "Evening session",
        tier: "Standing entry", amountMinor: 120000, media: stage,
        terms: "Confirm age and ID rules. The sample ticket covers entry to the performance.",
        detail: {
          id: "demo-club-002", slug: "thamel-live-set", packageId: "standing-entry",
          overview: "An evening live set in Thamel with a standing-entry ticket example.",
          photoCredit: "Kathmandu Rock Band",
        },
      },
      {
        id: "lakeside-roof", title: "Lakeside rooftop session", destination: "lakeside",
        venue: "Pokhara Lakeside", type: "rooftop", facet: "evening", admission: "Evening session",
        tier: "General admission", amountMinor: 100000, media: media.phewa,
        terms: "Confirm weather arrangements, age requirements and whether seating is included.",
        detail: {
          id: "demo-club-003", slug: "lakeside-rooftop-session", packageId: "general-admission",
          overview: "An evening rooftop session example in Pokhara’s Lakeside district.",
          photoCredit: "Phewa Lake",
        },
      },
      {
        id: "lakeside-club", title: "Lakeside late club entry", destination: "lakeside",
        venue: "Pokhara Lakeside", type: "club", facet: "late-night", admission: "Late-night session",
        tier: "Priority entry example", amountMinor: 190000, media: media.phewa,
        terms: "Confirm the priority queue, accepted ID, minimum age and any cover-charge inclusions.",
        detail: {
          id: "demo-club-004", slug: "lakeside-late-club-entry", packageId: "priority-entry",
          overview: "This late-night club example illustrates a priority entry ticket in Pokhara Lakeside.",
          photoCredit: "Phewa Lake",
        },
      },
    ],
    planning: "Check photo ID, age restrictions, last entry and whether the ticket includes a seat or only venue entry.",
    photoCredits: ["Thamel at Night", "Kathmandu Rock Band", "Phewa Lake"],
  },
  "mela-tickets": {
    hero: festival,
    description: "Find passes for Nepal’s food, craft and cultural fairs.",
    metadataDescription: "Browse Nepal mela ticket ideas by fair type, location and admission. Compare food, craft and cultural fair passes with sample NPR prices.",
    keywordLabel: "Fair, mela or location", placeholder: "Try a craft fair",
    schedule: { label: "Fair edition", unavailable: "Dates are unavailable for this fair edition." },
    formatLabel: "Fair type", resultsDescription: "Compare day and weekend passes for fairs in Nepal",
    relatedHeading: "More mela passes", collectionHeading: "Explore fair passes",
    browseHeading: "Browse by fair type",
    featuredHeading: "Mela pass ideas", destinationHeading: "Find fairs by location",
    types: [
      { id: "craft", label: "Craft fairs", icon: "basket" },
      { id: "food", label: "Food melas", icon: "food" },
      { id: "cultural", label: "Cultural fairs", icon: "palette" },
      { id: "community", label: "Community fairs", icon: "tent" },
    ],
    facet: { id: "pass", label: "Fair pass", options: [
      { id: "single-day", label: "Single-day pass" }, { id: "weekend", label: "Weekend pass" },
    ] },
    destinations: [places.kathmandu, places.bhaktapur, places.pokhara, places.bandipur],
    listings: [
      {
        id: "kathmandu-craft", title: "Kathmandu makers’ mela", destination: "kathmandu",
        venue: "Kathmandu fairground area", type: "craft", facet: "weekend", admission: "Two-day edition example",
        tier: "Weekend admission", amountMinor: 80000, media: festival,
        terms: "Confirm the edition dates, reopening and re-entry rules. Purchases from stalls are separate.",
        detail: {
          id: "demo-mela-001", slug: "kathmandu-makers-mela", packageId: "weekend-admission",
          overview: "A weekend pass example for a two-day craft fair edition in Kathmandu.",
          photoCredit: "Indra Jatra at Kathmandu Durbar Square",
        },
      },
      {
        id: "pokhara-food", title: "Pokhara food mela", destination: "pokhara",
        venue: "Lakeside fair area", type: "food", facet: "single-day", admission: "Single-day edition example",
        tier: "Day admission", amountMinor: 50000, media: media.phewa,
        terms: "Check whether tastings are included and when food stalls open.",
        detail: {
          id: "demo-mela-002", slug: "pokhara-food-mela", packageId: "day-admission",
          overview: "A day pass example for a food mela in the Pokhara lakeside fair area.",
          photoCredit: "Phewa Lake",
        },
      },
      {
        id: "bhaktapur-culture", title: "Bhaktapur cultural fair", destination: "bhaktapur",
        venue: "Bhaktapur old town", type: "cultural", facet: "single-day", admission: "Single-day edition example",
        tier: "General admission", amountMinor: 60000, media: media.bhaktapur,
        terms: "Confirm the programme, entry gate and which performances the fair pass covers.",
        detail: {
          id: "demo-mela-003", slug: "bhaktapur-cultural-fair", packageId: "general-admission",
          overview: "A single-day admission example for a cultural fair in Bhaktapur’s old town.",
          photoCredit: "Bhaktapur Durbar Square",
        },
      },
      {
        id: "bandipur-fair", title: "Bandipur community mela", destination: "bandipur",
        venue: "Bandipur bazaar area", type: "community", facet: "weekend", admission: "Two-day edition example",
        tier: "Weekend admission", amountMinor: 70000, media: media.bandipur,
        terms: "Confirm the fair edition, accessibility and any separate activity charges.",
        detail: {
          id: "demo-mela-004", slug: "bandipur-community-mela", packageId: "weekend-admission",
          overview: "A weekend pass example for a two-day community fair in the Bandipur bazaar area.",
          photoCredit: "Bandipur main street",
        },
      },
    ],
    planning: "Check the fair edition, pass dates, re-entry rules and any separate costs for food or activities.",
    photoCredits: ["Indra Jatra at Kathmandu Durbar Square", "Bhaktapur Durbar Square", "Boudhanath", "Phewa Lake", "Bandipur main street"],
  },
  "event-tickets": {
    hero: stage,
    description: "Explore concerts, shows, exhibitions and sport across Nepal.",
    metadataDescription: "Compare Nepal event ticket ideas for concerts, performances, exhibitions and sport by venue, ticket type and sample per-ticket price.",
    keywordLabel: "Event or venue", placeholder: "Try a concert",
    schedule: { label: "Event schedule", unavailable: "A date and start time are unavailable for this example." },
    formatLabel: "Event format", resultsDescription: "Compare ticket examples for performances, exhibitions and sport",
    relatedHeading: "More event tickets", collectionHeading: "Browse by ticket type",
    browseHeading: "Browse event formats",
    featuredHeading: "Event ticket ideas", destinationHeading: "Find events by destination",
    types: [
      { id: "concert", label: "Concerts", icon: "music" },
      { id: "show", label: "Shows", icon: "theater" },
      { id: "exhibition", label: "Exhibitions", icon: "gallery" },
      { id: "sport", label: "Sports", icon: "trophy" },
    ],
    facet: { id: "ticket-type", label: "Ticket type", options: [
      { id: "general", label: "General admission" }, { id: "reserved", label: "Reserved seating" },
    ] },
    destinations: [places.kathmandu, places.bhaktapur, places.pokhara],
    listings: [
      {
        id: "kathmandu-concert", title: "Kathmandu concert evening", destination: "kathmandu",
        venue: "Kathmandu performance district", type: "concert", facet: "general", admission: "Evening show example",
        tier: "Standing admission", amountMinor: 150000, media: stage,
        terms: "Confirm doors, show time and whether your ticket includes a seat.",
        detail: {
          id: "demo-event-001", slug: "kathmandu-concert-evening", packageId: "standing-admission",
          overview: "An example evening concert in Kathmandu with standing admission.",
          photoCredit: "Kathmandu Rock Band",
        },
      },
      {
        id: "bhaktapur-show", title: "Bhaktapur courtyard performance", destination: "bhaktapur",
        venue: "Bhaktapur old town", type: "show", facet: "reserved", admission: "Evening performance example",
        tier: "Reserved seat", amountMinor: 110000, media: media.bhaktapur,
        terms: "Check assigned seating, late arrival rules and venue accessibility.",
        detail: {
          id: "demo-event-002", slug: "bhaktapur-courtyard-performance", packageId: "reserved-seat",
          overview: "A reserved-ticket example for an evening performance in Bhaktapur’s old town.",
          photoCredit: "Bhaktapur Durbar Square",
        },
      },
      {
        id: "kathmandu-exhibition", title: "Kathmandu arts exhibition", destination: "kathmandu",
        venue: "Kathmandu gallery district", type: "exhibition", facet: "general", admission: "Daytime session example",
        tier: "General admission", amountMinor: 55000, media: media.kathmandu,
        terms: "Confirm last entry and any separate workshop admission at the venue.",
        detail: {
          id: "demo-event-003", slug: "kathmandu-arts-exhibition", packageId: "general-admission",
          overview: "A daytime arts exhibition example in Kathmandu’s gallery district.",
          photoCredit: "Boudhanath",
        },
      },
      {
        id: "pokhara-sports", title: "Pokhara local sports session", destination: "pokhara",
        venue: "Pokhara venue area", type: "sport", facet: "reserved", admission: "Afternoon session example",
        tier: "Reserved seat", amountMinor: 90000, media: media.phewa,
        terms: "Check your section, match timing and bag policy with the organiser.",
        detail: {
          id: "demo-event-004", slug: "pokhara-local-sports-session", packageId: "reserved-seat",
          overview: "A reserved-ticket example for an afternoon sports session in Pokhara.",
          photoCredit: "Phewa Lake",
        },
      },
    ],
    planning: "Check the venue, door time, ticket type and rules for late entry, bags or assigned seating.",
    photoCredits: ["Kathmandu Rock Band", "Bhaktapur Durbar Square", "Boudhanath", "Phewa Lake"],
  },
};
