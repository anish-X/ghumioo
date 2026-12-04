# Marketplace design contract

**Approved for the Attraction Tickets landing pilot under Option B.** The approval covers the measured Attractions landing and its compact discovery roles, with the Ghumioo adaptations below. Theme Parks results and the other role mappings are evidence or planning input for later milestones. Build an original Ghumioo marketplace using observed public reference patterns. Before making a fidelity claim, record the route, state, evidence date, market, viewport and landmarks. Label each reference finding as measured, observed, inferred or unavailable. Record provisional choices and approved Ghumioo adaptations separately.

## Measured baseline and pilot targets

| Role | Measured frame | Pilot acceptance target |
|---|---|---|
| Attractions desktop content | 1160 px at 1440 and 1280, centered. Hero is full-bleed and 340 px high. Header is 60 px in the reference state. | Use 1160 px as the centered category content ceiling and approximately 340 px for the hero at these widths. Record any utility/category row height added for Ghumioo navigation and verify its effect on discovery at the fold. |
| Attractions desktop display and search | Display 44/58.08 at 600. Search group 800 × 56, 12 px radius. Button 140 × 44, 12 px radius. Destination trigger approximately 213 × 44. | Adopt role-level type and control scale. Reserve 800 × 56 for the compact search row where the viewport permits it. Preserve clear destination access and a semantic H1. Allow natural text growth and record any genuine functional deviation. |
| Attractions subtype rail | 148 × 119.09 tiles with 12 px radius, 12 px padding and 40 px icons on desktop. | Adapt the scale to real Ghumioo subtype inventory. Maintain keyboard and touch access and use original icons. |
| Compact discovery card | 216 × 273.75 in the hydrated sample, 20 px track gap, 214 × 133.75 media, 12 px corner, 1 px border and no shadow. Typography 14/21 at 600 with body inset 8 px top and 12 px sides. | Use the measured scale for the compact discovery role. The image stays 8:5. Show useful title, location, admission and NPR price basis. Let height grow for real content and visible focus. Ratings and offers depend on genuine data. |
| Theme Parks ticket listing | Desktop compact title/banner, left filters and three card columns. The touch state uses one column and a discoverable top controls row. Card body width 275 desktop and 350 on touch in sampled states. | Treat as a scoped listing pattern for future attraction results, with a separate acceptance ticket and comparison. Preserve Ghumioo filter state, empty and invalid states, and honest sample labels. |
| Attractions touch | Search 350 × 36 at 390 px width, grid in two rows of four and hero around 232–241 px across captured states. Live app promotion adds 65 px to the 49 px utility header. | Maintain a compact search-first state. Use 16–20 px side gutters according to available space. Make interactive targets 44 px where practical using hit areas or adapted control height. Keep photo and subtype entry visible without relying on the reference’s app promotion. |
| Tablet | Klook Attractions and Theme Parks serve a 1280 px desktop document in the captured 768 px desktop context. | Ghumioo must reflow at 768 px with no document overflow, reachable results controls, and legible labels. |
| Homepage, global search, stays, rental and details | Live reference geometry unavailable for their exact page roles. | Keep current task-specific behavior during the pilot. Establish their own approved baseline before rolling out shared presentation changes. |

Start comparisons at 1440 × 900, 1280 × 800, 768 × 1024 and 390 × 844 touch. Check 360 px where filter, sheet or dense category labels risk overflow. As an initial QA rule, log discrepancies larger than 4 px for agreed fixed heights, control gaps or insets, or larger than 8 px for overall fold landmarks after aligning the same campaign state. Record deliberate tolerances wherever text, data, controls or accessibility affect the geometry. Compare meaningful landmarks and state transitions. Pixel-similarity percentages are unsuitable for different photography and content.

## Role mappings

| Ghumioo role | Reference pattern and Ghumioo application |
|---|---|
| Tours & Experiences, Adventure, Wildlife | Experience destination discovery, task-specific subtype labels and dense photo-led card groups. Use date, group, difficulty, permit or seasonal context when supported by data. Exact Experiences geometry needs an approved baseline. |
| Attraction Tickets, Club Tickets, Mela Tickets, Event Tickets | Attraction subtype discovery and ticket list patterns. Keep venue/date, ticket class, validity, age eligibility and admission terms available at the appropriate step. |
| Hotels & Stays | Hotel landing and listing anatomy. Preserve destination, date range, occupancy, comparison basis and room terms. Exact live template geometry remains unverified. |
| Transport, Bus Rentals | Transfer form patterns with route direction, dates and local times, capacity and pickup context. Bus rentals need group capacity, itinerary handling and quotation routing. |
| Self-drive Cars, Bike & Scooter Rentals | Rental pattern with same/different return, pickup and return date/time, eligibility and duration terms. Use category-appropriate vehicle capacity and equipment. |
| Swimming Pools, Spa & Wellness | Closest appointment or short activity discovery structure. Apply session, date, guests, treatment duration and capacity requirements where the catalogue supports them. |
| Travel bidding and supplier acquisition | Original Ghumioo paths that use the same typography, navigation conventions and brand. The four bidding stages are product requirements. Merchant onboarding may use a dedicated public acquisition surface. |
| Supplier, agency and admin | Separate protected workflow layouts. Their priorities are task status, ownership and review actions. |

## Brand, behavior and acceptance

- Use the existing Ghumioo logo, white-first surfaces, accessible brand orange, navy/blue typography and focus, selective yellow/pink accents, licensed Nepal media and original iconography. Use NPR price units and Nepal destinations. Keep local typography or approve a licensed alternative through Latin and Devanagari checks, metrics and accessibility samples.
- Document major differences in navigation hierarchy, section order, card anatomy, density and sticky behavior. Keep the 14 categories, local custom-trip and merchant routes, B2B, and required accessibility adaptations. Decorative overlays, gradients and badges need a specific role and approval when they materially alter the storefront.
- Use semantic landmarks and form labels, visible focus, coherent headings, keyboard and touch pathways, dialog Escape/return, reduced motion and scroll containment. Verify textual and non-text contrast including over imagery. Ensure action states and selected values remain clear through resize, navigation and reload.
- Verify suggestion selection, free-text entry, category browse, destination choice, filter and sort, empty recovery, sample versus real status, and link behavior. Local fixture previews must remain clearly identified and must never imply availability or confirmed purchase.
- Verify primary card links against the canonical entity and route. A functioning preview is supplemental. Record missing destination and listing detail routes as functional gaps and keep those routes outside the landing pilot.
- Keep geometry stable across short and long localized titles, taxonomy growth and missing media. Show actual ratings, product terms and availability only when backed by data and permissions.
- Require fixture-safe tests and screenshots tied to the correct viewport and state. Add new tests only for regressions not covered by existing tests, including any changed search semantics or responsive menu state.

[Measured evidence](04_KLOOK_DESIGN_MEASUREMENTS.md) · [Gap register](05_VISUAL_GAP_ANALYSIS.md) · [Pilot prompt](15_NEXT_CODEX_PROMPT.md)
