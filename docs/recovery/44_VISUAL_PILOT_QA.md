# Phase 3A visual pilot QA

4 December 2026, Nepal time. Captures use the Webpack production build, Chromium at device scale 1, `en-NP`, Asia/Kathmandu, and reduced motion. Both phone sizes use touch emulation. Native screenshot dimensions are CSS viewport dimensions. The local visual archive is ignored by Git.

## Comparisons

| Role | Before, after and reference |
| --- | --- |
| Homepage opening | [1440 desktop](../../references/recovery/visual-consolidation/comparisons/home-desktop.webp) · [390 touch](../../references/recovery/visual-consolidation/comparisons/touch-home.webp) |
| Homepage discovery | [Destinations](../../references/recovery/visual-consolidation/comparisons/home-destinations.webp) · [Experiences](../../references/recovery/visual-consolidation/comparisons/home-experiences.webp) |
| Category directory and global search | [Desktop directory](../../references/recovery/visual-consolidation/comparisons/desktop-directory.webp) · [Desktop suggestions](../../references/recovery/visual-consolidation/comparisons/desktop-search.webp) · [Touch menu](../../references/recovery/visual-consolidation/comparisons/touch-navigation.webp) · [Touch suggestions](../../references/recovery/visual-consolidation/comparisons/touch-global-search.webp) |
| Attractions landing | [1440](../../references/recovery/visual-consolidation/comparisons/attractions-desktop.webp) · [1280](../../references/recovery/visual-consolidation/comparisons/attractions-1280.webp) · [768](../../references/recovery/visual-consolidation/comparisons/attractions-tablet.webp) · [390 touch](../../references/recovery/visual-consolidation/comparisons/attractions-touch.webp) · [Destination selector](../../references/recovery/visual-consolidation/comparisons/attractions-destination.webp) |
| Attractions results | [Desktop](../../references/recovery/visual-consolidation/comparisons/results-desktop.webp) · [Touch](../../references/recovery/visual-consolidation/comparisons/results-touch.webp) · [Touch filters](../../references/recovery/visual-consolidation/comparisons/filters-touch.webp) |
| Canonical detail and package selection | [Desktop opening](../../references/recovery/visual-consolidation/comparisons/detail-desktop.webp) · [Desktop packages](../../references/recovery/visual-consolidation/comparisons/packages-desktop.webp) · [Touch detail](../../references/recovery/visual-consolidation/comparisons/detail-touch.webp) · [Touch packages](../../references/recovery/visual-consolidation/comparisons/packages-touch.webp) · [Touch review](../../references/recovery/visual-consolidation/comparisons/review-touch.webp) |

The homepage reference search pane shows hero search. Ghumioo's paired desktop pane shows the persistent header entry. Gallery, package and homepage references with unknown CSS viewport support structural review. Native captures and measurements are available for each of the seven profiles. [Before archive](../../references/recovery/visual-consolidation/before/) · [After archive](../../references/recovery/visual-consolidation/after/) · [Evidence matrix](41_REFERENCE_EVIDENCE_MATRIX.md)

Additional homepage captures cover the stays and adventure collections, Travel Bidding, supplier acquisition and the footer at desktop and touch sizes. [Supporting homepage captures](../../references/recovery/visual-consolidation/supporting/)

## Rendered geometry

All measurements below use CSS px. Results positions are from the document top. The gallery and summary widths describe Ghumioo’s single-image detail and commerce layout.

| Viewport | Homepage hero height / search width | Attraction hero height / search width | First result y before → after / track width | Detail photo width × height / summary width |
| --- | ---: | ---: | ---: | ---: |
| 1920 × 1080 | 390 / 736 | 340 / 800 | 460 → 432 / 275 | 828 × 355 / 300 |
| 1440 × 900 | 322.5 / 736 | 340 / 800 | 460 → 432 / 275 | 828 × 355 / 300 |
| 1280 × 800 | 288 / 736 | 340 / 800 | 460 → 432 / 275 | 828 × 355 / 300 |
| 1024 × 768 | 288 / 736 | 340 / 800 | 460 → 432 / 322.5 | 628 × 269 / 300 |
| 768 × 1024 | 288 / 720 | 340 / 720 | 411 → 407 / 350 | 720 × 309 / bottom action |
| 390 × 844 touch | 252 / 358 | 236 / 350 | 271 → 275 / 350 | 350 × 197 / bottom action |
| 360 × 800 touch | 252 / 328 | 236 / 320 | 291 → 295 / 320 | 320 × 180 / bottom action |

At 1440 the homepage frame is 1065.6 px, hero search is 736 × 56 and the first experience card is 255.9 px wide with 8:5 media and a 15/20 title. Campaign and product section gaps follow the local 48 px desktop scale. The homepage raster establishes relative landmarks only. [Before measurements](../../references/recovery/visual-consolidation/before/measurements.json) · [After measurements](../../references/recovery/visual-consolidation/after/measurements.json)

- **Attraction landing** retains the measured 1160 px frame, 60 px utility row, 340 px hero, 800 × 56 search with a 140 × 44 action, 148 × 119 subtype tiles and 216 px product tracks. The 214 × 133.75 px media and 14/21 title match the measured roles. The desktop category row and its rules add 50 px above the hero, so search starts at y337 versus y287 in the reference. The first product begins at y719 versus y738 in the hydrated campaign reference. Ghumioo’s fold reflects its own four-subtype row, no promo hydration, and visible fixture disclosure. On touch the first product moves from y555 to y507 after the section action shares the title row. The local search is 48 px tall with a 44 px action for touch. [Approved targets](../audit/11_REVISED_DESIGN_CONTRACT.md)
- **Results** use a 132 px banner, 56 px breadcrumb, 274 px filter rail and 865 × 98 px results toolbar at 1440. The toolbar starts at y318 versus reference y272. Ghumioo has a second header row and uses its own count, query editor and 44 px controls. The first photo starts at y433. Its 273 × 170.6 px inner frame follows 8:5, with a 16/24 title below. Touch has the 390 px control row, 350 px card and first image at y276 versus about y249 in the campaign reference. Ghumioo uses a local title, search editor and disclosure above results. Tablet reflows instead of using the sampled 1280 px reference document. [Listing evidence](11_ATTRACTION_RESULTS_REFERENCE.md)
- **Detail** brings the 300 px summary to y182 at 1440, level with the 828 px gallery. The old 1160 px gallery placed the summary at y576. The desktop source shows a mosaic and a separate price column. The Ghumioo composition adapts that hierarchy to one illustrative photo per attraction. Sticky section anchors and the mobile action preserve access to the package and terms. Detail CSS measurements and touch reference, package review dialogs and exact sticky behavior remain unverified against Klook. [Detail evidence](14_ATTRACTION_DETAIL_REFERENCE.md)

## Interaction, content states and accessibility

- Through normal routes and controls, checked the shared directory, grouped menus, global and category search, destination picker, canonical card links, mouse drag, touch swipe, keyboard and focus return. Checked filter apply, list history, empty/invalid states, preferred date, quantity, NPR 1,700 example review, Tab containment and Escape. The seven viewport profiles ran with reduced motion. At 390 × 500, a touch swipe scrolled the filter body 130 px, left document scroll at zero and kept Apply in view. Sticky header focus rings were visible at 1024 and 1440. [Interaction checks](../../references/recovery/visual-consolidation/after/interactions.json) · [Overlay checks](../../references/recovery/visual-consolidation/after/manual-interactions.json)
- Isolated QA data exercised 1, 2, 3 and 7 cards at desktop, tablet and touch widths. Grid track widths remained 275, 350 and 320 px respectively as rows filled. Long English and Nepali titles and destinations wrapped, missing media showed the fallback, and changing to the second test package reset an out-of-range quantity to two and recalculated to NPR 2,500. The test-only route and data were in a disposable copy. The four public Attraction Tickets fixtures each supply one package. [Stress scenarios](../../references/recovery/visual-consolidation/stress/)
- All 14 landings and results were reached, with 59 distinct canonical listing URLs returning HTTP 200. The 13 non-pilot categories supplied 78 further landing, results and detail states at desktop and touch. Browser review checked header and first visible card/media behavior. The original tests cover both canonical journeys and the existing Bus Rentals handoff to Travel Bidding. [Canonical inventory](../../references/recovery/visual-consolidation/after/inventory.json) · [Family measurements](../../references/recovery/visual-consolidation/after/family-review.json)
- The final capture run measured 91 states and recorded 55 viewport captures, including the short filter sheet. There was no document overflow, broken visible image, page exception or console error. The 77 targeted axe WCAG A/AA scans had zero automated violations. Incomplete rules flagged photo contrast, scrollable regions and focus guards. The lowest sampled contrast for hero, banner and campaign copy was 4.93:1. The pilot action’s navy foreground measured 6.27:1 default, 7.56:1 hover and 5.19:1 pressed. The focus ring on white measured 7.19:1. Keyboard Escape, Tab containment and overlay scroll were verified with Chromium. [Axe](../../references/recovery/visual-consolidation/after/accessibility.json) · [Contrast](../../references/recovery/visual-consolidation/after/contrast.json) · [Browser errors](../../references/recovery/visual-consolidation/after/browser-errors.json)

## Regression results and limits

| Check | Result |
| --- | --- |
| `pnpm lint` | Passed |
| `pnpm typecheck` | Passed |
| `pnpm test` | 61 passed |
| `pnpm build --webpack` | Passed |
| `pnpm exec playwright test --workers=3` | 123 Chromium cases passed, including two scoped additions |

The supplied fixtures remain catalogue and selection examples. Actual phone hardware, other browser engines and assistive-technology sessions remain unverified. Comparable homepage touch/tablet and live product detail references remain unavailable. The reference’s stored campaigns and data differ from Ghumioo’s. The existing Turbopack worker-socket restriction is separately recorded. The installed 21st skills were reviewed, but a 21st executable was unavailable. The pilot used repository primitives and saved same-role evidence. [Turbopack baseline](20_TICKET_FAMILY_QA.md) · [Rollout plan](40_STOREFRONT_VISUAL_CONSOLIDATION_PLAN.md)
