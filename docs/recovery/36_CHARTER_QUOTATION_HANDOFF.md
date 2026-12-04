# Charter quotation handoff to Travel Bidding

The existing `/custom-trips` Travel Bidding entry shows the Bus Rentals planning context when it receives a valid source marker. Landing entry, search and empty results, and charter detail use real links. A user with a 36-person group can carry the same route and party out of the 35-seat coach example. Supported fixed one-way examples continue through the existing direct catalogue and example review. [Link contract](../../src/features/catalogue/charters/quotation.ts) · [Travel Bidding route](../../src/app/(marketplace)/custom-trips/page.tsx)

## Product requirements from the original material

- The customer brochure positions Bus Rentals as group transport for holidays, tours and special occasions. Its customer-bidding section asks for destination, travel dates, party, preferred services and estimated budget. Participating suppliers would provide quotations covering price, inclusions, availability and terms. Travellers can compare and discuss offers. The brochure makes these workflows subject to availability. [Customer brochure, pages 3 and 6](../../references/product/customer%20brochure.pdf)
- The supplier brochure invites vehicle and transport rental companies and lists buses and group transport for tours, events and other journeys. Customer bidding starts from traveller requirements. Relevant suppliers choose whether to respond with an offer, including price, package or service scope, inclusions, availability and terms. Comparison, counteroffers and confirmation follow. Agency B2B has a separate RFQ and quantity flow. Commission and subscription apply under disclosed commercial terms. [Supplier brochure, pages 2–3 and 5–7](../../references/product/supplier%20brochure.pdf)
- The prototype describes a single trip brief followed by private quotations, side-by-side comparison and negotiation. It gives Bus Rentals its own category and links Travel Bidding from the navigation. [Original prototype](../../references/product/recreate_2.html)

## Version of the handoff shipped here

| Field | URL encoding and validation |
| --- | --- |
| Source category | `source=bus-rentals` selects the charter context. |
| Pickup and drop-off | `origin` and `destination` use known catalogue stop IDs. Combinations may be outside fixed-route inventory. |
| Departure | `fromDate` and `fromTime` use a valid date and optional minute-precision time in Asia/Kathmandu. A time requires a date. |
| Group and luggage | `passengers` (1–56) and `bags` (0–50). Counts describe planning intent and may exceed individual fleet capacity. |
| Vehicle and source | `vehicle` accepts `coach` or `minibus`. Optional `listing` must identify a charter in the server catalogue and provides context for a quote. |
| Itinerary intent | Optional `itinerary` accepts `one-way`, `return`, `multi-day` or `multiple-stops`. Dates and durations of extra legs enter the future private form. |

The server lookup validates each allowlisted value and drops invalid dates, unknown locations or sources and unsupported selections. Links omit notes, names, contacts and other personal information. The status screen displays context and explicitly says request submission is unavailable. It creates no request or quote record. [Parsing and serialization](../../src/features/catalogue/charters/quotation.ts)

## Future request workflow

A private request editor can seed its initial draft from the validated context. The draft contract has fields for ordered stops, return preferences, additional itinerary requirements and customer notes. The future form will accept relative or exact stop details, return and multi-day intervals, accessibility or luggage details and an optional budget, then validate the enriched request server-side. Treat the source listing and displayed example fare as context. Route requests to eligible supplier organizations under the marketplace’s customer bidding permissions. Keep notes, contact and other personal details in the authorized workflow. Revision, comparison, negotiation, acceptance and booking conversion require the existing planned bidding and booking lifecycles. [Draft contract](../../src/features/catalogue/charters/types.ts) · [Supplier inventory and price authority](17_BOOKING_HANDOFF_CONTRACT.md#group-charter-inventory-and-fulfilment)
