# Ghumioo component inventory

**Status** · Phase 3B discovery, Phase 3C results and Phase 3D fixture-backed details are accepted for continued development. Phase 3E storefront polish is ready for final product-owner review.

Use existing repository primitives where they meet the design and accessibility requirements. The repo contains a shadcn configuration and Button primitive, Tailwind tokens, Radix UI and Lucide. The following are UI responsibilities, with component boundaries to be validated during implementation. Related [routes](ROUTE_MAP.md) and [tokens](DESIGN_SYSTEM.md) define placement and styling.

Responsibilities and planned states describe the intended product. Visual sizing is provisional by role except where the [Attractions pilot contract](audit/11_REVISED_DESIGN_CONTRACT.md) applies. Use the [route inventory](audit/02_ROUTE_AND_FEATURE_INVENTORY.md) to check whether a destination or product journey exists today.

## Shared controls and discovery

| Component | Responsibility | Required states and adaptations |
|---|---|---|
| Marketplace header, category nav, mobile menu, footer | Brand, search entry, four browse groups, all categories, saved, trips, account and partner entry. | Anonymous and signed in, current destination, keyboard navigation, compact mobile header, expanded menu with focus return. |
| Button, link, chip, badge, status message | Distinguish navigation, actions, active filters and operational states. | Focus, hover, pressed, selected, loading, disabled and error. Pair status color with text. |
| Location combobox | Reuse destination matching for search and category forms. Use typed location kinds and stable identifiers. | Recent or suggested, typing, loading, results, empty, location error and keyboard selection. |
| Date, time and quantity fields | Single date, range or timed slot. Manage guest mix, rooms, passengers, items or vehicles. | Out-of-range and unavailable dates, required and invalid values, keyboard operation, local time label and mobile sheet when needed. |
| Service search variants | Keyword or activity, stays, transfer, rental and group travel. Keep an editable criteria summary on result pages. | Default, edited, invalid, applying, no results and preserved search. Layout from horizontal to wrapped or stacked. |
| Filter panel, filter sheet, applied chips and sort | Apply supported filter schema, show count, expose clear and restore criteria from URL. | Expanded or collapsed, pending vs applied, zero matches, unavailable options and back navigation. |
| Editorial hero, destination tile, collection rail, deal module | Surface real destinations, current promotions and curated listings. Destination and category tiles link to the canonical page for the named entity. | Image fallback, long names, no inventory, expired deal and accessible rail navigation. |
| Listing card variants | Activity/ticket, stay, transfer/rental. Use shared media and price components with service-specific attributes. Primary links lead to canonical listing details. A preview is supplementary. | Missing photo, unrated, saved, low availability, paused and expired promotion. Show price unit and material terms. |
| Result count, empty state, skeleton, pagination | Stable search feedback and progression. | Initial, loading, no matches, failure and retry. Preserve focus and avoid layout shift. |

### Phase 3B discovery components

| Component | Implemented responsibility |
| --- | --- |
| `DiscoveryHero` and `DiscoverySearchPanel` | Photo and contrast treatment, responsive overlapping search surface, route-scoped semantic colours and controls. |
| `DiscoveryShortcuts` and discovery rail sizes | Catalogue type and destination-aware result links, compact scrollable phone controls, keyboard focus, and partial next-card visibility. |
| `DiscoveryListingCard` and `CatalogueDiscoveryCard` | Shared media, metadata, price and canonical link. The adapter reads the existing experience, ticket, stay, transport, rental, charter, pool and wellness models. |
| Destination discovery template | Breadcrumb, place photograph, local query, inventory-backed groups, compact sparse layouts, related places and existing custom-trip entry. |

The landing variants sit beside the approved Attractions components and the existing results and detail variants. [Phase 3B architecture](recovery/49_CATEGORY_DISCOVERY_ARCHITECTURE.md)

## Detail and booking

| Component | Responsibility | Required states and adaptations |
|---|---|---|
| Listing header, gallery and photo viewer | Name, place, supplier, review summary and owned media with gallery controls. | Single image, no image, many images, fullscreen viewer and narrow gallery. |
| Overview and policy sections | Render service anatomy, itinerary, meeting point, access, eligibility, inclusions, cancellation and verified details as available. | Missing optional data, long or translated terms and linked reference points. |
| Option selector and availability panel | Match date/session, rate or package, quantity, vehicle and party configuration to supply. | Default, selected, closed, sold out, restricted, pending and changed availability. |
| Booking summary and action bar | Show chosen option, total, fees, price basis, expiry and primary action. | Desktop rail or inline panel, phone sticky bar, no option, quote-only, price change and pending confirmation. |
| Checkout, confirmation and trip record | Contact, terms consent, final summary, payment state when applicable and durable confirmation. | Validation, submitting, retry, payment pending/failed, inventory expired, confirmed and cancelled. Keep recoverable inputs. |
| Save control, saved listings and auth forms | Persist favourites and provide sign-in, verification and recovery. | Signed out handoff, new account, expired link, error and completion. |

## Requests and business workspaces

| Component | Responsibility | Required states and adaptations |
|---|---|---|
| Custom-trip request editor and agency RFQ editor | Shared destination, date, budget and scope fields. Personal preferences for travellers. Quantity and service lines for agencies. | Draft, publish, validation, no suppliers, edits, expired and closed. |
| Requests inbox and overview | Show owned requests or eligible supplier opportunities with status, due date and scope. | New, unread, no responses, filtering, permission denied and expired. |
| Quote composer and revision history | Configure availability, price units, validity, scope, inclusions, exclusions and terms. Attach edits to an immutable version. | Draft, submitted, revised, withdrawn, expired and stale. |
| Offer comparison | Compare version, supplier, price and inclusions, coverage, capacity and terms. | One or multiple offers, missing values and revised offer. Show compact stacked comparisons on mobile with consistent field order. |
| Private discussion and counteroffer | Maintain scoped messages, separate a proposed commercial revision from clarification, and expose timestamps. | Sending, failed and retried, unread, locked, expired, current and superseded revision. |
| Offer acceptance and booking handoff | Confirm actor, exact version, scope and terms. Show next step and status. | Pending agency countersign, already accepted, partial award, changed capacity and declined or expired. |
| Business shell, overview and table/list | Role-specific workspace navigation and operational views, including supplier onboarding checklist and booking counts. | Org switch, pending approval, role restrictions, responsive card summary and empty state. |
| Application and review | Business contact, category, service area, documents, plan terms and review timeline. | Draft, submitted, action needed, review, approved and rejected. |
| Listing editor and availability manager | Draft, preview, edit, publish, pause, archive, variant pricing and inventory. | Validation, bad media, unavailable slot, schedule conflict, moderation and permission states. |
| Booking operations and commercial summary | Booking detail, refunds or support cases, booked value, commission, settlement and plan visibility. | Pending, confirmed, cancelled, disputed, settlement pending or paid, and no activity. |

Build data mapping around stable roles and service variants so product views receive explicit availability, price and state. Keep component outputs testable through the public paths and organization workflows.

### Phase 3C results components

| Component | Implemented responsibility |
| --- | --- |
| `ResultsPage` and `ResultsEditor` | Results-only header, fixture disclosure and current criteria summary. Family search form in a scrollable sheet with restoration, cancellation and focus return. |
| `ResultsControls` and ticket results controls | URL-backed sort and facets, actual count, touch filter draft and clear/apply, vehicle class shortcuts and applied criteria. Ticket controls retain the pilot's dedicated destination and type entry points. |
| `MarketplaceResultCard` and `TicketResultCard` | Canonical photo comparisons with aligned explicit price units and an optional calculated estimate. Admission cards expose supported format and entry tiers. |
| `ComparisonRow` | Property and vehicle comparison layouts with scaled media, price, optional duration or room-night estimate, and one canonical action. |

[Category matrix](recovery/54_SEARCH_RESULTS_IMPLEMENTATION.md)


### Phase 3D product-detail components

| Component | Implemented responsibility |
| --- | --- |
| `ProductHeading`, `ProductGallery` and `ProductSectionNav` | Compact identity, adaptive media and lightbox. The sticky anchor track supports native hash navigation with a current marker. |
| `DetailLayout`, `DetailOverview` and `RelatedProducts` | Two-column desktop detail with a stacked flow at narrower widths. Bounded related discovery rail with canonical cards. |
| `PackageOffer` and `ItineraryTimeline` | Selected offer, terms and expandable supplied details. Itinerary stages label the actions present in the source. |
| `CommerceSummary`, `CommercePrice`, `MobileCommerceAction` and `MobileRate` | Explicit NPR unit and valid estimate, sticky action and incomplete/quote recovery using the current family selection. |
| `SelectionReview`, `ReviewFields` and `ReviewTotal` | Scoped neutral Radix overlay, heading focus on open, definition-list preferences, prominent example total, scroll containment and return to the desktop, inline or touch opener. |

The family planners own the domain inputs, validation and serializers. [Detail architecture](recovery/57_PRODUCT_DETAIL_ARCHITECTURE.md) · [Category matrix](recovery/58_PRODUCT_DETAIL_IMPLEMENTATION.md)

Phase 3E uses `PackageOffer` with a white body, selected boundary and native radio where choices exist. Fixed leisure, rental and charter offers use the same frame with their disclosures and rate. `ProductGallery` retains the supplied-photo layout and now uses a shallower desktop single frame only for the selected outdoor and leisure roles. `ComparisonRow` contains vehicle image silhouettes and preserves compact fallbacks for missing media. [Phase 3E implementation](recovery/62_FINAL_STOREFRONT_IMPLEMENTATION.md)
