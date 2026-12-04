# Bus Rentals and group charter architecture

The charter adapter maps the four existing Bus Rentals fixtures into the shared server catalogue. Their vendor-operated service model uses one vehicle for a directed one-way trip. The category has its own search and review rules. Route and place identity, Nepal-local date validation, navigation and storefront components reuse the private-transfer primitives. [Source fixtures](../../src/data/fixtures/mobility/catalogue.ts) · [Charter adapter](../../src/server/listings/charters.ts) · [Charter contracts](../../src/features/catalogue/charters/types.ts)

| Listing ID | Canonical slug | Supported directions | Class | Seats / bags | Example NPR per trip | Driver inclusion |
| --- | --- | --- | --- | ---: | ---: | --- |
| `demo-charter-001` | `kathmandu-pokhara-coach` | Kathmandu ↔ Pokhara | Coach | 35 / 25 | 49,000 | Included |
| `demo-charter-002` | `kathmandu-pokhara-minibus` | Kathmandu ↔ Pokhara | Minibus | 16 / 12 | 33,500 | Included |
| `demo-charter-003` | `kathmandu-chitwan-coach` | Kathmandu ↔ Chitwan | Coach | 42 / 30 | 52,000 | Confirm terms |
| `demo-charter-004` | `kathmandu-valley-minibus` | Kathmandu ↔ Bhaktapur | Minibus | 18 / 10 | 15,800 | Confirm terms |

A reversible source yields two individually supported directions with the same source fare. Review requires a supported pair, a valid Nepal-local departure date, an optional valid Nepal-local time and a group and bag count within the selected vehicle’s limits. Search accepts up to 56 passengers and 50 bags for planning, including groups beyond any example. Any positive bag count against an unspecified limit requires confirmation. The selection binds the service, vehicle class option, directional route, one vehicle and preferences to the source fare in integer minor units. Two journeys, planned intermediate stops, multiple vehicles and multi-day charters require a supplier quote. [Selection and comparison](../../src/features/catalogue/charters/search.ts) · [Booking handoff](17_BOOKING_HANDOFF_CONTRACT.md#group-charter-inventory-and-fulfilment)

## Reference evidence

| Classification | Evidence and decision |
| --- | --- |
| Measured | The saved desktop car-rental opening is 2416 × 1366 raster pixels and the train opening is 2504 × 1372. CSS viewports, device pixel ratio, capture date and physical input are unavailable. Visible dates are in December 2026 on an English/USD storefront. [Car rentals](../../references/klook/desktop/transportcarrental.png) · [Trains](../../references/klook/desktop/trasnporttrains.png) |
| Observed | Both saved openings use a wide transport-focused photograph and a compact white search surface that overlaps it. The train opening puts a reversal control between its directional fields. The 3 December audit indexed pickup/drop-off, date and time and passenger controls for transfers. [Live audit](../audit/03_KLOOK_LIVE_REFERENCE_AUDIT.md) |
| Unavailable | Transfer and rental live captures returned HTTP 403 in the saved audit. Comparable charter landing, comparison, detail, review and phone states have no rendered evidence. The saved Klook train and rental openings provide the closest structural analogy. Existing Ghumioo transfer and rental captures provided interaction and mobile precedent. [Transport QA](29_TRANSPORT_QA.md) · [Rental QA](32_RENTAL_FAMILY_QA.md) |
| Inferred | Place route and party first in the search. Use a desktop comparison rail and short results rows that stack on phones. Adapt the shared gallery, search edit and filter sheets, and separate selection from terms and discovery. Layout measurements are Ghumioo choices for this category. |
| Deliberate adaptation | Nepal charters use one-way price per vehicle, 24-hour Nepal-local preferences, seats and bags, two catalogue vehicle classes, and a separate Travel Bidding entry for bespoke itineraries. Illustrative media and supplier confirmation are explicit. [Approved role mapping](../audit/11_REVISED_DESIGN_CONTRACT.md) |

The prototype gives Bus Rentals a separate discovery entry and places Travel Bidding in the global shell. It describes one trip brief, private supplier quotations, comparison and negotiation. The brochures clarify customer and supplier roles and market scope. [Quotation handoff and source requirements](36_CHARTER_QUOTATION_HANDOFF.md)
