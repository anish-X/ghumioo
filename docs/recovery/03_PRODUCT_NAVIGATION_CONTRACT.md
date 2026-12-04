# Proposed product navigation contract

## Behavior before the first canonical detail slice

Homepage experience and hotel cards open the relevant category landing. Category listings link to filtered result URLs and select inline fixture examples. Experiences use `example=…#example`, tickets use `example=…#ticket-example`, stays use `example=…#stay-example`, leisure uses `example=…#service-example`, and mobility uses `example=…#vehicle-example`. The active preview depends on a matching example within validated result criteria. These examples are read-only catalogue browsing states.

[Experience URL builder](../../src/features/catalogue/experiences/search.ts) · [Ticket URL builder](../../src/features/catalogue/tickets/search.ts) · [Stay URL builder](../../src/features/catalogue/stays/search.ts) · [Mobility URL builder](../../src/features/catalogue/mobility/search.ts) · [Leisure URL builder](../../src/features/catalogue/leisure/search.ts)

## Proposed identity and URL

- Use `/listings/[listingId]/[slug]` for canonical details across categories. Resolve a stable, opaque listing ID and validate visibility before rendering. Treat the descriptive slug as mutable and redirect old slugs to the current canonical slug. Unknown, inaccessible and unpublished entities need an appropriate status. Keep titles, price, search criteria and location out of the listing ID.
- A listing represents a durable experience, property, rental service or admission product. Bookable variants, package options, room/rate plans, rental classes and ticket tiers have separate IDs scoped to the listing. Date, capacity, live fare and fulfilment belong to inventory or offer state. Preserve destination IDs and category taxonomy as independent relationships.
- Current fixture IDs are scoped to catalogue families and may recur across categories. Resolve fixture links from category plus fixture key. Use explicit demo IDs and isolated data for the first detail slice. Reserve public production IDs for persisted records with authorization and lifecycle rules.
- The primary card is one semantic link to the product detail for that named listing. Keep an optional preview control separate from the link to support browsing. Return-to-results can restore allowlisted criteria and scroll state. Canonical identity stays independent of transient criteria. Validate any return link as an internal path.

## First candidate fixtures

| Category | Existing example | Why it is suitable |
|---|---|---|
| Tours & Experiences | `bhaktapur-walk` | Linked destination, itinerary, duration, guest limits, guide and terms. Best first vertical slice from Bhaktapur. |
| Hotels & Stays | `bhaktapur` courtyard stay | Room and property context, occupancy, amenities and NPR nightly rate. Demonstrates listing versus room/rate identity. |
| Attraction Tickets | `bhaktapur-heritage` | Venue, admission, ticket tier, entry terms and per-ticket price. Demonstrates listing versus admission option. |
| Self-drive Cars | `kathmandu-compact` | Use the compact automatic vehicle example for pickup/return, licensing, seat count and per-day price. |

[Experience fixtures](../../src/data/fixtures/experiences/catalogue.ts) · [Stay fixtures](../../src/data/fixtures/stays/catalogue.ts) · [Ticket fixtures](../../src/data/fixtures/tickets/catalogue.ts) · [Mobility fixtures](../../src/data/fixtures/mobility/catalogue.ts)

The Tours & Experiences adapter and route are documented in the [first canonical detail implementation](04_TOUR_PRODUCT_DETAIL.md).

## Migration

1. Introduce a server-owned read model and canonical detail route for the first fixture. Display clear sample status, destination, gallery or relevant imagery, terms and price unit.
2. Replace primary card targets for migrated entities on featured rails and result lists. Preserve browser history, URL-backed criteria and optional preview flows. Keep legacy preview URLs functional while callers migrate.
3. Verify direct URL, refresh, actual card navigation, new tab, back-to-results, invalid slugs/IDs and visibility. Check the desktop and touch layouts and publish the route contract.
4. Expand category adapters as their detail data and requirements are approved. Offer selection, availability and booking require their own milestones and validated server state.
