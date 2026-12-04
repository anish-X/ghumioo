# Phase 3A storefront consolidation

Scope is the shared customer shell, homepage and Attraction Tickets landing, results and canonical detail. Use current configuration, fixture adapters, route identities, search, selection, and navigation. The 13 other categories are shared-shell regression targets. Their discovery and commerce roles stay in subsequent milestones.

## Prioritized gaps before implementation

The browser baseline sampled the remaining 13 categories at 1440 × 900 desktop and 390 × 844 touch through their landings, default results and a canonical detail, with 78 HTTP 200 states. Results listed below use local CSS pixels. Some controls moved below the fold in short viewports. Audit discovery boxes are representative measurements of the published default state. [Before measurements](../../references/recovery/visual-consolidation/before/measurements.json) · [Family review](../../references/recovery/visual-consolidation/before/family-review.json)

| Priority | Finding | Phase 3A response |
| --- | --- | --- |
| 1 | Header 114 px on homepage, 118 px on Attractions landing and 122 px on results and non-pilot desktop examples. Homepage directory is a sheet and deeper pages use a different all-categories popover. Destinations and Supplier disappear from the desktop browse row outside home. | Shared compact category row and one directory. Homepage uses desktop sticky navigation, landings and commerce use an in-flow shell. Keep mobile menu and its utilities. |
| 1 | Homepage search is prominent but secondary campaign tiles have heavy photo scrims. The attraction panorama and banner darken the entire image even where no text overlays it. Several photo assets recur across products. | Localized contrast behind readable copy, use selected crops. Preserve original approved photos and record supplier media gaps. |
| 1 | Attraction detail at 1440 uses a 1160 × 346 single-photo strip; the example total and selection sit below it. The two ticket/selection surfaces combine multiple borders, light panels and repeated metadata. | Place the illustrative gallery in the detail column beside the commerce summary. Preserve 16:9 mobile media, prefer readable NPR and an obvious selected package state. |
| 2 | Attraction results open at y460 on desktop, 76 px after the comparable reference toolbar bottom. Ghumioo's second header row, catalogue notice and editable query account for part of that difference. The phone uses the intended 350 px one-column feed. | Compact the desktop toolbar and tighten exterior section gaps. Retain the mobile control sequence, existing filters, sort, history and empty handling. |
| 2 | Product and destination cards, filter labels and controls vary across families. Examples include 274 px ticket vs 256 px experience/stays/transport filters and 275 px ticket vs ~293 px activity tracks. At 1440 representative first results begin at y460 for tickets, y476 for stays, y480 for pools/wellness, y514 for mobility and y528 for experiences. | Document role-specific geometry. Keep horizontal vehicle and stay comparison patterns and explicit date/time, quantity and eligibility semantics for their families. |
| 2 | Sparse catalogues make deliberate rails and grids look uneven. Several listings have an illustrative image or only one supplied package. Legacy URL previews repeat a detail affordance. | Check genuinely sparse and isolated stress layouts. Canonical cards lead to their product or destination. Preserve working legacy deep links. |
| 3 | Shortcut icons, heading roles, date/calendar surfaces, mobile sheet density, sticky stops and action colors diverge between families. The original logo contains several warm and cool colors whose luminance differs. | Document a semantic base, use the existing icon and control families, and validate primary-action, photo and focus contrasts in the pilot. |

## Rollout after product-owner review

| Sequence | Category families | Evidence and retention criteria |
| --- | --- | --- |
| 1 | Club Tickets, Mela Tickets, Event Tickets | Reuse the verified listing and review anatomy where role matches. Collect event-role evidence before using its geometry. Preserve session date, tier, entry policy and known schedule semantics. |
| 2 | Tours & Experiences, Adventure, Wildlife | Verify experience search, editorial rails, itinerary/gallery, difficulty, inclusions, permits and group limits against saved experience-role material. |
| 3 | Hotels & Stays | Establish hotel-specific destination, date and guest search, property rows, availability disclosure and room/rate selection. Source verified room imagery and keep per-room nightly basis. |
| 4 | Transport, Self-drive Cars, Bike & Scooter Rentals, Bus Rentals | Verify transfer and rental patterns independently. Preserve origin/return, local dates and times, eligibility, capacity and the Bus Rentals quotation handoff. Seek charter-role evidence separately. |
| 5 | Swimming Pools, Spa & Wellness | Establish closest same-role evidence for day-pass and appointment browse. Verify session rules, guest/participant types, service duration and preferred time. Prioritize named supplier media. |

Use the approved Attractions thresholds for its fixed landmarks, compare same-role states, run the regression suite and validate by keyboard and touch before marking each family complete. [Evidence matrix](41_REFERENCE_EVIDENCE_MATRIX.md) · [Product requirements](../PRODUCT_REQUIREMENTS.md)
