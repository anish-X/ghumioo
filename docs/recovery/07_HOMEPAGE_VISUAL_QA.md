# Homepage visual and functional QA

Verified on 3 December 2026, Nepal time, using the Webpack production build and Chromium. Desktop and tablet used pointer contexts. The 390 × 844 and 360 × 800 captures used mobile touch emulation. All dimensions below are CSS pixels from the initial viewport. Offers Y is the top of the section relative to the viewport at scroll zero. [Before measurements](../../references/recovery/homepage/before/measurements.json) · [After measurements](../../references/recovery/homepage/after/measurements.json)

## Viewport measurements

| Viewport | Header height before → after | Hero before → after | Hero search before → after | Category area height before → after | Offers Y before → after |
| --- | ---: | --- | --- | ---: | ---: |
| [1920 × 1080](../../references/recovery/homepage/comparisons/ghumioo-1920x1080.webp) | 122 → 114 | 1920 × 340 → 1200 × 336 | 800 × 56 → 473 × 52 | 120 → 113 | 638 → 619 |
| [1440 × 900](../../references/recovery/homepage/comparisons/ghumioo-1440x900.webp) | 122 → 114 | 1440 × 340 → 1200 × 336 | 800 × 56 → 473 × 52 | 120 → 113 | 638 → 619 |
| [1280 × 800](../../references/recovery/homepage/comparisons/ghumioo-1280x800.webp) | 122 → 114 | 1280 × 340 → 1200 × 336 | 800 × 56 → 473 × 52 | 120 → 113 | 638 → 619 |
| [768 × 1024](../../references/recovery/homepage/comparisons/ghumioo-768x1024.webp) | 65 → 65 | 768 × 320 → 720 × 435 | 720 × 56 → 664 × 52 | 172 → 169 | 609 → 717 |
| [390 × 844 touch](../../references/recovery/homepage/comparisons/ghumioo-390x844-touch.webp) | 57 → 57 | 390 × 232 → 358 × 347 | 358 × 52 → 326 × 52 | 198 → 193 | 531 → 637 |
| [360 × 800 touch](../../references/recovery/homepage/comparisons/ghumioo-360x800-touch.webp) | 57 → 57 | 360 × 232 → 328 × 347 | 328 × 52 → 296 × 52 | 216 → 193 | 549 → 637 |

At 1440 px, the header utility row is 64 px and the category row is 48 px. The logo link is 128 × 44 and its raster mark is shown at 36 × 36. The global header search is 400 × 44. The hero and the content align at x = 120. The 52 px headline and 28 px section titles use Geist. Section spacing is 48 px on desktop and 32 px on tablet and phone. At 360 px the wordmark is now shown alongside the supplied mark.

The destination cards at 1440 px are 227 × 284 with 16 px gaps, up from 216 × 270 with 20 px gaps. The four-up experience rail uses 288 × 359 cards with 16 px gaps. At 390 px, destination cards are 150 × 188 and experience cards are 243 × 321, both with 12 px gaps. The 390 px destination rail is below the initial fold at y = 979. The stacked hero and full search action occupy more height on tablet and phone, with the first promotional tile beginning within the opening viewport at both phone widths.

Desktop headers stayed at y = 0 when the page was scrolled 600 px. Tablet and phone headers scrolled with the page. The browser regression also checked the 1024 px desktop transition with both partnership links in view, a single category row and the hero photo filling its panel. Across the six captures, document width equalled the viewport width and all homepage content images decoded. The captures logged zero page exceptions or console errors. [Desktop full page](../../references/recovery/homepage/after/1440x900-full.jpg) · [Phone full page](../../references/recovery/homepage/after/390x844-touch-full.jpg)

## Comparison to saved desktop reference

| Role | Observed difference and reason |
| --- | --- |
| Header and opening | The saved homepage shows a full-width photographic campaign with hero text over the image. Ghumioo uses a 1200 px inset composition with a navy copy panel and Pokhara photography. Both group utilities above discovery navigation and keep the first promotions below category shortcuts. Ghumioo offers two editorial cards for existing catalogue destinations. [Opening comparison](../../references/recovery/homepage/comparisons/desktop-opening.webp) |
| Category directory | The reference has an illustrated desktop drawer. Ghumioo opens a four-column popover anchored to the trigger, with the original category taxonomy, an icon shortcut row and a separate mobile sheet. [Category comparison](../../references/recovery/homepage/comparisons/desktop-categories.webp) · [Mobile sheet](../../references/recovery/homepage/after/390x844-touch-mobile-menu.jpg) |
| Search | The saved Klook panel shows popular searches and destinations in two columns. The Ghumioo query state shows a typed, ranked list with an entity type attached to each suggestion. These are different search states. The Ghumioo panel is usable from the keyboard and keeps its action visible on phone. [Search comparison](../../references/recovery/homepage/comparisons/desktop-search.webp) · [Keyboard selection](../../references/recovery/homepage/after/1440x900-search-keyboard.jpg) · [Phone search](../../references/recovery/homepage/after/390x844-touch-search.jpg) |
| Discovery | Both use portrait destination imagery and landscape listing imagery with browse links. Ghumioo shows five visible destination tiles at desktop and four product tiles. Listing metadata includes activity, location and example NPR price units. Klook campaign, offer and review content differs by market and session. [Destination comparison](../../references/recovery/homepage/comparisons/desktop-destinations.webp) · [Product comparison](../../references/recovery/homepage/comparisons/desktop-experiences.webp) |
| Editorial, benefits and footer | Ghumioo uses Nepal photography and lighter editorial tiles, adds the planned bidding stages and a compact supplier entry, and links current support and traveller tools in the footer. [Editorial comparison](../../references/recovery/homepage/comparisons/desktop-inspiration.webp) · [Footer comparison](../../references/recovery/homepage/comparisons/desktop-footer.webp) |

In the opening comparison, each image panel is 720 pixels wide. The saved Klook grid covers about 525 of those pixels, while the Ghumioo grid covers 600. The respective hero frames span about 720 and 600 pixels, and the search groups span about 360 and 237 pixels. These are normalized raster measurements.

The comparisons resize saved raster captures and align corresponding roles. CSS viewport, market, date, typography metrics and interaction timing for those captures remain unavailable. A same-role mobile or tablet homepage reference was unavailable, so those comparisons use Ghumioo's prior implementation. Live Klook homepage navigation returned HTTP 403. [Evidence and interpretation](05_HOMEPAGE_REFERENCE_SPEC.md)

## Functional coverage

- Opened all 14 category landings from the homepage directory. Verified category and result routes, existing filters, canonical destinations and the existing Attractions pilot at desktop and touch widths.
- Verified canonical homepage destination hrefs, Bhaktapur keyboard and touch navigation, history and reload, the full 11-destination directory, and the See All links for tours, stays and adventure. Opened a canonical tour plus selected stay and adventure preview URLs from their homepage cards.
- Verified keyboard suggestions, submitted search, case-insensitive destination matches, destination-first ranking, canonical tour results, exact stay preview results and an empty query-result state. Existing category aliases remain covered.
- Exercised mouse and keyboard carousel arrows and actual touch swipes via Chromium. Verified menu hover, pointer movement from trigger to menu, Escape, restored focus, keyboard activation, navigation sheet dismissal, short-phone scrolling and the mobile-to-desktop breakpoint.
- Opened Travel Bidding, Become a Supplier, Help, account, Wishlist and My Trips. Quote and partner destinations describe launch status. The fixture catalogue supports discovery and preview journeys.
- Eight axe-core scans covered the homepage, open search, menu or sheet and empty search at 1440 and 390 px. There were zero reported violations. Axe left portrait-card image contrast and the Radix sheet focus guards for manual review. The captures were inspected for text legibility, and browser tests verified focus placement, Escape and focus return. Physical devices, screen readers, Firefox and Safari were outside this Chromium run. [Axe output](../../references/recovery/homepage/after/accessibility.json)

## Verification commands

| Check | Result |
| --- | --- |
| `pnpm typecheck` | Passed. |
| `pnpm lint` | Passed. |
| `pnpm test` | 7 passed. |
| `pnpm build` | Turbopack failed at the PostCSS worker socket with an OS permission error, matching the audit failure. |
| `pnpm build --webpack` | Passed with the documented alternative. |
| `pnpm exec playwright test --workers=3` | 62 passed against the Webpack build, including the category and Attractions suites. |

The local build used cached pnpm 11.6.0. The verified storefront is ready for homepage presentation review. [Implementation and remaining product gaps](06_HOMEPAGE_RECONSTRUCTION.md)
