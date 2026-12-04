# Attraction Tickets presentation pilot

**3 December 2026, Nepal time.** The pilot is limited to `/categories/attraction-tickets`. It uses the existing Ghumioo shell, Nepal fixtures, licensed imagery and semantic links. The route has a centered 1160 px desktop grid, a photo hero with independent destination and date controls, compact subtype browsing, and a destination-led discovery rail. The default ticket landing and results variants still serve their existing callers.

The baseline is the saved Klook Attractions public page in English/USD, compared with Ghumioo’s English/NPR audit captures and Chromium 159.0.8154.6 pilot captures. The Klook touch capture uses iPhone 13 emulation and includes an app promotion. The desktop capture also includes campaign overlays. Measurements below use CSS pixels. [Observed and measured source](../audit/04_KLOOK_DESIGN_MEASUREMENTS.md) · [Reference dataset](../audit/klook-design-measurements.json) · [Approved contract](../audit/11_REVISED_DESIGN_CONTRACT.md)

## Matched views

| Viewport | Klook, Ghumioo before and Ghumioo pilot | Pilot only |
|---|---|---|
| 1440 × 900 | [Desktop comparison](../../references/recovery/attractions/comparisons/1440x900.webp) | [Viewport](../../references/recovery/attractions/after/1440x900.jpg) · [Full page](../../references/recovery/attractions/after/1440x900-full.jpg) |
| 1280 × 800 | [Desktop comparison](../../references/recovery/attractions/comparisons/1280x800.webp) | [Viewport](../../references/recovery/attractions/after/1280x800.jpg) |
| 768 × 1024 | [Tablet comparison](../../references/recovery/attractions/comparisons/768x1024.webp) | [Viewport](../../references/recovery/attractions/after/768x1024.jpg) |
| 390 × 844 touch | [Phone comparison](../../references/recovery/attractions/comparisons/390x844-touch.webp) | [Viewport](../../references/recovery/attractions/after/390x844-touch.jpg) · [Full page](../../references/recovery/attractions/after/390x844-touch-full.jpg) |
| 360 × 800 touch | Spot check | [Viewport](../../references/recovery/attractions/after/360x800-touch.jpg) |

[Saved destination picker](../../references/audit/klook/attractions-1440x900-destination.png) · [Pilot desktop picker](../../references/recovery/attractions/after/1440x900-destination.jpg) · [Pilot touch picker](../../references/recovery/attractions/after/390x844-touch-destination.jpg) · [Pilot desktop rail](../../references/recovery/attractions/after/1440x900-rail.jpg)

## Landmark comparison

Desktop fold offsets below distinguish viewport-relative positions from hero-relative positions. The pilot adds 58 px before the hero for the category row and outer divider. The contract flags fixed geometry differences above 4 px and fold landmarks above 8 px once the capture state is aligned.

| Landmark | Reference | Pilot and disposition |
|---|---|---|
| Utility and content alignment | 60 px utility. 1160 px inner grid at x140 and x60. | Exact at both desktop widths. The retained category row measures 57 px, plus the 1 px outer divider. Full header is 118 px. The shared header continues to scroll with the document. |
| Desktop hero and display | Full-bleed 340 px, display 44/58.08 at weight 600 and y116.96. | 340 px, Geist 44/58 at 600, y175. The +58.04 viewport offset is explained by the shared navigation. Original title, Nepal image and scrim are retained. |
| Desktop search and destination | Search 800 × 56, 140 × 44 action, 12 px corners. Destination about 213 × 44. Search y287 and destination y223. | Exact sizes. Search y345 and destination y281, both +58 from the added navigation. Visit date stays alongside destination. The opened dialog retains the existing local region layout at 672 px maximum width. The 800 px reference recommendation panel reflects a larger geographic catalogue. |
| Desktop subtype | 148 × 119.09, 40 px icons, 20 px gap, starts at y436. | 148 × 119, 40 px icons, 20 px gap, y494. Four evidenced fixture subtypes use one row. Local icon artwork and labels carry the Nepal taxonomy. |
| Desktop sample card | 216 × 273.75, body padding 8/12/12, media 214 × 133.75 at 8:5, 12 px corners, 20 px gap, title 14/21 at 600. | 216 × 274, media and body inset match, title 14/21 at 600. Compact metadata combines subtype and place to avoid the previous extra body height. Genuine admission and NPR per-ticket terms remain visible. |
| Desktop rail position | First rail y738.20 when the promo row hydrated, y580.09 before hydration. | y725. Adjusted for the navigation offset, the rail lands at y667. That is about 71 px before the hydrated reference and 87 px after its pre-promo state. The pilot uses a compact heading, fixture disclosure and Browse all link. It omits the campaign coupon row and offers. |
| Tablet | Reference document stays 1280 px wide at the 768 px viewport. | 768 px document, 720 px content and search, compact rail with working scrolling. Header retains the compact menu. The 80 px difference from the reference search width is intentional reflow. |
| Phone hero and controls | Utility 49 px before promotion. The live hero starts at y113 and is 241 px. Search is 350 × 36, 12 px below hero top. Title starts 96 px into hero. Destination trigger 195 × 29. | 53 px total header, 236 px hero, search 350 × 48 at the same hero-relative offset, and 44 px submit. Display 24/28 starts 82 px into the hero, 14 px earlier. The inline search retains its submit button, and the 171 × 44 destination and date controls share the lower row. These are intentional touch and functional adaptations. |
| Phone subtype and cards | Eight first-page subtypes in two rows. Sample tile 92.5 × 79.09 with 44 px icon. First destination/photo rail starts around y752 after campaign content. | Four 81.5 × 80 tiles with 40 px icons at 390. No duplicate taxonomy or extra page. Rail widths 163 px with a 12 px gap. First rail y555, about 197 px earlier in the viewport or 137 px earlier after the header offset. The difference reflects the absent promotion and smaller subtype inventory. |

The first review caught white picker labels on white capsule backgrounds and a card body 20 px taller than the comparison sample. Explicit type sizing restored the picker text color, and compact metadata placement reduced the measured card to 274 px. The display and search now align with the reference relative to the hero top.

## Implementation and verification

- [Ticket landing and preview](../../src/features/catalogue/tickets/pages.tsx), [ticket form](../../src/features/catalogue/tickets/search-form.tsx), [discovery cards](../../src/components/marketplace/discovery-cards.tsx), [listing cards](../../src/components/marketplace/listing-cards.tsx) and [carousel](../../src/components/layout/horizontal-carousel.tsx) opt into role-specific variants. [Scoped tokens](../../src/styles/tokens.css) and [shell overrides](../../src/styles/globals.css) activate on the Attractions landing marker. The optional 21st CLI was unavailable. The pilot reused installed components and licensed assets.
- Verified free-text entry, destination choice and Escape focus return, date preferences, validated result URLs, subtype filters, sorting and empty recovery through the existing ticket suite. Verified that a destination tile reaches its canonical page and a product card reaches its existing inline ticket example. Attractions does not yet have a canonical individual product detail route.
- All five measured viewport widths fit without document overflow or page exceptions. A 360 px touch check confirmed the 336 px date popover fit and the carousel controls stayed on the landing. Chromium touch emulation was used.
- axe-core reported no definite violations at 1440 and 390, with photo-overlay contrast marked inconclusive. Temporary text masking and background sampling gave minimum white-text contrast of 10.67:1 for the title and 9.22:1 for supporting copy at 1440, and 6.64:1 and 9.50:1 at 390. These samples cover the captured hero image and state.
- Webpack production build, typecheck, lint, 7 unit tests and 57 Chromium tests passed. The [pilot browser spec](../../tests/browser/attractions-pilot.spec.ts) also checks the geometry on Attraction Tickets and the default shell on the results route and Club Tickets.

The pilot is implemented and verified for review. Rollout to other routes remains pending pilot approval.
