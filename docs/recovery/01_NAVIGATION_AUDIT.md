# Destination navigation audit

**3 December 2026 · Playwright Chromium.** On desktop and iPhone 13 touch emulation, opened `/`, scrolled to **Popular destinations**, and clicked or tapped the **Bhaktapur** tile with the Kathmandu Valley caption. The URL changed to `/#experience-bhaktapur`. The H1 remained “Explore Nepal”, the page scrolled to the Bhaktapur old-town walk product example, and there was no modal. The reported tile is a destination, distinct from both the walk and the similarly photographed heritage promotion.

The shared destination card already renders a semantic link. The root cause was its target. Homepage fixture configuration assigned section fragments to place tiles, and the homepage reused those targets verbatim. In separate desktop probes, Bhaktapur on Tours & Experiences, Attraction Tickets, Hotels & Stays and Spa & Wellness went to the respective `/search?destination=bhaktapur` within each category. Those were working filtered links, though the tile represented a place. The destination page now offers equivalent category-specific handoffs.

Previous tests checked homepage section rendering, hero search, category navigation, and family-specific filters and preview flows. They did not click the Bhaktapur destination tile or require a canonical destination URL. The new regression suite covers browser history, refresh, modifier-click, touch scroll and tap, destination search, and category handoffs.

[Before card](../../references/recovery/destination/before/desktop-bhaktapur-card.jpg) · [Before click result](../../references/recovery/destination/before/desktop-after-click.jpg) · [Phone click result](../../references/recovery/destination/before/phone-after-click.jpg) · [Homepage](../../src/app/%28marketplace%29/page.tsx) · [Homepage fixture](../../src/data/fixtures/homepage/content.ts) · [Card components](../../src/components/marketplace/discovery-cards.tsx) · [New browser tests](../../tests/browser/destination-discovery.spec.ts)

## Navigation inventory

| Surface | Before | After |
|---|---|---|
| Homepage destination carousel | **Broken.** Six place-labelled cards used product or collection fragments. Bhaktapur went to the on-page example. | **Working navigation.** Each place tile uses its canonical route. Carousel controls and swipes stay on the current page. |
| Experience, attraction, stay, event, leisure and nightlife place tiles | **Working navigation** to category filters, with canonical place navigation missing. | **Working navigation** to the place. The destination page links back to matching category results with its validated destination. |
| Region cards | **Missing** as a separate directory. Gandaki, Bagmati and Kathmandu Valley appeared as labels, and broader Annapurna and Chitwan were mixed into the place rail. | Annapurna and Chitwan have one region-level route each. Administrative and valley labels serve as context. No generic region directory was added. |
| Homepage and header categories | **Working navigation** to canonical category landings. All categories opens an **intentional overlay**. | Category paths and overlay behavior are preserved. |
| Category subtype and transport/rental route cards | **Working navigation** to filtered results or preselected route criteria. | These task-specific links retain the same targets. A point-to-point route card describes a service, rather than a single place. |
| Homepage experience and stay cards | **Working navigation** to category landings, with **missing** canonical product journeys. | Category fallbacks remain. |
| Category listing cards | **Preview-only.** Query and anchor open inline examples for experience, stay, ticket, leisure or mobility listings. | Preview behavior and fixture notices remain. [Migration contract](03_PRODUCT_NAVIGATION_CONTRACT.md) |
| Promotional banners and editorial cards | **Working navigation** to themed category pages or in-page collections, e.g. adventure or the heritage ideas section. | Editorial and collection targets remain. Bhaktapur photography in a themed promotion does not change the action’s intent. |
| Offer cards | **Preview-only.** Lakeside breaks and Heritage days link to sample sections without actual deals. | Preview presentation and descriptive CTAs remain. |
| Search suggestions and submitted search | **Intentional overlay** and **working navigation** for categories. Destination discovery was **missing**. Empty global search skipped a heading level. | Typed destinations and categories route to their own pages. Empty search uses H2 under its H1. |
| See all or Browse all links | **Working navigation** to category results or another named collection. | Existing collection links remain. Destination pages add filtered category links. |
| Homepage carousel buttons | **Intentional controls** for rail movement. | Verified touch scrolling without navigation, followed by a successful tap on Bhaktapur. |
| Travel bidding and supplier entries | **Placeholder.** Quotes and partnership links reach status pages. | Place pages link to the existing custom-trip status page. Supplier entry retains its existing path. |

References for existing behaviors include the [listing cards](../../src/components/marketplace/listing-cards.tsx), [transport collection](../../src/features/catalogue/mobility/pages.tsx), [global search](../../src/components/marketplace/shell/global-search.tsx), [marketplace links](../../src/config/marketplace-navigation.ts) and [category browser specs](../../tests/browser/).
