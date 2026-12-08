# Phase 5UX route and interaction audit

Browser inventory of the persistent synthetic demo, 7 December 2026 in Nepal. The desktop census used Chromium at 1440 × 900 with reduced motion. Responsive assessment uses the paired viewport evidence. Priorities follow impact. P0 blocks access or risks incorrect scope. P1 obscures an actor's next step or the terms of a decision. P2 affects discovery, density or consistency. Planned routes are recorded as gaps. [Browser evidence](phase-5ux-evidence/README.md)

## Customer, public and authentication routes

| Route | Observed baseline | Priority and change | Required behavior and verification |
|---|---|---|---|
| `/` | Photography, category shortcuts, search and the custom-trip entry were discoverable. The touch menu could indicate the current destination more clearly. | P2. Refine utility links in the opening sheet and preserve the storefront composition. | Open the menu by touch and keyboard. Follow a category, close with Escape and reopen on a known utility route. |
| `/search`, `/search?type=destination`, `/destinations/[slug]` | Search exposed distinct destination and listing results. Bhaktapur opened its own page. | P2. Retain the canonical journeys. | A chosen entity opens its own URL. Review empty results and mobile search separately from specific category controls. |
| `/listings/[listingId]/[slug]` | Boudhanath heritage walk loaded its fixture-backed product detail. | P2. Keep the primary link on the named entity. | Preserve fixture and preview disclosure and valid detail URLs. |
| `/help`, `/partners`, `/custom-trips` | Three separate public entry roles loaded. The partner programme and traveller request have distinct actions. | P2. Keep the approved discovery and programme hierarchy. | Help, supplier entry and custom trip use their own URLs. |
| `/account/saved`, `/trips` | Wishlist and My Trips return holding pages. | P2. Preserve these explicit states. | These pages work as destination URLs. The fixture supplies no booking history or listing-save workflow. |
| `/login`, `/register`, `/forgot-password`, `/reset-password` | Sign-in reached the profile as each available actor. Registration and recovery routes showed their respective forms or token-entry states. | P0. Confirm session handling and safe return paths. | Verify normal form submission, expired and missing credentials, and authentication redirects through the foundation suite. |
| `/verify-email`, `/verify-email/confirm`, `/verify-email/change` | Direct entry to the pending page without state redirected while Chromium was loading it. The two confirmation routes displayed their expected entry state. | P0. Verify via registration or email change with a legitimate test token. | Valid verification completes once and a used or expired token fails closed. |
| `/account` | Supplier and operations entries occupied different parts of the profile. Under a delayed response both left the old page visible without feedback. | P0. Put authorized workspace entry links just below the profile title and announce pending navigation. | One activation, one destination, live authorization on reload, browser history preserved. |
| `/account/security`, `/account/organizations`, `/account/organizations/[id]` | Security, membership list and a supplier member's organization each opened. | P1. Keep account security distinct from organization permissions. | Use the selected membership URL and verify role-gated team and account actions. |
| `/partners/apply`, `/partners/application/[id]` | Applications entry opened. An applicant detail depends on an application reachable by its owner. | P1. Preserve the existing application lifecycle. | Owner application, staff decision and post-approval handoff use their existing routes. The census sampled the entry and staff application detail. |
| `/account/travel-requests`, `/account/travel-requests/new` | Request list and first draft entry opened. Creation, editing and submission are separate steps. | P1. Present progress and the saved draft state through the existing wizard. | One eligible service and four services follow the same draft lifecycle. Unsupported service deep links follow the existing contract. |
| `/account/travel-requests/[id]`, `…/edit`, `…/revision` | The request exposed progress, terms, sharing and editing together. Direct replacement URL without a replacement draft returned 404. | P1. Put consent near submission status, then compare, review and service progress. Show when service schedule and party inherit trip defaults. | Check saved draft, review, consent, cancellation and fresh authorization for a new revision. |
| `…/quotations`, `…/quotations/[offerId]/[version]` | Anonymous service grouping was present, but prices and comparison actions were distributed across narrow columns. | P1. Put unit and total prices, dates, attributes and next actions together in comparable cards. | Sort within each service. Open the exact version, shortlist privately and choose separately. |
| `…/review` | Current price and total appeared in a single vertical flow. | P1. Make the total and exact selections distinct. Keep availability and acceptance states actionable. | Verify partial totals, conditional availability, accepted history and replacement. |

## Public category inventory

Every row represents `/categories/[slug]` and `/categories/[slug]/search`. Both rendered a category heading in Chromium. Common checks are canonical navigation, touch and keyboard access, search controls, empty results and fixture disclosure. Baselines for different category roles use the relevant Ghumioo evidence. The Attractions measurements apply to the Attractions role.

| Category | Observed role and required continuity | Priority |
|---|---|---|
| `tours-experiences` | Guided experience discovery, category search and fixture listing detail. Custom quotes are available in demo scope. | P2. Retain role and links. |
| `attraction-tickets` | Attraction discovery and results with the approved photographic pilot. | P2. Preserve pilot geometry and touch search. |
| `hotels-stays` | Lodging discovery and search with occupancy and stay dates. Custom quotes are demo-scoped. | P2. Retain price basis and stay inputs. |
| `transport` | Private ride search uses route, schedule and party. Custom quotes are demo-scoped. | P2. Retain route selection and search. |
| `self-drive-cars` | Dedicated rental search and fixture results. | P2. Preserve pickup and return controls. |
| `bus-rentals` | Charter results, fixture vehicles and a dedicated custom quote handoff. | P2. Preserve passenger, route and timing scope in the handoff. |
| `bike-scooter-rentals` | Dedicated rental landing and results. | P2. Retain rental search. |
| `swimming-pools` | Dedicated pool entry and search. | P2. Preserve category scope through results. |
| `spa-wellness` | Dedicated appointment discovery and results. | P2. Retain its service role. |
| `adventure` | Dedicated experience discovery and results. | P2. Preserve category scope. |
| `wildlife` | Dedicated experience discovery and results. | P2. Preserve category scope. |
| `club-tickets` | Dedicated ticket landing and results. | P2. Preserve ticket scope. |
| `mela-tickets` | Dedicated ticket landing and results. | P2. Preserve ticket scope. |
| `event-tickets` | Dedicated ticket landing and results. | P2. Preserve ticket scope. |

## Supplier routes

| Route | Observed baseline | Priority and change | Required behavior and verification |
|---|---|---|---|
| `/supplier`, `/supplier/[id]` | Transport, hotel and experience accounts opened their own organization. Pending and suspended actors reached an empty workspace list. Overview split the organization identity from repeated card chrome. | P0 and P1. Keep the exact organization on its route and use a persistent workspace rail with a deliberate handoff. | Link discovery, one click, browser history, explicit organization choice and a generic unauthorized response. |
| `/supplier/[id]/business`, `…/team`, `…/operating-locations` | Business profile, team roles and location pages rendered. Business tools shared top-level navigation with quote queues. | P1. Group business tools in the rail. | Preserve membership permissions, canonical organization and existing verification policy. |
| `…/requests/customer`, `…/requests/customer/[opportunityId]` | Rows already had search, pagination and quotation actions. Service reference, party and matching locality were harder to scan from the queue. | P1. Expose authorized party, reference, schedule and quantity with the next action. | Filter, clear, page and open one exact grant. Tenant and grant checks run on every read. |
| `…/quotations`, `…/requests/customer/[opportunityId]/quotation` | The queue and opportunity-specific composer opened for Hotel, Transport, Bus Rentals and Tours & Experiences records. | P1. Put the service context before the editor, and label the draft estimate and authoritative review separately. | Preserve pricing units, revision history, validation, expiry, concurrency and publication scope. |
| `…/notifications` | Existing in-app notices and scoped availability requests used a single long page. Read state was mostly implied by the title. | P1. Make unread state explicit and put availability requests before delivery preferences. | A notice navigates once to its exact opportunity. Marking it as read changes only the current recipient's notice. |

## Platform operations routes

| Route relative to `/operations/foundation` | Observed baseline | Priority and change | Required behavior and verification |
|---|---|---|---|
| `/` | Overview had a count for all issued grants and supplier intake, with minimal visibility into quote exceptions. | P0 and P1. Introduce separate permission-scoped queue summaries and sectioned navigation. | Administrator and quotation-only staff retain separate grants. |
| `/travel-requests` | Submitted requests had their own staff page. | P1. Keep navigation grouped with matching and opportunities. | Staff see authorized fields, with projections separate from traveller-private data. |
| `/opportunities`, `/opportunities/[requestId]`, `/geographic-matching`, `/grants` | Recorded candidate/match and grant queues loaded. History and automatic geographic mode both had reachable routes. | P1. Link active matching work from the overview. | Show existing locality, eligibility, expiry and reason rules. Legacy issuance and automatic retry retain their existing restrictions. |
| `/quotations`, `/quotations/[sourceId]` | Queue and exact-version detail loaded. State, provider and timing ran together in long rows. | P1. Separate status and reference in the row, preserve the archive when clearing filters. | Filters, pagination, valid version links and role-scoped actions. Anonymous preview uses the safe projection. |
| `/acceptance` | Separate decision oversight opened with exact prices, statuses and historical terms. | P1. Promote the explicit, capability-gated route and clarify query feedback and status. | Verify request-filtered access and denial for unrelated actors. |
| `/supplier-applications`, `/supplier-applications/[id]`, `/supplier-organizations`, `/supplier-organizations/[id]` | Onboarding and verification had separate queues and detail pages. | P1. Group supplier administration and link to review from the overview. | Use real pending/suspended records and preserve verification, authorization and audit rules. |
| `/users`, `/activity` | User administration and audit entry opened under platform operations. | P1. Group them in the platform section. | Keep audit access restricted and preserve existing role checks on both screens. |

The App Router also has local component and design-system galleries at `/components` and `/design-system`, and service endpoints at `/api/account/session` and `/api/auth/[...all]`. They are engineering and authentication entry points. The API is exercised by the browser and integration suites. The galleries have no product workflow. Agency RFQ routes do not exist in the current App Router. Current agency scope is the planned route contract and any existing organization membership records. Native-device interaction, every catalogue fixture and independently provisioned restricted demo staff are outside the census evidence. [Route map](../ROUTE_MAP.md)
