# Club, Mela and Event Tickets implementation

Twelve existing fixtures now have canonical details under `/listings/[listingId]/[slug]`. Each links to its original destination and category. The four Attraction Tickets keep their IDs, slugs and visit-date preference workflow.

| Category | Stable ID | Canonical slug | NPR per ticket |
| --- | --- | --- | ---: |
| Club | `demo-club-001` | `thamel-dj-night` | 1,600 |
| Club | `demo-club-002` | `thamel-live-set` | 1,200 |
| Club | `demo-club-003` | `lakeside-rooftop-session` | 1,000 |
| Club | `demo-club-004` | `lakeside-late-club-entry` | 1,900 |
| Mela | `demo-mela-001` | `kathmandu-makers-mela` | 800 |
| Mela | `demo-mela-002` | `pokhara-food-mela` | 500 |
| Mela | `demo-mela-003` | `bhaktapur-cultural-fair` | 600 |
| Mela | `demo-mela-004` | `bandipur-community-mela` | 700 |
| Event | `demo-event-001` | `kathmandu-concert-evening` | 1,500 |
| Event | `demo-event-002` | `bhaktapur-courtyard-performance` | 1,100 |
| Event | `demo-event-003` | `kathmandu-arts-exhibition` | 550 |
| Event | `demo-event-004` | `pokhara-local-sports-session` | 900 |

| Area | Implementation |
| --- | --- |
| Landings | Shared hero, search, type navigation, product and destination cards, and credits. Club uses Thamel photography and session discovery. Mela uses festival imagery and day or weekend passes. Event uses performance photography and admission-type discovery. Cards show fixture venue, type, schedule description and NPR price. [Landing](../../src/features/catalogue/tickets/pages.tsx) · [Cards](../../src/components/marketplace/listing-cards.tsx) |
| Results | One results view with a compact query editor, a desktop sidebar, mobile sheets, active filters, clear actions and price sorting. Club offers nightlife type and session, Mela fair type and pass, and Event event format and ticket type. Keyword search covers title, venue, destination, format and admission. Results carry validated quantity into detail. [Results](../../src/features/catalogue/tickets/results.tsx) · [Controls](../../src/features/catalogue/tickets/results-controls.tsx) · [Query validation](../../src/features/catalogue/tickets/search.ts) |
| Detail and navigation | One adapter and detail presentation serve all ticket categories. Stable IDs and canonical slugs resolve server-side with fixture robots metadata. Stale slugs redirect with valid preferences and unknown IDs return 404. Global suggestions and submitted search distinguish the new ticket types. The expanded server catalogue makes existing destination collections link directly to each example. [Adapter](../../src/server/listings/tickets.ts) · [Catalogue](../../src/server/listings/catalogue.ts) · [Global search index](../../src/server/marketplace/search-index.ts) · [Detail](../../src/features/listings/ticket-detail.tsx) |
| Ticket selection | Club session, Mela edition and Event schedule are read-only descriptions, with specific dates and times marked unavailable. A date in a legacy results URL yields a schedule-specific empty state and a matching explicit preview remains readable. An unsupported date in a direct detail URL is cleared with feedback. The 1–8 ticket selector updates the example total. The review shows the package, schedule description, quantity and total. Terms, reset and desktop and touch actions share the same selection. [Selection](../../src/features/listings/ticket-selection.tsx) · [Package and validation](../../src/features/catalogue/tickets/packages.ts) |

Supporting changes cover the ticket content and search form contracts, typed marketplace search labels, and the scoped detail CSS for the gallery and sticky action. The gallery, heading, dialog, destination collections and global search components are reused through their existing interfaces. [Ticket types](../../src/features/catalogue/tickets/types.ts) · [Search form](../../src/features/catalogue/tickets/search-form.tsx) · [Search labels](../../src/config/marketplace-navigation.ts) · [Detail styles](../../src/styles/tokens.css) · [Sticky scroll padding](../../src/styles/globals.css) · [Updated category tests](../../tests/browser/ticket-categories.spec.ts)

All new detail pages use one credited illustration. The festival crowd and performance images illustrate the category and may depict unrelated events. Exact venue names, edition dates, sessions, eligibility, inclusions, policies and product galleries depend on verified supplier data. Event reserved-ticket examples specify no seat. The review is an estimate. Real availability, inventory and checkout are future work. [Supplier handoff](17_BOOKING_HANDOFF_CONTRACT.md) · [Architecture](18_TICKET_FAMILY_ARCHITECTURE.md) · [QA](20_TICKET_FAMILY_QA.md)
