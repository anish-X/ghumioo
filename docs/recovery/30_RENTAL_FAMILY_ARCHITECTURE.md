# Vehicle rental architecture

Self-drive Cars and Bike & Scooter Rentals have separate category entry points and a shared rental domain. The server catalogue adapts the eight existing mobility fixtures into class-based rental offers. Every offer has one stable rental option, one pickup city, defined return cities and an NPR daily rate. The catalogue links pickup cities to the existing destination registry. The photos depict examples of a class. The fixtures contain no assigned vehicle, make/model commitment or supplier identity. [Vehicle adapter](../../src/server/listings/rentals.ts) · [Rental contracts](../../src/features/catalogue/rentals/types.ts)

| Listing ID | Canonical slug | Pickup → return cities | NPR per day |
| --- | --- | --- | ---: |
| `demo-car-001` | `kathmandu-compact-automatic` | Kathmandu → Kathmandu, Pokhara | 4,800 |
| `demo-car-002` | `kathmandu-manual-suv` | Kathmandu → Kathmandu | 7,900 |
| `demo-car-003` | `pokhara-compact-manual` | Pokhara → Pokhara, Kathmandu | 4,400 |
| `demo-car-004` | `bhaktapur-automatic-suv` | Bhaktapur → Bhaktapur | 7,600 |
| `demo-bike-001` | `pokhara-automatic-scooter` | Pokhara → Pokhara | 1,400 |
| `demo-bike-002` | `kathmandu-manual-motorcycle` | Kathmandu → Kathmandu, Pokhara | 2,850 |
| `demo-bike-003` | `kathmandu-city-scooter` | Kathmandu → Kathmandu | 1,600 |
| `demo-bike-004` | `bhaktapur-manual-motorcycle` | Bhaktapur → Bhaktapur | 2,450 |

Dates and minute-precision times describe a preferred interval in Asia/Kathmandu. Validation checks date and time syntax, current Nepal pickup time, return order and supported routes. The return defaults to pickup. Vehicles with different-location returns list those cities explicitly. Search shortcuts can browse daily rates before a complete period is supplied. An example review requires both endpoints in time and a rental option owned by the selected listing. [Search and selection](../../src/features/catalogue/rentals/search.ts)

The catalogue supplies daily rates. The previous mobility estimator used one day for each started 24-hour period, so the shared rental engine retains and labels that provisional rule. Elapsed minutes are calculated independently. The example subtotal is the integer daily rate in NPR minor units multiplied by billable days for one vehicle. The contract can enforce a verified duration limit and display a separate refundable deposit. The current eight offers supply neither of those values. There are no hourly or fixed-period rental rates in this fixture set. [Pricing and duration tests](../../tests/unit/rental.test.ts) · [Supplier handoff](17_BOOKING_HANDOFF_CONTRACT.md)

## Reference evidence

| Status | Evidence and implication |
| --- | --- |
| Measured | The saved Klook screenshot is 2416 × 1366 raster pixels. Capture date, CSS viewport, input hardware and device pixel ratio are unavailable. The visible locale is English with USD, United States licence selection and December 2026 sample dates. [Saved desktop opening](../../references/klook/desktop/transportcarrental.png) |
| Observed | The desktop car-rental opening uses a wide road photograph with the vehicle on the right. A rounded white panel overlaps the hero. The different-return control sits above the main row. A single location field shares the row with adjacent pickup and return date/time fields and an orange search action. Licence and driver age preferences sit beneath the row. [Saved desktop opening](../../references/klook/desktop/transportcarrental.png) |
| Unavailable | The local archive contains no corresponding rendered car-rental location selector, same/different return transition, calendar, time chooser, results, filter or price summary, rental conditions, detail, review or mobile rental views. Those layouts are provisional. No direct two-wheeler page is evidenced. [Live audit](../audit/03_KLOOK_LIVE_REFERENCE_AUDIT.md) |
| Inferred and adapted | Carry the sequence and density into Ghumioo's existing 1200 px container. Give time its own explicit 24-hour control, stack the pickup and return groups on phones and use marketplace filter/search sheets and the shared gallery and dialog. Catalogue-backed class shortcuts and pickup locations follow the search. Motorcycle and scooter imagery, rider wording and two-wheeler specifications provide the category distinction. |

The original prototype gives each rental category a separate discovery entry. Customer and supplier brochures describe independent car rental and flexible motorcycle/scooter rental. The approved design contract specifies the role of date, time, return location, eligibility and duration. [Prototype](../../references/product/recreate_2.html) · [Customer brochure](../../references/product/customer%20brochure.pdf) · [Supplier brochure](../../references/product/supplier%20brochure.pdf) · [Design contract](../audit/11_REVISED_DESIGN_CONTRACT.md)
