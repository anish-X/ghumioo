# Phase 3E final storefront implementation

Phase 3E refines the existing storefront. App Router, fourteen categories, public URLs, stable product identities, search state and category selection engines remain in use. Public products and estimates are fixture-backed. [Audit findings](61_FINAL_STOREFRONT_AUDIT.md)

| Batch | Implementation |
| --- | --- |
| A · Visual consistency and media | Kept original photo credits and the Next.js image pipeline. Vehicle discovery and result cards contain the silhouettes in their current aspect ratios. The unmatched sedan media becomes a stable fallback. The garden example uses the area panorama and the wellness landing shows the Begnas yoga photo. |
| B · Discovery and results | Kept the homepage and category-specific search layouts. Preserved destination-first discovery for three experience roles and moved the first inventory rail directly behind it. Destinations show one- and two-item collections with compact rows. Canonical links, directed route context, counts, active facets and search state remain intact. |
| C · Detail, rates and review | Scoped the compact desktop single-photo frame to Adventure, Wildlife, Pools and Wellness. Preserved mobile media proportions, gallery navigation and both pilot openings. Used stage-specific planner actions, outlined offer selection and a grouped review with a prominent example total. Rate bases and integer NPR calculations continue to come from the category planners. |
| D · Responsive and accessibility | Review headings take initial focus. The Radix dialog restores focus to the originating action. The neutral overlay is scoped to example reviews. Footers, directories, global search and captioned media were exercised across desktop and touch profiles. |

## Preference display

Single dates read as `11 Dec 2026` in shared selectors. A range within one year reads as `5 Dec – 8 Dec 2026`, and cross-year stays keep both years. The calendar selects the same check-in and check-out values and the planner calculates calendar nights. Rental selectors and stored preferences use minute precision and Nepal-local context. The experience planner's native date field, private-transfer pickup and wellness appointment time use host-browser input formatting. Their summaries and reviews present readable dates or 24-hour times. The wellness time control retains delayed enabling until React can save native input to the URL.

## Price and content

The desktop summary and phone action share the fixture choice. An incomplete selection can expose a unit rate and a secondary party estimate. A valid choice gives the calculated total precedence. The review retains unit basis, service-specific preferences, calculation and supplied terms, with one status disclosure. Canonical fixture listings remain noindex. Bus Rentals quote recovery carries the validated itinerary and party into the existing Travel Bidding status page. [Booking handoff](17_BOOKING_HANDOFF_CONTRACT.md) · [Readiness plan](65_PHASE_4_TRAVEL_BIDDING_READINESS.md)

The original orange action, Geist and Devanagari fallback remain in use. Offer boundaries and checked states identify selections. Events, venues, rooms, vehicles and treatments need supplier-cleared imagery before it can represent actual offers. [Component inventory](../COMPONENT_INVENTORY.md) · [Image requirements](10_IMAGE_REQUIREMENTS.md)

The shared CSS review kept existing theme aliases and variants used by the marketplace, date controls and other overlays. The smaller gallery applies only where the four detail roles opt in. The review's neutral overlay is passed through the existing dialog component. Other dialogs and sheets continue using their shared scrim.
