# Experience family architecture

Tours & Experiences, Adventure and Wildlife share the experience landing, search, results and detail components. The canonical route remains `/listings/[listingId]/[slug]`. The server catalogue joins each existing discovery record to its detail enrichment by category and source key. The discovery record owns the title, subtype, destination, description, duration, illustrative cover, NPR amount and capacity. Detail enrichment owns stable ID, slug, package label and any supplied highlights, itinerary, meeting information, eligibility or terms. Ticket admission and scheduling retain their own adapter and selection contract.

| Boundary | Contract |
| --- | --- |
| Identity | Stable ID, current slug, category, subtype and canonical destination. Direct requests resolve by stable ID and stale slugs redirect to the current product. Fixture metadata uses a query-free canonical link and noindex. |
| Search | Keyword, destination, preferred date, party size, category facets and sort. Selected values use OR within a facet and AND across facets. Unsupported destinations yield an empty state. Date is carried as a preference. Capacity filters on total guests. |
| Package | One fixture package per product, keyed within the product. It has one stated duration, NPR minor-unit rate and a limit on the combined number of guests. The domain can describe private or shared service when supplied. |
| Price and selection | These fixtures support one basis, per person. A valid integer count from 1 through capacity multiplies the minor-unit rate. The preferred Nepal date must be real and today or later to review. Valid preferences can travel in a link. Local planner edits remain planning state. |
| Operational terms | Render supplied meeting or pickup guidance, eligibility, inclusions, exclusions, activity requirements and cancellation policy. The fixtures describe a handful of stops and approximate meeting areas. Exact meeting details, full trek stages, operator terms and alternative packages need supplier data. |
| Completion | The review states the product, package, preferred date, duration, participants, price basis, example total and availability limitation. The future authoritative booking handoff defines reservations and verification. |

The catalogue, shared gallery and heading, breadcrumbs, canonical links, price formatting, filter sheet and accessible dialog are reused. The experience planner keeps the experience-specific inputs and capacity rules.

## Reference evidence

| Role | Saved evidence and Ghumioo interpretation |
| --- | --- |
| Things to do and experience landing | The local desktop [Tours & Experiences capture](../../references/klook/desktop/tour%26experience.png) shows a photograph with high-priority search and destination tiles, followed by activity collections in the [mid-page capture](../../references/klook/desktop/tour%26experience-mid.png). Ghumioo uses its own hero, type links and fixture-backed rails. Destination discovery follows the first product grid so the first results enter the opening desktop viewport. |
| Results | The [Dhulikhel results capture](../../references/klook/desktop/search%20result%20for%20dulikhel%20tour%20%26%20experience.png) shows a query heading, a filter sidebar, sorting and image-led cards. The [cultural activities capture](../../references/klook/desktop/culturalexperiencecategogry.png) shows compact type controls and a comparison grid. Ghumioo filters on its supported attributes and adapts the sidebar to a touch sheet. |
| Product and packages | The [Nepal heritage package capture](../../references/klook/desktop/packageoptionforunescoheritage.png) shows section anchors, date and quantity grouped with packages, and a neighboring itinerary. The [prior tour detail report](04_TOUR_PRODUCT_DETAIL.md) documents gallery and price-rail evidence. Ghumioo keeps the package and itinerary close to a sticky preferences and estimate rail. |
| Limits | Specific Adventure and Wildlife landings, comparable phone states, confirmed pickup interactions and current computed geometry are unavailable in the saved evidence. The comparable local source is the closest Tours role. The saved screenshots show visible desktop structure. Exact market settings, dates and CSS viewport are unknown. The [live audit](../audit/03_KLOOK_LIVE_REFERENCE_AUDIT.md) recorded 403s for the experience and product samples. Local geometry and touch behavior are Ghumioo adaptations. |

[Implementation](22_EXPERIENCE_FAMILY_IMPLEMENTATION.md) · [QA](23_EXPERIENCE_FAMILY_QA.md) · [Booking handoff](17_BOOKING_HANDOFF_CONTRACT.md)
