# Canonical Attraction Tickets details and ticket selection

Four existing attraction fixtures now open dedicated product pages through the canonical listing route used by Tours & Experiences. The Attraction Tickets results presentation is approved as a working baseline for this milestone, with the same-role reference and device limitations recorded in its existing QA. Its primary product links now open details. [Results implementation](12_ATTRACTION_RESULTS_IMPLEMENTATION.md) · [Results QA](13_ATTRACTION_RESULTS_QA.md)

| Product | Stable ID | Canonical slug | Package ID | NPR per ticket |
| --- | --- | --- | --- | ---: |
| Bhaktapur heritage square pass | `demo-attraction-001` | `bhaktapur-heritage-square-pass` | `general-admission` | 850 |
| Kathmandu museum entry | `demo-attraction-002` | `kathmandu-museum-entry` | `general-admission` | 650 |
| Pokhara lakeside garden pass | `demo-attraction-003` | `pokhara-lakeside-garden-pass` | `standard-entry` | 450 |
| Bandipur hillside viewpoint entry | `demo-attraction-004` | `bandipur-hillside-viewpoint-entry` | `standard-entry` | 500 |

## Architecture and navigation

- `/listings/[listingId]/[slug]` looks up the stable ID in the server catalogue, returns 404 for unknown records, and sends a permanent redirect for stale slugs. Attraction metadata supplies a title, fixture-based description, query-free canonical URL and `noindex, follow`. The route server-renders attraction pages with validated initial preferences. The five Tours & Experiences pages still prerender. [Shared route and catalogue](../../src/app/%28marketplace%29/listings/%5BlistingId%5D/%5Bslug%5D/page.tsx) · [Listing catalogue](../../src/server/listings/catalogue.ts)
- The Attraction Tickets adapter joins stable product and package identity, destination, classification and credits to the existing ticket catalogue. Fixture admission, tier, price and terms are the source of truth. The contract supports attendance categories, quantity bounds, validity, optional policy fields and minor-unit NPR pricing. The current catalogue supplies one package per product, with a quantity range of 1–8 inherited from ticket search. [Fixture catalogue](../../src/data/fixtures/tickets/catalogue.ts) · [Attraction adapter](../../src/server/listings/tickets.ts) · [Package types and preference validation](../../src/features/catalogue/tickets/packages.ts)
- Attraction ideas, filtered results, destination examples, global search suggestions and submitted matches, and related attraction cards link to the same canonical records. Results links carry validated `date` and `quantity`, while Back restores the original filters. Existing `example=…#ticket-example` URLs still render the inline example and now link through to its full details. Club, Mela and Event Tickets keep their existing preview destinations. [Landing and legacy example](../../src/features/catalogue/tickets/pages.tsx) · [Results](../../src/features/catalogue/tickets/results.tsx) · [Search index](../../src/server/marketplace/search-index.ts)

## Presentation and selection

- Both detail families reuse `ProductHeading`, breadcrumb, `ProductGallery` and the gallery dialog. Tours retain their existing itinerary and group planner. Attractions provide a gallery-first layout, location, overview, supplied highlights, section links, ticket controls, admission terms, and related attractions. The product photographs are attributed destination illustrations. Each product uses one image. [Shared product heading](../../src/features/listings/product-heading.tsx) · [Attraction presentation](../../src/features/listings/ticket-detail.tsx)
- The date picker, package radios, quantity controls, sticky desktop summary and mobile action share one local selection. The selector enforces package membership and bounds and calculates the example total as quantity multiplied by fixture unit price. A missing or expired date blocks the review dialog until corrected. Invalid link preferences fall back to the supported package, date or quantity with feedback. Reset clears the date and restores the default package and its minimum quantity. The incoming URL can be shared and restored. Edits in the selector live in page state. [Ticket selector](../../src/features/listings/ticket-selection.tsx) · [NPR formatting](../../src/lib/money.ts)
- The marketplace shell reuses the approved horizontal homepage lockup. At 360 and 390 px, the Attraction ideas destination tile now inherits the width and height of its carousel slide so its media and focus area stay inside the card boundaries. The rail remains horizontally scrollable. [Mobile before and after](16_ATTRACTION_DETAIL_QA.md)

## Next milestone

Connect one attraction to a supplier-backed package and read-only availability quote. Agree on package ownership, versioned admission terms, date or session inventory and authoritative prices before implementing reservation or checkout. Obtain genuine product galleries and venue-approved eligibility, inclusions and cancellation copy. [Booking handoff](17_BOOKING_HANDOFF_CONTRACT.md)
