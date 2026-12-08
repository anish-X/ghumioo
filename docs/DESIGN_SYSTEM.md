# Ghumioo design system

**Status** · Phase 3C results and Phase 3D details are accepted for continued development. Phase 3E storefront polish is ready for final product-owner review. The [Attractions pilot contract](audit/11_REVISED_DESIGN_CONTRACT.md) is approved for its scoped roles.

Use the [instruction hierarchy](../AGENTS.md#instruction-hierarchy) when applying this document. Public Klook evidence guides the layout and behavior of the matched marketplace role. The tables below preserve implemented values and earlier proposals as starting points. Their use in the codebase does not validate them against a reference. See the [live audit](audit/03_KLOOK_LIVE_REFERENCE_AUDIT.md) and [measured evidence](audit/04_KLOOK_DESIGN_MEASUREMENTS.md).

## Phase 3A.1 storefront roles

The category landings, destination discovery and scoped result and detail screens use charcoal `#212121`, secondary `#595959`, white, soft grey `#F5F5F5` and dividers `#E8E8E8`. Warm orange `#FF7900` represents the brand. Commerce actions use solid `#C74300` with white, a darker hover and a darker pressed state. A `#FFF2E8` tint and orange boundary carry package selection. Blue retains keyboard focus. The compact result and detail header uses the shared marketplace sheet. See the [active visual language contract](recovery/46_VISUAL_LANGUAGE_CONTRACT.md) for scoped tokens, responsive roles and state treatment. The tables below retain the defaults used by other routes.

## Brand and hierarchy

The supplied [Ghumioo logo](../public/brand/logo.png) is a 1254 × 1254 raster. The approved [transparent horizontal lockup](../public/brand/home-lockup.png) preserves the original wordmark and symbol in a 413 × 101 raster. The customer header and footer display it at 128 px on desktop and 120 px on phone. Representative raster samples include deep navy near `#021652`, orange near `#F66519` and blue near `#0A67F9`. The palette adapts these hues for legibility.

| Role | Proposed light value | Use |
|---|---|---|
| Ink | `#0B1B4D` | Primary text, headings and business shell |
| Secondary / muted text | `#35425C` / `#48556F` | Reading text and supporting metadata |
| Background / elevated / muted | `#FFFFFF` / `#FFFFFF` / `#F5F7FB` | Page, product panels and overlays |
| Subtle line / control border | `#DCE2EC` / `#7B879D` | Card dividers and visible control outlines |
| Brand primary | `#FF8A34` | Orange identity and original illustrations |
| Pilot action / hover / pressed | `#FF7925` / `#FF954F` / `#ED6915` | Marketplace selections and key actions, with navy foreground and `#983B10` control boundary |
| Default action / hover / pressed | `#B93812` / `#972C0E` / `#762709` | White foreground on existing customer and business controls |
| Selected surface and boundary | `#FFF0E5` / `#B93812` | Selected radio cards use a tint, boundary and native state |
| Link / focus | `#164DC7` | Links and keyboard focus ring |
| Success / warning / error | `#116348` / `#855000` / `#A62A24` | Pair with `#EDF8F3`, `#FFF5DB`, `#FFF0EF` and an explicit label |
| Promotional accents | `#FFC328` / `#00C5F4` / `#FF2461` | Yellow, cyan and pink in supplied brand artwork or restrained editorial icons |

Use imagery to establish place and the warm palette for travel storytelling. Keep page surfaces neutral and use charcoal text on pilot browse, results and detail screens. Put text on a solid backing or contrast-tested image overlay. Validate text, control and focus contrast in rendered combinations before approving tokens. Use real Nepal destinations, licensed or supplier-owned photos and supplier media permissions recorded at ingestion. Use descriptive alt text for meaningful media and an intentional neutral fallback.

## Type and rhythm

The typography table, spacing, radius and elevation values in this section are provisional where a page or component role lacks an approved specification. Use the pilot contract for Attractions display and compact discovery roles.

Keep the repository’s variable Geist for Latin UI. Chromium verified the local Noto Sans Devanagari subset as the glyph fallback for the Nepali sample. Its script range keeps the font off Latin-only requests. The [paired typography evidence](../references/recovery/visual-correction/typography/) compares the same content in Geist and Poppins. Use semibold headings, tabular figures for prices and quantities, and line heights that accommodate mixed scripts.

| Role | Desktop size / line height | Phone size / line height | Weight |
|---|---:|---:|---:|
| Homepage hero | 3.8vw up to 56 / 1.08 | 34 / 37 | 700 |
| Attractions hero | 44 / 58 | 24 / 28 | 600 |
| Page title | 36 / 44 | 28 / 36 | 700 |
| Section title | 28 / 36 | 22 / 30 | 650 |
| Card and panel title | 16 / 22 | 16 / 22 | 650 |
| Homepage compact card | 15 / 20 | 15 / 20 | 650 |
| Attractions landing / results product | 14 / 21 and 16 / 24 | 14 / 21 and 16 / 24 | 600 |
| Ticket selection price | 18 / 24 | 18 / 24 | 700 |
| Body and input | 16 / 24 | 16 / 24 | 400 |
| Supporting labels | 14 / 20 | 14 / 20 | 500 |
| Buttons | 14 / 20 dense, 16 / 24 standard | 14 / 20 dense, 16 / 24 standard | 600 |
| Campaign title | 18 / 22.5 | 18 / 22.5 | 600 |
| Dense metadata | 12 / 18 | 12 / 18 | 500 |

Proposed spacing scale in CSS px is 4, 8, 12, 16, 20, 24, 32, 40, 48, 64 and 80. Typical section gaps are 56–64 desktop, 40–48 tablet and 32–40 phone. Card content padding is 16 desktop and 12–16 phone. Use 8 px radius for tags, 12 for controls, 16 for cards and panels, and 24 for major hero corners. Pills suit chips and status badges. Use borders for normal cards and elevation for overlays, floating menus and pinned booking controls.

## Responsive composition

The layout tiers, widths, gutters, control sizes, card counts and media ratios below are provisional foundation values. Homepage, hotels, rentals, listing detail and other page roles need their own evidence before their visual baselines can be approved.

| Review width | Content | Catalogue and search |
|---|---|---|
| 1440 | 1200 px maximum inner width, about 120 px outer margins | Four browse cards, or three beside a 248–256 px filter rail. Context-dependent horizontal search. |
| 1280 | 1200 px maximum inner width, about 40 px outer margins | Same core grid with a 20–24 px gap. Detail booking rail about 320 px when space permits. |
| 768 | 24 px outer gutter, 720 px content area | Two or three browse cards based on content. Use filter sheet and stacked or two-row service search. |
| 390 | 16 px outer gutter, 358 px content area | Two compact cards for image-led browse when titles fit. Use a single column for hotel, transport, quote and detailed result rows. Stacked or progressive search. |

Start with layout tiers below 640, 640–1023 and 1024+ px. Let complex controls wrap earlier based on available width. Use a single brand and account row on phones and keep category access reachable without hover. Show optional editorial rails with visible scroll affordances and a keyboard alternative. Keep the detail gallery and booking controls ahead of secondary material. A mobile booking bar may pin the total and action when an offer is available. Reserve bottom inset and scroll padding to avoid obscuring content or keyboard focus.

| Component | Proposed shape and sizing |
|---|---|
| Homepage hero | Wide desktop crop near 3:1 at 320–400 px high. Recompose the image and search layout at narrow widths. Keep text legible at every crop. |
| Destination tile | 4:5 at about 175–220 px wide in desktop rails. Use a stable overlay for place name. |
| Activity or ticket card | 3:2 image, about 282–285 px card width in a 1200 px four-column grid. Let cards grow for long labels or multiple terms and align price blocks within a row. |
| Hotel result | Desktop card with 4:3 photo, around 220–260 px media width, and separate price column when space permits. On phone put the gallery above the name, terms and price. |
| Transfer or rental result | 4:3 or 16:10 media frame according to available vehicle imagery. Keep capacity and terms beside the price. Use containment when silhouette is important. |
| Detail gallery | Main 16:9 frame with secondary previews on wide screens. Phone uses one lead frame with a photo viewer and count. |
| Search controls | 52–56 px default height with explicit labels. Use a single range selector for stays and a date-plus-time selector for transport and rentals. |
| Buttons and filters | 48 px standard primary height, 40–44 for dense desktop secondary controls, 44 px minimum phone target. Keep clear pressed, loading, disabled, error and success feedback. Filter chips summarize active choices. |

## Discovery layouts

Category landings share an overlapping white search panel, soft grey fields with a visible interactive boundary and compact supported-type links. Place and route tiles use 3:2 media. Product rails use 8:5 media, legible metadata and explicit NPR units. At phone widths, rails show part of the next card, shortcuts can scroll, and the header offers global search through a 44 px icon link. Stays and transport reflow their fields according to the service being searched.

Destinations use the same palette and card anatomy with a contained landscape, a local query and collections backed by the destination inventory. One or two matches use compact image-and-text rows. Attraction Tickets retains its measured landing variant. The body tokens reach portalled search controls. [Category discovery architecture](recovery/49_CATEGORY_DISCOVERY_ARCHITECTURE.md)

## Interaction and content rules

- Give search submission and custom-trip requests separate actions. Use original working copy such as “Search Nepal” and “Request a custom trip.” Use “Send quotation” and “Review agency requests” in business workflows.
- Preserve filter and sort state in URLs for public results. A phone filter sheet displays selected values, clear, apply and the resulting count when available. Open overlays with an accessible name, trap focus where appropriate, support Escape and restore focus on close.
- Give destination, category and product cards a primary link to the appropriate canonical route. Use buttons for supplementary previews and actions such as saving, calendar navigation and quantity changes. Record missing canonical destinations as journey gaps. Visible labels remain when inputs are filled.
- Keep price units explicit and show NPR, deposits, exclusions and refund terms where relevant. Format money consistently with the selected locale. Show an equivalent mobile reading order for price and terms.
- Label exact workflow states and offer expiry. Keep supplier verification and quote visibility clear. Represent mixed booking modes and unavailable inventory with explicit text.
- Support keyboard navigation, screen-reader announcements, reduced motion, zoom, long business names, bilingual wrapping and touch. Check layouts with genuine inventory extremes and meaningful empty, loading and retry states.

## Foundation implementation

The table records current utilities and their implemented defaults. Use [tokens.css](../src/styles/tokens.css) for the palette, type scale, layout and motion variables. [globals.css](../src/styles/globals.css) connects them to shared Tailwind utilities. Run `pnpm dev` and open `/design-system` to try the controls. Production returns 404 for this route.

| Use | Tokens and utilities |
|---|---|
| Colour | `bg-background`, `text-foreground`, `text-muted-foreground`, `bg-primary`, `border-border`, `border-input`, `text-link` and the status foreground/surface pairs. Use the warm and cool brand gradients for brand examples or approved artwork. |
| Typography | `text-hero`, `text-title`, `text-section`, `text-card-title`, `text-body`, `text-label` and `text-meta`. Apply `font-title` for 650-weight section and card titles and `tabular-nums` for prices and quantities. |
| Layout | `page-container` caps content at 1200 px and applies 16, 24 or 32 px minimum gutters by tier. Use `max-w-(--container-search)`, `max-w-filter-rail`, `max-w-booking-rail` and `gap-section` for shared widths and rhythm. Tailwind spacing uses a 4 px base. |
| Shape and elevation | `rounded-md` for 8 px tags, `rounded-lg` for 12 px controls, `rounded-xl` for 16 px panels and `rounded-2xl` for 24 px hero corners. Use `shadow-sticky`, `shadow-float` and `shadow-modal` for raised surfaces. |
| Controls | Button defaults to 48 px, dense variants to 40 px on desktop and 44 px on phone, and the large variant to 56 px. Input supports a standard 48 px and search 56 px density. Pair fields with visible labels and use `aria-describedby` and `aria-invalid` for errors. Native disabled controls retain legible text. |
| Media | `aspect-hero`, `aspect-destination`, `aspect-activity`, `aspect-stay`, `aspect-vehicle` and `aspect-gallery`. Keep media aspect independent of card content height. |
| Focus and motion | Use `focus-ring` for a 2 px blue outline with 2 px offset. Feedback transitions affect background, foreground and border colours over 120 ms. Overlays fade in over 180 ms and out over 120 ms. Reduced motion removes transitions and overlay or skeleton animations. |
| Layering | Sticky 20, scrim 40, dialog or sheet 50, menu or popover 60 and tooltip 70. Use `z-(--layer-…)` for named layers and local stacking inside isolated components. |

### Reference adaptations and implementation choices

- **Phase 3A.** Shared category navigation uses one directory and a 48 px browse row. The desktop homepage browse shell is sticky. Other storefront screens use in-flow utility navigation and any necessary local sticky action. The homepage follows its 1168 px maximum, 28/40/48 px section rhythm, 3:4 destination rail and dedicated card ratios. Attraction detail uses a 300 px desktop commerce rail and 7:3 media inside its content column. See the [geometry by page role](recovery/42_STOREFRONT_DESIGN_CONTRACT.md).
- **Measured Attractions baseline.** The desktop inner grid measured 1160 px, with an 800 × 56 px search group, a 44 px-high search action, and a 12 px control radius. The compact discovery rail uses 8:5 media. The [pilot contract](audit/11_REVISED_DESIGN_CONTRACT.md) specifies scoped targets and covers type, subtype tiles and responsive behavior.
- **Provisional shared defaults.** The implemented 1200 px container, 3:2 activity frame and 48 px standard action are useful compatibility defaults outside the pilot. The 8:5 vehicle frame comes from the current implementation. Each role needs evidence before these values become an approved visual baseline.
- **Ghumioo adaptations.** Preserve the original brand, Geist or an approved licensed alternative, Nepal content and imagery, keyboard and touch access, and tablet reflow. Record any pilot changes in geometry driven by those requirements in the [recovery tracker](RECOVERY_PROGRESS.md).
- Additional brand accents are sampled by eye from the supplied logo. Pressed and disabled colours, elevation, motion and stacking values fill gaps in the proposal. The implementation is light-first. Dark theme values await a separate design decision.
- The calendar uses 44 px cells where space permits. On very narrow screens they shrink to keep all seven day columns visible.

### Phase 3C results and comparison

Category results use a compact utility header, a white editable query summary, a neutral result canvas and white comparison surfaces. The scoped results container shares the Attractions maximum width. General results use a 208 px filter rail on desktop and a bottom sheet on narrow layouts. Attraction Tickets retains its separately measured rail and toolbar. Cards use the established semantic palette and an 8:5 photo track. Allow three columns on wide screens, two on tablets and a single feed on phone.

Property and vehicle rows put media alongside the commercial terms. The phone layout groups a small photo with the title and terms and places the rate and action below. Price units stay explicit and estimates have their own line. Comparison actions use the orange primary token with a 44 px minimum target. [Phase 3C architecture and evidence](recovery/53_SEARCH_RESULTS_ARCHITECTURE.md)


### Phase 3D detail and selection

The compact detail header and marketplace semantic colours apply to all canonical listings. Experience, admission and leisure use a photo-led opening. Stays and vehicles lead with service identity and put the gallery and sticky NPR summary alongside one another on desktop. The attraction pilot keeps its narrower frame. Phone galleries show the lead and an explicit viewer action. Vehicle images use containment and area or class imagery retains a caption.

The detail section track stays on one row with an orange current marker. Offer selection pairs a visible warm surface with native radio state where choices exist. The desktop rail and the safe-area-aware mobile action share selection state and explicit NPR units. The same dialog groups valid example preferences, commercial terms and total with Escape, scroll containment and opener focus return. Selector layouts remain specific to the service. [Detail architecture](recovery/57_PRODUCT_DETAIL_ARCHITECTURE.md) · [Rendered geometry and states](recovery/59_PRODUCT_DETAIL_QA.md)

### Phase 3E storefront polish

Adventure, Wildlife, Pools and Wellness use a 3.65:1 single-photo gallery at desktop widths from 1024 px. Phone leads remain 16:9. The two pilot openings retain their separate gallery roles. Vehicle discovery cards and comparison thumbnails contain full silhouettes. Use a neutral fallback where the class lacks appropriately identified media. Destination collections with one or two products use compact image-and-text rows.

Use a white offer surface with the orange border and checked control where a selection is possible. A sole predefined offer can show its terms and rate without a chooser. The reviewed estimate uses a neutral scrim, a heading that receives initial focus, grouped preferences and a distinct total with a 44 px return action. Keep service-specific preference actions until a valid review is available. Date ranges name both days and months and share the year when appropriate. [Phase 3E implementation and native input exceptions](recovery/62_FINAL_STOREFRONT_IMPLEMENTATION.md)

## Phase 5A partner and business surfaces

Partner acquisition uses a bright editorial hero and photographs for the canonical category groups. Travel Bidding pairs an independently readable landscape panel with a compact white planner and a visible NPR total. Photos use the approved local asset library and visible credit disclosure.

The private application uses a restrained step indicator, a single form surface and draft, review or decision status visible in text. Platform decisions use the shared dialog and focus return. Supplier workspaces use a compact organization switcher and scoped navigation, with neutral status and profile panels. Use a scoped variant when changing these layouts.

## Phase 5A.2 authenticated workflows

Account and supplier navigation reuse a compact disclosure on phones and an icon-led menu on desktop. Both wizards share progress and save controls, category cards, structured fields and error focus. Review uses readable section summaries from the saved revision or active draft. Product data and security states retain their existing server boundaries. [Authenticated design contract](recovery/93_PHASE_5A2_AUTHENTICATED_DESIGN_CONTRACT.md)

## Phase 5UX workspace roles

Supplier and operations use a white header, a muted workspace canvas and a 92 rem frame. The rail is 14 rem for supplier work and 15 rem for operations. Gutters range from 12 to 32 px. A native menu replaces the rail below 1024 px. The shell keeps its current organization or platform role visible, gives content one main landmark, and reserves the storefront's photography hierarchy for discovery.

Use existing design tokens for headings, neutral surfaces, link blue, primary orange and semantic foreground/surface pairs. Split operational counts with a single neutral boundary and keep their link area focusable. Put warnings or instructions beside the action they affect. Keep human-readable status text with color. Controls use the existing touch height and a 16 px input type floor with coarse pointers in workspaces. Pending links use a polite live region and a reduced-motion-safe indicator. [Workspace specification](recovery/160_PHASE_5UX_NAVIGATION_AND_DESIGN.md)

The supplier activity and staff quotation queues show their existing filter forms from 640 px upward. On phones, a disclosure leaves more room for results and labels applied filters while closed. Customer request pages lead with the action still required from the traveller. Anonymous comparisons use a compact empty shortlist, and the exact offer page places the price breakdown first on narrow screens. [Phase 5UX.8 visual review](recovery/phase-5ux8-evidence/README.md)
