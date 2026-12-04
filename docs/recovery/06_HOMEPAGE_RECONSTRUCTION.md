# Homepage and customer navigation reconstruction

**Scope.** Homepage `/`, shared marketplace navigation, global search, and the Help entry. The presentation uses Ghumioo's logo, Geist, palette, copy and credited Nepal photography. Saved desktop Klook captures establish the discovery order and browsing patterns. Visual rollout is awaiting homepage approval. [Reference specification](05_HOMEPAGE_REFERENCE_SPEC.md)

## Starting point and retained architecture

| Existing milestone | Verified starting point and handling |
| --- | --- |
| Updated design instructions | Option B and the Attractions contract were already documented. This milestone has its own homepage specification and scoped style rules. |
| Destination navigation and canonical routes | The registry already served 11 canonical destinations and the homepage destination cards already used them. Six homepage tiles retain canonical links. All destinations opens the same registry through `/search?type=destination`. Mustang is absent from the existing registry and homepage. |
| Canonical product detail routes | Five Tours & Experiences products already had stable listing IDs and canonical slugs. The homepage now uses the five records directly from the listing catalogue. |
| Corrected clickable cards | Shared semantic link cards and existing detail and preview contracts are reused. Homepage stays now open the selected room preview. Adventure opens the corresponding activity preview. |
| Attractions visual reconstruction | The pilot's landing roles, dimensions, images and criteria remain scoped to Attractions. Its existing desktop and touch tests are part of the verification suite. |
| Category architecture | All 14 dedicated landing and result routes remain in the same App Router structure. The existing registry, category criteria validation and accessible primitives remain the source of behavior. |

[Destination implementation](02_DESTINATION_IMPLEMENTATION.md) · [Tour details](04_TOUR_PRODUCT_DETAIL.md) · [Attractions pilot](04_ATTRACTIONS_PILOT.md)

## Reconstructed components and journeys

- The homepage uses an inset photo and search hero, a compact row of icon shortcuts, visual trip ideas, portrait destinations, and successive tours, stays and adventure rails. Seasonal ideas and local inspiration link to canonical destinations. The new hero and shell height are scoped to the homepage. The offer area explicitly presents trip ideas while offers are in development.
- The desktop homepage keeps two compact navigation rows in view on scroll. Category groups support hover and explicit activation, while the category directory and narrow-screen navigation sheet expose all 14 categories. Help, English and NPR, Wishlist, My Trips and account actions are reachable from the shared shell. The language and currency menus disclose the currently available defaults. The desktop homepage also links to Travel Bidding and Become a Supplier.
- Hero search, header suggestions and submitted search use the same normalized query and fixture index. Destination matches take precedence, followed by matched listings and categories. The index includes five canonical tours and selected accommodation, adventure and wildlife catalogue families. Stays, adventure and wildlife are identified as previews and point to existing validated category search URLs. Other category families remain discoverable by category name and aliases.
- Travel Bidding describes the four planned stages and links to `/custom-trips`. Become a Supplier links to `/partners` from the shell and homepage. Both destinations are existing launch-status pages. The new `/help` page provides browsing and preview guidance. Customer accounts, wishlists and My Trips remain holding pages.
- The content and prices are fixture-backed. The presentation does not add availability claims, discounts, ratings, booking, quotation submission or business applications.

## Files changed

| Area | Paths |
| --- | --- |
| Routes | `src/app/(marketplace)/page.tsx`, `src/app/(marketplace)/layout.tsx`, `src/app/(marketplace)/search/page.tsx`, `src/app/(marketplace)/help/page.tsx` |
| Shell | `src/components/marketplace/shell/marketplace-header.tsx`, `category-navigation.tsx`, `global-search.tsx`, `marketplace-footer.tsx`, `marketplace-logo.tsx` within the same shell directory |
| Presentation | `src/components/layout/horizontal-carousel.tsx`, `src/styles/globals.css` |
| Navigation and fixture data | `src/config/marketplace-navigation.ts`, `src/server/marketplace/search-index.ts`, `src/data/fixtures/homepage/content.ts` |
| Browser verification | `tests/browser/homepage.spec.ts`, `tests/browser/marketplace-navigation.spec.ts`, `tests/browser/destination-discovery.spec.ts` |
| Documentation and captures | `docs/recovery/05_HOMEPAGE_REFERENCE_SPEC.md`, `06_HOMEPAGE_RECONSTRUCTION.md`, `07_HOMEPAGE_VISUAL_QA.md`, `docs/RECOVERY_PROGRESS.md`, and `references/recovery/homepage/{before,after,comparisons}/` |

The repository currently ignores `docs/` and `references/`. The reports and captures are saved in those local directories.

The next implementation task after homepage approval is the Attraction Tickets results template, using the saved Theme Parks results as its own same-role baseline. [Visual and functional QA](07_HOMEPAGE_VISUAL_QA.md)
