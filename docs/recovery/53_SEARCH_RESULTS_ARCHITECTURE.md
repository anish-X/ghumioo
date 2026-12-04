# Phase 3C search results architecture

Phase 3B is accepted for continued development. Phase 3C covers the fourteen category result routes and the commercial comparison surfaces in global search. Destination-local search uses the existing place resolver and discovery template. [Phase 3B verification](51_CATEGORY_DISCOVERY_QA.md)

The App Router category search page continues to dispatch by category contract. Each server component passes its normalized criteria to the existing catalogue matcher and builds canonical links with the relevant preference serializer. The search editor, facet drafts and sort controls are client components. Applied changes push a URL through the existing family serializer. Cancel and Escape discard drafts. Browser navigation restores the current server criteria.

| Presentation role | Implementation |
| --- | --- |
| Results opening | `ResultsPage` supplies the compact shell, heading, search context and fixture disclosure. `ResultsEditor` places the family form in the existing Radix sheet. The editor begins at its heading so keyboard users can reach any field before opening nested controls. |
| Results toolbar and rail | `ResultsControls` renders actual match counts, sort, the filter rail and mobile sheet, applied facet chips and optional vehicle shortcuts. The family adapters retain their existing sort and filter rules. Clear all filters preserves the query, route, party, date and order. |
| Ticket controls | Attraction Tickets retains its approved destination, categories, filter, sort and editor controls. Event-family results reuse the adapted ticket toolbar and make the active facet count visible on mobile. Destination remains an explicit ticket filter. |
| Photo comparison | `MarketplaceResultCard` uses 8:5 media and stable tracks for commercial cards. Tickets reuse `TicketResultCard` and its admission tier. Experience and leisure cards map supported details and price units from their own records. |
| Commercial rows | `ComparisonRow` keeps space for media, service terms, the base rate, the valid estimate and the canonical action. Stays use the wider property media track. Vehicle rows use smaller class photos and keep capacity and route prominent. |
| Compatibility | Explicit example links retain their fragment IDs and full detail links. Their secondary sections follow the inventory. Canonical card links carry the original preference models. |

The published unit prices, stable ordering, stay room-night math, rental started-24-hour math, group admission totals and charter fares use the existing calculators. Mixed global results display the price basis per card and retain catalogue and name sorting. Production supply and operational claims depend on the [booking handoff](17_BOOKING_HANDOFF_CONTRACT.md).

## Reference evidence

| Evidence | Status and application |
| --- | --- |
| Klook Theme Parks and the approved Attraction Tickets results pilot | Measured for the scoped ticket results role. The 3 December 2026 desktop comparison recorded a 1160 px container, 274 px filter rail, 21 px gap and 275 px card track. The reference used a signed-out English/USD storefront, with region assignment unrecorded. The tablet and touch states are in the existing pilot QA. The separately saved 390 px Attraction search result records a loading state. [Measured comparison](13_ATTRACTION_RESULTS_QA.md) · [Provenance](11_ATTRACTION_RESULTS_REFERENCE.md) · [Live audit](../audit/03_KLOOK_LIVE_REFERENCE_AUDIT.md) |
| Saved Dhulikhel experience results | Observed desktop opening with a grey inventory canvas, stacked white facet groups and three photo cards. Market and capture date are unrecorded in the saved file. Its visible hierarchy informs Tours. Adventure, Wildlife and matching touch states use this as adjacent evidence. The Bhaktapur evidence covers product/package roles. [Dhulikhel capture](<../../references/klook/desktop/search result for dulikhel tour & experience.png>) |
| Saved Singapore global search | Observed desktop query heading, result-type navigation, filter region and mixed cards. Market and capture date are unrecorded. The local result-type tabs continue to reflect inventory kinds returned for the query. [Global search capture](../../references/klook/desktop/searchresultforsingaporeall.png) |
| Hotel calendar and car rental opening | Observed desktop search controls in the saved captures. Rendered hotel and vehicle comparisons and their touch states are unavailable. Property and vehicle rows are Ghumioo adaptations using the existing service models and local visual measurements. [Hotel calendar](../../references/klook/desktop/hotelssearchdate.png) · [Car rental opening](../../references/klook/desktop/transportcarrental.png) |
| Event, pool and wellness comparison | Same-role rendered evidence is unavailable. The Attraction pilot supports the admission structure, and experience search supports photographic comparison. These adaptations remain provisional for their roles. [Phase 3B evidence scope](49_CATEGORY_DISCOVERY_ARCHITECTURE.md#saved-reference-evidence) |

Ghumioo uses Geist with a Noto Sans Devanagari fallback, its orange action system, charcoal copy, blue focus, original branded identity and the existing licensed photos. Product-owner approval applies to the local results after visual review. [Visual language contract](46_VISUAL_LANGUAGE_CONTRACT.md)
