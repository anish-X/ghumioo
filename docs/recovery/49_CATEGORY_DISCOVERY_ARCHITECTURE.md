# Phase 3B category and destination discovery

The fourteen landing routes keep their existing App Router dispatch, category-specific forms, fixture adapters and URL builders. The homepage and Attraction Tickets visual pilot supply the approved visual language. Attraction Tickets retains its landing composition. The shared discovery layout is opt-in on the other thirteen landings and the destination template. [Phase 3A.1 contract](46_VISUAL_LANGUAGE_CONTRACT.md) · [Route map](../ROUTE_MAP.md)

| Family | Browse sequence | Domain boundary |
| --- | --- | --- |
| Experiences | Destination and keyword search, image-led place shortcuts, activity links, editorial product collections | The current experience criteria own date and guest preferences and legacy itinerary previews. |
| Accommodation | Destination or property search, date range and rooms/guests, property types, popular places and stay examples | Existing date-range and occupancy validation applies. Rates are nightly per room. |
| Routes and vehicles | Route or interval search, class shortcuts, illustrated routes, pickup cities and fare cards. Rental offers precede the pickup-city rail. | Transfer, rental and charter forms keep separate validation and units. Charter quotations use the existing validated Travel Bidding handoff. |
| Tickets and events | Keyword and destination, format and session or pass links, priced ticket examples | Existing admission facets describe the fixture. They carry no dated event schedule or seating availability. |
| Leisure and appointments | Keyword and destination, expandable preferences, service types and priced examples | Pool adult and child rates and wellness duration, participants and appointment preferences stay in the source contracts. |
| Destinations | Breadcrumb, place photo and geography, local search, inventory-backed category links, canonical product collections and related places | The destination registry and existing inventory resolver determine matches and relationships. |

The layout uses the shared page container, photo and location cards, Embla rail, buttons and focus styles. Server views compose the existing interactive search components. The body applies the Phase 3A.1 semantic roles so portalled controls inherit the same foreground, surface, action and focus colours. The landing search skin supplies neutral control surfaces with a visible boundary. Narrow headers present a compact link to the global search page.

The discovery variant of the listing frame supplies consistent 8:5 media, compact metadata and explicit NPR units. A server-side presentation adapter reads canonical records for the listing formats. Search preferences and listing identities remain owned by the current domain modules. Existing results and detail components keep their own presentation variants.

## Saved reference evidence

| Role | Observed evidence | Status |
| --- | --- | --- |
| Tours and experiences | A broad landscape, a destination-led search and small place tiles leading into groups of activities. [Tours desktop opening](../../references/klook/desktop/tour%26experience.png) | Structural desktop comparison. Adventure, Wildlife and matched narrow states are provisional. |
| Accommodation | A photo and a floating band of destination, dates, party and action. [Hotel date-open desktop state](../../references/klook/desktop/hotelssearchdate.png) | Structural comparison. The screenshot shows its calendar open. |
| Transport and rentals | Overlapping search surface, directional route fields and time criteria. [Rental opening](../../references/klook/desktop/transportcarrental.png) · [Train opening](../../references/klook/desktop/trasnporttrains.png) | Structural desktop evidence for cars. Train is an adjacent role for private transfers and coaches. The two-wheeler and charter openings remain provisional. |
| Event tickets and leisure | Photo, search, format shortcuts and product discovery in the adjacent admission role. [Admission opening](../../references/audit/klook/attractions-1440x900.png) | Exact club, mela, event, pool and appointment openings are unavailable. Local control order and geometry are provisional. |
| Destination | The saved Kathmandu opening pairs a short destination panorama with product-led discovery. [Kathmandu opening](../../references/klook/desktop/home%3Enepal%3Ekathmandupage.png) | Structural comparison. Compact inventory and local query are Ghumioo adaptations. |

CSS viewport, capture date and device scale for the older desktop rasters are unavailable. Observations support layout sequence. The December 3, 2026 Attractions audit used an English/USD signed-out storefront, desktop Chromium and matched 390 px touch emulation. Its measured geometry applies to the retained pilot. [Saved audit](../audit/03_KLOOK_LIVE_REFERENCE_AUDIT.md) · [Attractions contract](../audit/11_REVISED_DESIGN_CONTRACT.md)
