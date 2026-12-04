# Accommodation architecture

Hotels & Stays uses the existing App Router, destination registry and canonical listing catalogue. Five property IDs extend the 30 ticket and experience records. A room or rate plan belongs to its property. Each example has one room type and one rate plan, with the existing room label, maximum occupancy, breakfast flag and integer NPR nightly amount. [Fixture source](../../src/data/fixtures/stays/catalogue.ts) · [Catalogue adapter](../../src/server/listings/stays.ts)

| Boundary | Contract |
| --- | --- |
| Property | Stable ID and canonical slug, name, classification, destination ID, local area, catalogue description and attributed illustrative media. Dedicated property photos, facilities and operational policies require supplier data. |
| Room | Stable ID within the property, type and total occupancy. The example adult capacity uses the supplied total occupancy. Bed configuration, child policies, room facilities and room photographs require supplier data. |
| Rate plan | Stable ID scoped to the room and explicit room relationship. The supplied nightly amount is in NPR minor units. Meal terms come from the fixture's breakfast flag. Cancellation terms, fees and commercial conditions require supplier data. |
| Search | Allowlisted destination, property or area keyword, optional date range, room and adult counts, property and room type, meal filter and nightly sort. OR applies within a facet and AND across facets. A legacy child count remains visible as an unsupported party until removed. |
| Stay | Property, room and rate IDs, Nepal calendar dates, nights, identical rooms, adult party and an example adult allocation. Every room takes at least one adult. The property room limit controls the maximum occupancy. Children and mixed-room allocations need supplier rules. |
| Price | The example total is nightly minor units × calendar nights × rooms. The guest count affects fit. Search preferences and the price estimate carry no inventory commitment. |
| Review | The client validates identities, range and occupancy again before opening the example review. The review lists dates, room and rate terms, counts, allocation, nightly rate and the total. Production verification and inventory belong to the future booking handoff. |

[Typed contracts](../../src/features/catalogue/stays/types.ts) · [Validation and pricing](../../src/features/catalogue/stays/selection.ts) · [Booking handoff](17_BOOKING_HANDOFF_CONTRACT.md)

## Reference evidence

| Classification | Accommodation role and evidence |
| --- | --- |
| Measured | The saved English/USD desktop image is 2484 × 1400 raster pixels. The visible hero spans approximately raster y90–564 and the search slab x340–2172. CSS viewport, device pixel ratio and input device were unavailable, so these pixel measurements describe only the image. The calendar visibly starts in December 2026. The capture's exact date is unavailable. [Saved landing and range selector](../../references/klook/desktop/hotelssearchdate.png) |
| Observed | The desktop landing has a full-width photograph, left heading, white overlapping search slab, three muted fields and a solid action. The open date picker shows two adjacent months anchored to the date field. The result sample indexed in the prior audit exposed place, classification, a nightly price and detail actions. The detail index exposed property identity, location, facilities, room options and rates. [Live reference audit](../audit/03_KLOOK_LIVE_REFERENCE_AUDIT.md) |
| Unavailable | On 3 December 2026, Chromium at 1440 × 900 received HTTP 403 for the public [landing](https://www.klook.com/hotels/), [Taipei hotel inventory](https://www.klook.com/destination/c19-taipei/3-hotel/) and [sample property](https://www.klook.com/hotels/detail/279506-hotel-midtown-richardson/). Rendered results and detail geometry, mobile accommodation states, guest popover behavior, room selection, rate plans and price summaries lacked same-role browser evidence. |
| Inferred and provisional | A desktop filter rail and horizontal accommodation cards support comparison. The tablet and phone layouts use an editable search summary, filter sheet and single feed. Property detail uses a gallery followed by section links, room and rate choices, and a synchronized estimate. These are local layout decisions with shared marketplace controls. |
| Intentional Ghumioo adaptations | Nepal destinations, NPR, the current Ghumioo shell and tokens, adult-only fixture estimates, a one-month phone calendar, and a phone action bar. Area photos remain explicitly illustrative. The catalogue supplies the property discovery sections and the breakfast collection. |
