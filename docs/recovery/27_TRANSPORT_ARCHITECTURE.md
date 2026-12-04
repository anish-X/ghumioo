# Transport architecture

Transport uses the four existing examples in the mobility fixture. The server adapter assigns canonical service IDs and converts reversible source routes into explicitly directed one-way routes. Vehicle options retain the source price, capacity and pickup terms. City endpoints reference the canonical destination registry. Tribhuvan Airport has a separate stop ID associated with Kathmandu. Rental and charter pages retain their existing mobility implementation.

| Canonical ID | Fixture | Route pair | Class | Example fare for one vehicle | Passengers / bags |
| --- | --- | --- | --- | --- | --- |
| `demo-transport-001` | `airport-sedan` | Tribhuvan Airport and Kathmandu | Airport sedan | NPR 1,800 | 3 / 2 |
| `demo-transport-002` | `airport-van` | Tribhuvan Airport and Kathmandu | Airport van | NPR 3,200 | 7 / 6 |
| `demo-transport-003` | `valley-ride` | Kathmandu and Bhaktapur | Point-to-point sedan | NPR 2,700 | 3 / 2 |
| `demo-transport-004` | `pokhara-ride` | Kathmandu and Pokhara | Point-to-point van | NPR 16,800 | 7 / 6 |

[Source fixtures](../../src/data/fixtures/mobility/catalogue.ts) · [Service adapter](../../src/server/listings/transport.ts) · [Planning contracts](../../src/features/catalogue/transport/types.ts)

- Each directional route ID combines two allowlisted stop IDs. Services can share a route. Options belong to their service. Current examples offer a single vehicle class each.
- Search permits a partial route for destination handoffs and unfiltered browsing. The landing form submits complete supported pairs. URL parsing validates stop membership, direction, dates, time and counts. A planned date is optional in comparison and required for review. Optional pickup time uses Nepal local time.
- Comparison filters by fit and uses the example fare for one vehicle and one trip. Fare and total stay in integer NPR minor units. Passenger and luggage counts affect fit. The underlying examples supply one price for either supported direction.
- A selection records service, option, direction, requested date and optional time, passengers, luggage, one vehicle and a computed total. This scope supplies private transfers. Scheduled seats, timed departures, multi-vehicle allocation and paired return journeys require their own inventory contracts. [Booking handoff](17_BOOKING_HANDOFF_CONTRACT.md)

## Reference evidence

| Classification | Scope and evidence |
| --- | --- |
| Measured | The saved desktop car rental and train openings are 2416 × 1366 and 2504 × 1372 raster pixels. CSS viewport, pixel ratio, input device and capture date are unavailable. Both show an English/USD global shell with a December 2026 booking date. These are adjacent transport modes. [Car rental opening](../../references/klook/desktop/transportcarrental.png) · [Train opening](../../references/klook/desktop/trasnporttrains.png) |
| Observed | The saved openings use a wide transport photograph, mode shortcuts and a white search surface overlapping the photo. The train opening visibly pairs origin and destination around a reverse control and places the preferred date beside them. The December 3 public audit indexed airport pickup/drop-off, local schedule and passenger controls. [Live audit](../audit/03_KLOOK_LIVE_REFERENCE_AUDIT.md) |
| Unavailable | The public airport transfer page returned HTTP 403 in the saved live audit. Transfer comparison, vehicle details, selector behavior, intercity and bus results, review and mobile transfer states have no matching rendered evidence in the archive. No new public navigation was needed to use the available evidence. |
| Provisional inference | A route-first comparison row, search editor sheet, filter rail and sheet, dedicated vehicle detail, and pinned fare action support the private-transfer journey. The selector positions, typography and layout geometry are Ghumioo choices. |
| Deliberate adaptation | The Ghumioo shell, Nepal destinations, NPR, licensed place and vehicle imagery, one-way private transfer scope, optional pickup preferences, and explicit example pricing and capacity reflect the current catalogue. |

The prototype gives Transport its own category and discovery entry. The customer and supplier brochures describe local transfers, airport transfers and private vehicles, alongside separate rental services. The approved design contract supplies transfer-form direction, local time and capacity requirements. [Prototype](../../references/product/recreate_2.html) · [Customer brochure](../../references/product/customer%20brochure.pdf) · [Supplier brochure](../../references/product/supplier%20brochure.pdf) · [Design contract](../audit/11_REVISED_DESIGN_CONTRACT.md)
