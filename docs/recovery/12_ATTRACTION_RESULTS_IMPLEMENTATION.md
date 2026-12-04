# Attraction Tickets results implementation

The reconstruction applies to `/categories/attraction-tickets/search`. It uses the saved Theme Parks listing for result-specific geometry and the existing Ghumioo shell for the local marketplace journey. [Results reference](11_ATTRACTION_RESULTS_REFERENCE.md)

## Components and behavior

| Role | Implementation |
| --- | --- |
| Results page | The ticket results dispatcher uses the scoped Attraction Tickets results view after server validation and filtering. It retains `Container`, `Breadcrumb`, `ResponsiveGrid`, ticket photo credits, the shared empty state and the existing example-admission panel. |
| Navigation and criteria | The existing marketplace header and category directory precede a compact Nepal photo banner on desktop. The route opens the existing `TicketSearchForm` inside the shared dialog. The form reports validated edits back to the route controls and retains keyword, destination, visit date and quantity. |
| Filters and sorting | Desktop destination radios and shared filter checkboxes use the same validated destination, type and entry-validity IDs. On phones and tablets, Destination, Categories, Filters and Sort occupy four tracks. Category and filter sheets stage checkbox drafts before applying. Active chips remove filters individually. Clear all filters resets destination, type and entry validity while preserving the other search criteria. Clear search resets the complete query. |
| Product cards | The new attraction results variant reuses `CardFrame`, `CardImage` and `PriceDisplay`. Its photograph, title, location and subtype, admission and tier, and NPR per-ticket example price support quick comparison. Full venue terms remain in the linked inline example. |
| State and navigation | The results count comes from the filtered server catalogue. A transition announces an update and marks the retained inventory busy until the next results arrive. URL keys, sorting defaults, OR within facet groups, AND across groups, invalid-date and unknown-destination handling, refresh and browser navigation use the existing search contract. |
| Responsive presentation | At the measured desktop widths the sidebar is 274 px and three cards fill the listing area. The tablet view uses two tracks, and phones use a single track with 20 px side gutters. The shared sheet locks background scrolling and the scoped sheet body contains overflow with the header and action footer in view. |

[Route view](../../src/features/catalogue/tickets/results.tsx) · [Scoped controls](../../src/features/catalogue/tickets/results-controls.tsx) · [Card variant](../../src/components/marketplace/listing-cards.tsx) · [Search rules](../../src/features/catalogue/tickets/search.ts)

The four fixture examples fit on one page. Price sorting uses their actual example prices. Visit dates remain planning preferences, and entry validity describes the example ticket. Photos are illustrative and credited. Club, Mela and Event Tickets continue to use the existing generic ticket results layout. No global token or marketplace shell defaults were edited for this slice.

## Remaining product gap

The primary card links preserve the shareable `example=<id>#ticket-example` preview with venue, tier, entry conditions, per-ticket price and quantity estimate. Attraction-specific canonical detail routes and supplier-backed inventory are still open. An appropriate next slice is a canonical Attraction Tickets detail route with stable product identity, package terms and verified card navigation, using detail-role reference evidence. [Product navigation contract](03_PRODUCT_NAVIGATION_CONTRACT.md)

[Visual and functional verification](13_ATTRACTION_RESULTS_QA.md)
