# Destination discovery implementation

## Identity and route

`/destinations/[slug]` uses the existing fixture IDs as stable public slugs. The shared [destination registry](../../src/config/destinations.ts) now supplies reusable ID, label and geography to homepage and category fixtures and the typed search matcher. These labels describe city, town, village, region, area, park or reserve. Thamel and Lakeside have parent cities. Chitwan remains one region route, with the wildlife filter’s existing park label preserved in that context. The airport is still a transport endpoint. Gandaki, Bagmati and Kathmandu Valley are grouping labels without separate public pages.

The route serves Pokhara, Kathmandu, Chitwan, Bhaktapur, Bandipur, Annapurna, Ghandruk, Bardiya National Park, Koshi Tappu, Thamel and Lakeside. It declares canonical metadata and stays noindex while the catalogue is illustrative. Unknown IDs return 404. The explicit App Router branch has precedence over the holding-page catch-all, whose existing six destinations are unchanged. [Route entry](../../src/app/%28marketplace%29/destinations/%5Bslug%5D/page.tsx)

## Browse and search behavior

- The destination page uses the marketplace shell, breadcrumbs, credited Nepal photography, a destination-scoped GET search, filtered category links, fixture examples grouped into things to do, stays and transport, and nearby places where the registry provides a geographic relationship. Only populated catalogue groups render. Empty queries and no matches have distinct, honest outcomes. The custom-trip entry leads to the existing status page.
- The server assembles examples using current category matching and URL builders. Stays, experiences, tickets and leisure hand off the destination ID and supported keyword criteria. Driver-operated routes prefer departure matches and can fall back to arrivals. Rentals use pickup location. Mobility keyword matching narrows destination-page examples by title or category. Its category links carry route criteria because the current mobility search has no keyword field.
- The typed marketplace search matcher sends destination selections directly to their canonical routes and category selections to their existing landings. Free text still opens `/search?q=…`. Destination match labels distinguish them from categories. Existing category aliases and the 100-character bound remain.
- Category names and matching fixture examples give visitors the context for each results link. Existing product previews remain in those results. No prices, stock or fulfilment observations were added to the destination page.

[Page composition](../../src/features/destinations/discovery.tsx) · [Inventory projection](../../src/features/destinations/inventory.ts) · [Photo sources](../../src/data/fixtures/destinations/photos.ts) · [Search contract](../../src/config/marketplace-navigation.ts)

## Reference decision

The audit’s public destination URL returned HTTP 403. Indexed Klook material supported category-separated discovery and filtered handoffs. The photo, layout and responsive treatments are a **provisional Ghumioo destination design** using existing marketplace primitives and design tokens. The Attractions audit was not used to assign destination dimensions or claim fidelity. The optional 21st CLI was unavailable locally. This slice reused installed components and assets. [Reference coverage](../audit/03_KLOOK_LIVE_REFERENCE_AUDIT.md)

## Verification

`pnpm build --webpack`, `pnpm typecheck` and `pnpm lint` passed. Vitest passed all 7 unit tests. The Chromium suite passed all 50 tests against the Webpack production build.

- Compared the homepage card and click outcome on desktop and phone. Inspected the new Bhaktapur page at 1440 × 900, 1280 × 800, 768 × 1024, 390 × 844 touch and 360 × 800 touch. Document width matched the viewport. No page exceptions in the capture sweep.
- Verified canonical destinations, expected 404, preserved category links, destination-aware results, history, refresh, native new-tab navigation, keyboard activation, and touch scrolling/tap. Tests cover all 14 landings and results and all 11 destination URLs.
- axe-core scoped desktop and phone scans on the destination and global search found no definite violations. Search empty state now passes heading-order. axe reported the contrast check over nearby photos as inconclusive.

[Before evidence](../../references/recovery/destination/before/) · [After evidence](../../references/recovery/destination/after/) · [Destination desktop full page](../../references/recovery/destination/after/1440x900-bhaktapur-full.jpg) · [Destination phone full page](../../references/recovery/destination/after/390x844-touch-bhaktapur-full.jpg)
