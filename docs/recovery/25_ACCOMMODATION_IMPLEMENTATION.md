# Accommodation implementation

| Fixture | Canonical route | Room and example rate |
| --- | --- | --- |
| Pokhara lakeside stay | `/listings/demo-stay-001/pokhara-lakeside-stay` | Double room, up to 2 adults, breakfast, NPR 5,400 |
| Bandipur heritage stay | `/listings/demo-stay-002/bandipur-heritage-stay` | Double room, up to 2 adults, breakfast, NPR 4,600 |
| Ghandruk guesthouse stay | `/listings/demo-stay-003/ghandruk-guesthouse-stay` | Twin room, up to 2 adults, room only, NPR 3,200 |
| Bhaktapur courtyard stay | `/listings/demo-stay-004/bhaktapur-courtyard-stay` | Double room, up to 2 adults, room only, NPR 4,800 |
| Pokhara family stay | `/listings/demo-stay-005/pokhara-family-stay` | Family room, up to 4 adults, breakfast, NPR 7,200 |

Rates are in NPR per room per night. The details reuse the canonical metadata, unknown-ID response and stale-slug redirect. All five properties have query-free canonical links and fixture noindex metadata. The original fixture keys continue to resolve from destination inventories and eligible legacy `example=…#stay-example` links. The homepage, accommodation landing and results, destination discovery, global search and related stays open the canonical property directly.

The landing groups the four catalogue destinations, supported property types and breakfast-inclusive rates. Destination and property-name suggestions narrow search while supporting typed area keywords. The calendar uses Nepal’s local date as its lower bound and requires a later check-out for a dated stay. Search can browse without dates. Results use URL-backed criteria, filter chips, property and room types, breakfast, and nightly sorting. Phone and tablet search editing opens from a compact summary.

The property page shares the marketplace gallery, heading, breadcrumbs, price formatting and dialog. The room planner keeps one state for dates, rooms, adult party, selected room and rate. Valid edits replace the detail URL’s planning preferences without adding a history entry for each change. The canonical identity stays query-free. The review gives the meal terms, example adult allocation, nightly rate, total and the supplier availability limitation.

The fixture catalogue supplies hotels, heritage stays and guesthouses. It has no verified resorts, homestays, room photographs, star grades, amenities, child rules, check-in/out times, tax breakdowns or cancellation terms. The production contract covers those fields alongside real inventory and reservation guarantees. [Architecture](24_ACCOMMODATION_ARCHITECTURE.md) · [QA evidence](26_ACCOMMODATION_QA.md) · [Image requirements](10_IMAGE_REQUIREMENTS.md) · [Booking handoff](17_BOOKING_HANDOFF_CONTRACT.md)
