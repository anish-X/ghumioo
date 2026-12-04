# Canonical Tours & Experiences detail

**Scope.** The five Tours & Experiences fixtures have dedicated details. Bhaktapur old-town walk is the lead example because the existing fixture supplies an itinerary, location, walking conditions, duration, guide language, group limit and exact NPR guest price. Adventure, Wildlife, Attractions, stays, transport and rentals retain their current product navigation.

## Before and after

Playwright opened Tours & Experiences results filtered to Bhaktapur, then clicked the old-town walk on desktop and phone. Previously it opened the same results route with `example=bhaktapur-walk#example`. The primary link now opens [the canonical detail route](/listings/demo-tour-001/bhaktapur-old-town-walk). The homepage’s recommended tour cards, category landing and results cards, destination example links, and related tours use the same source-to-listing map. An independent Preview link on Tours & Experiences cards still opens the existing filtered inline itinerary.

[Before results and previews](../../references/recovery/product-detail/before/) · [After results, detail and interactions](../../references/recovery/product-detail/after/) · [Desktop detail](../../references/recovery/product-detail/after/1440x900-detail.jpg) · [Phone detail](../../references/recovery/product-detail/after/390x844-touch-detail.jpg)

## Reusable architecture

| Boundary | Responsibility |
|---|---|
| [Tour fixture enrichment](../../src/data/fixtures/listings/tours.ts) | Assigns explicit, stable demo IDs to category-scoped fixture keys. Holds mutable display slugs, supported package copy, itinerary highlights, supplied terms and optional media. |
| [Server listing catalogue](../../src/server/listings/catalogue.ts) | Joins enrichment to the existing experience fixture and validated destination. Resolves by stable ID on detail and by category plus fixture key on cards. Reuses fixture price, duration and capacity. Supplies gallery, related items and the isolated sample package. Extend this boundary for later category adapters. |
| [App Router entry](../../src/app/%28marketplace%29/listings/%5BlistingId%5D/%5Bslug%5D/page.tsx) | Canonical at `/listings/[listingId]/[slug]`. Resolves the record by ID, redirects a stale slug permanently, returns 404 for unknown IDs, and emits canonical and noindex metadata for fixtures. |
| [Tour presentation](../../src/features/listings/experience-detail.tsx) | Server-rendered breadcrumb, location link, overview, highlights, package details, conditions, related cards and photo credits. |
| [Gallery](../../src/features/listings/product-gallery.tsx) and [planner](../../src/features/listings/experience-selection.tsx) | Client state for media controls, Nepal-local preferred date validation and participant count. The desktop sidebar and mobile action area share one estimate. Date and party size are temporary planning inputs. |
| [Existing card and preview](../../src/features/catalogue/experiences/listing-preview.tsx) | Resolves canonical links for migrated entities. Keeps supplementary previews on their original URL contract and preserves other category families. |

Example packages represent the itinerary already in the source fixture. Each tour has one sample package. Participants use the same NPR per-guest rate, up to the fixture group limit. Explicit inclusion and exclusion terms stay visible within Package details. Unspecified terms are labelled as such. None of the migrated fixtures supplies cancellation terms. There is no availability lookup, purchase, payment or booking confirmation.

## Reference and media

The saved [Nepal heritage tour package screen](../../references/klook/desktop/packageoptionforunescoheritage.png) shows date and quantity grouped with packages and a separate itinerary column. The saved [attraction detail](../../references/klook/desktop/universalstudiosingaporeticketpage.png) and [package overview](../../references/klook/desktop/universalticketpageoverview.png) show a lead gallery, marketplace detail content and adjacent purchase summary. Those states inform the hierarchy and grouping. The screenshots do not establish live desktop interaction, measured geometry for the selected tour or mobile behavior. The [live audit](../audit/03_KLOOK_LIVE_REFERENCE_AUDIT.md) recorded HTTP 403 for its product samples. The Ghumioo detail layout remains provisional, including its touch action area.

The slice uses existing licensed destination media and adds [Bhaktapur Pottery Square by Vít Baisa](https://commons.wikimedia.org/wiki/File:Pottery_square,_Bhaktapur.JPG), converted to WebP under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Credits appear on the detail page. The optional 21st CLI was unavailable, so the slice uses existing repository primitives.

## Browser verification

Coverage includes primary links, deep links and refresh, filtered browser back and forward, the secondary preview link, all five canonical URLs, stale slugs, unknown IDs, gallery browsing and focus return, package terms, date validation, participant-driven NPR estimates and the mobile planning action. Visual inspection covered 1440 × 900, 1280 × 800, 768 × 1024, 390 × 844 touch and 360 × 800 touch. Device checks used Chromium emulation. Physical phones were unavailable.

`pnpm build --webpack`, `pnpm typecheck`, `pnpm lint`, 7 unit tests and 55 Chromium tests passed. The five capture widths showed no document overflow or page exceptions. Scoped axe-core checks at desktop and phone widths found no definite violations. The phone scan reported an inconclusive contrast check.
