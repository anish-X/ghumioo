# Ghumioo route map

**Status** · Proposed information architecture

Keep a common public shell, a traveller account area and organization-scoped workspaces. Use four top-level browse groups with an All Categories directory visible from the homepage. Expose “Request a custom trip” and “Partner with us” as distinct entry points. Owners and organization members access private records after sign-in.

## Public discovery and reservations

| Route | Purpose |
|---|---|
| `/` | Nepal discovery, search, category shortcuts, featured destinations, current offers and a custom-trip entry. |
| `/categories` | All fourteen categories and navigation groups. |
| `/categories/[category]` | Category search and selected destinations or subtypes. |
| `/search?type=destination`, `/destinations/[slug]` | Destination directory and cross-category browse. Canonical destination pages group eligible supplier cards separately from samples when supplier publication is enabled. Transport and bus cards are associated with their published departure location. |
| `/search` | Mixed or filtered results with shareable criteria. |
| `/categories/[category]/search` | Category results with dedicated criteria. Use distinct rendering for stays, transfer and self-drive where needed. |
| `/listings/[listingId]/[slug]` | Canonical product detail. Resolve by stable ID and redirect old slugs. |
| `/checkout/[sessionId]` | Planned commercial reservation route. The isolated accepted-quote checkout uses the private routes below. |
| `/trips/[bookingId]/confirmation` | Planned booking confirmation. My Trips currently explains the reservation holding state. |
| `/offers`, `/about`, `/help`, `/terms`, `/privacy` | Inventory-backed deals and company or support content. |
| `/custom-trips`, `/partners`, `/partners/agencies` | Traveller request and supplier information are available at the first two paths. The proposed agency programme page is unimplemented. |
| `/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password` | Account entry, email verification and recovery. Preserve safe return path. |

## Canonical categories

| Navigation group | Categories and slugs |
|---|---|
| Things to do | Tours & Experiences `tours-experiences`, Attraction Tickets `attraction-tickets`, Swimming Pools `swimming-pools`, Spa & Wellness `spa-wellness`, Adventure `adventure`, Wildlife `wildlife` |
| Stays | Hotels & Stays `hotels-stays` |
| Transport & rentals | Transport `transport`, Self-drive Cars `self-drive-cars`, Bus Rentals `bus-rentals`, Bike & Scooter Rentals `bike-scooter-rentals` |
| Events & nightlife | Club Tickets `club-tickets`, Mela Tickets `mela-tickets`, Event Tickets `event-tickets` |

Transport adds a route-type filter for airport transfers or point-to-point service. Programme and operational routes retain the same category taxonomy for matching, listing and RFQ lines.

## Private routes

| Actor | Routes | Access |
|---|---|---|
| Traveller | `/account`, `/account/saved`, `/trips`, `/trips/[bookingId]` | Signed-in owner. |
| Traveller bidding | `/account/travel-requests`, `/account/travel-requests/new`, `/account/travel-requests/[requestId]`, `/account/travel-requests/[requestId]/edit` | Verified request owner. The detail route shows progress and current offers for each requested service. `/account/travel-requests/new?plan=1&service=[category]` preselects an eligible service. Deep links use the same four-category policy as draft and submission actions. |
| Traveller request revision | `/account/travel-requests/[requestId]/revision` | Local demo only. Verified owner with a private replacement draft for the current submitted revision. |
| Traveller anonymous offer comparison and preference | `/account/travel-requests/[requestId]/quotations`, `/account/travel-requests/[requestId]/quotations/[offerId]/[version]` | Isolated Hotels & Stays, Transport, Bus Rentals and Tours & Experiences workflow. Verified owner, current revision and consent, current safe publication and live eligibility. The offer reference is independent of supplier quotation IDs. Raw legacy URLs fail closed. |
| Supplier onboarding | `/partners/apply`, `/partners/application/[applicationId]` | Applicant and assigned reviewers. |
| Supplier verification documents | Applicant application detail, operator supplier application detail, and `/operations/foundation/supplier-applications/[id]/documents/[documentId]` | Disposable local fixtures only. The verified applicant attaches generated samples to the saved revision. An independent operator with recent WebAuthn can review or download an exact clean document during application review. |
| Supplier workspace | `/supplier`, `/supplier/[orgId]`, `/supplier/[orgId]/business`, `/supplier/[orgId]/team` | Active supplier membership. Controls depend on role. |
| Supplier opportunities | `/supplier/[orgId]/requests/customer`, `/supplier/[orgId]/requests/customer/[opportunityId]` | Verified supplier owner or admin with current authorization to the exact opportunity. Isolated demo and fixture environments. |
| Supplier geographic workspace | `/supplier/[orgId]/operating-locations`, `/supplier/[orgId]/notifications` | Geographic fixture mode. Verified supplier owner or admin for the organization. Inbox links recheck the exact live grant. |
| Supplier quotations | `/supplier/[orgId]/quotations`, `/supplier/[orgId]/requests/customer/[opportunityId]/quotation` and `?view=review` | Isolated draft, review, submission and history. Active verified supplier owner or admin, exact live grant and tenant required. |
| Opportunity operations | `/operations/foundation/travel-requests`, `/operations/foundation/opportunities`, `/operations/foundation/opportunities/[requestId]`, `/operations/foundation/grants` | Isolated demo or fixture environment. Historical manual issuance is available for the four eligible categories in legacy fixtures without geographic jobs. |
| Geographic fixture operations | `/operations/foundation/geographic-matching` | Explicit geographic fixture operator capability. Select View match run details for the service role and locality, eligible supplier counts, issued grants and delivery status. The overview also offers retry and location revocation. |
| Platform operations | `/operations/foundation`, `/operations/foundation/supplier-applications[/[id]]`, `/operations/foundation/supplier-organizations[/[id]]`, `/operations/foundation/users`, `/operations/foundation/activity` | Role-protected dashboard, directories and existing audited administration actions. General audit reads remain closed. |
| Website editorial workspace | `/operations/foundation/website-content`, `/operations/foundation/website-content/[target]`, `/operations/foundation/website-content/[target]/preview/[revision]` | Disposable local fixtures. Independent platform administrators open the editor and private previews with current assurance. Publish and restore require recent WebAuthn in passkey mode. The approved public surface is `/`, `/help` and the 14 existing category landings. [Phase 4E](production/phase-4e-website-content/00_COMPLETION_AND_FINDINGS.md) |
| Internal quotation management | `/operations/foundation/quotations`, `/operations/foundation/quotations/[sourceId]?version=[version]` | Default isolated demo. Explicit internal read capability, separate exception and suspension rights, no conflicted parties. The queue filters by `request`, `category`, `status`, `publication` and `page`. For excluded categories, `archive=1` is required on both queue and detail for restricted historical reading. Decision controls apply to active scope. |
| Historical assigned fixture offer review | `/operations/foundation/quotations`, `/operations/foundation/quotations/[sourceId]` | Compatibility mode only. Active verified reviewer with an explicit current request-revision/service-line assignment. The queue, preview and decisions check that scope. Platform authority alone grants no bid visibility. |
| Supplier listing drafts | `/supplier/[orgId]/listings`, with `?category=[categoryId]` or `?edit=[listingId]` | Verified and eligible supplier with approved category and destination coverage. Active owners and admins can edit drafts. Submission requires verified account contacts and the publication flag. |
| Supplier listing review | `/operations/foundation/tour-listings` | Existing review URL for all enabled categories. The current queue distinguishes recorded publication from availability. Use `?view=history` to see the latest returned and withdrawn records. Existing independent platform administrator and recent verification requirements govern approval and withdrawal. |
| Supplier voice verification pilot | `/partners/application/[id]` and `/operations/foundation/supplier-phone` | One configured supplier draft. An email-verified applicant requests the code in their account, and an independent operator with recent WebAuthn verifies it after an outbound call to the saved number. |
| Supplier publication, bookings and commercial workflows | Listing moderation and availability, `/supplier/[orgId]/bookings`, `/supplier/[orgId]/bookings/[bookingId]`, `/supplier/[orgId]/commercial`, `/supplier/[orgId]/settings` | Planned. |
| Agency onboarding | `/partners/agencies/apply` | Planned signed-in applicant journey. |
| Agency procurement | `/agency/[orgId]` with `/rfqs`, `/rfqs/new`, `/rfqs/[requestId]`, `/rfqs/[requestId]/compare`, `/rfqs/[requestId]/offers/[offerId]`, `/bookings`, `/bookings/[bookingId]`, `/settings` | Planned, with membership and explicit publishing and award permissions. |
| Additional platform operations | `/operations/applications`, `/operations/listings`, `/operations/bookings`, `/operations/cases` | Planned domains for authorized staff with audited actions. |

## Navigation and state

- Give destination, category and product cards a primary link to their canonical entity route. Keep any preview as a supplementary action. The planned destination and listing paths above are not evidence that those routes exist. Check the [route and feature inventory](audit/02_ROUTE_AND_FEATURE_INVENTORY.md) and the browser before marking either journey complete.
- Use named, validated query keys on public results, including `q`, `destination`, `category`, `fromDate`, `toDate`, `sort` and `page`. Category-specific keys support occupancy, pickup/return or guest count. Remove empty defaults and reset pagination after filter changes.
- Keep contact fields, exact addresses where sensitive, quote details, individual bookings and payment state out of shareable URLs. Review search URLs before indexing, with canonical categories, destinations and listing pages as the default discovery surface.
- Maintain navigation state when returning from a product. Save request drafts across an auth return when authorized. Expose recovery for missing, stale, unauthorized, paused and unavailable resources.
- Map prototype hash entry points conceptually to public search, `/custom-trips`, `/partners` and private workspaces. Existing prototype hashes are research evidence for user intent.

## Corrected private route lifecycle

| Surface | Route | Authorization |
| --- | --- | --- |
| Automatic comparison and anonymous detail | Implemented on the traveller quotation comparison and version detail routes above. | Verified request owner, live consent, exact service line and latest authorized immutable publication. Use opaque offer references only. |
| Supplier submission and status | Implemented on opportunity quotation, supplier review and quotation history routes. | Active supplier owner or admin, exact tenant and grant. Return the actor’s submission and its own publication status. |
| Internal quotation oversight and exceptions | Implemented on the internal quotation management routes above. | Explicit internal quotation read with separately granted decision and suspension permissions. Generic platform role and customer offer links cannot open internal records. |
| Exact offer acceptance | Choose from the current anonymous offer detail and review at `/account/travel-requests/[requestId]/review`. | Verified request owner and latest eligible exact offer. One open choice per service line. Fixed dates or exact supplier reconfirmation establish readiness. |
| Availability requests | `/supplier/[orgId]/notifications` and the existing exact quotation detail. | Active authorized supplier owner or admin for the relevant quotation and grant. Only explicit proposals and relevant acceptance are visible. |
| Acceptance oversight | `/operations/foundation/acceptance`. | Separate current fixture acceptance capability. Conflict checks exclude the caller’s own traveller and supplier cases. |
| Synthetic traveller checkout and payment orders | `/account/travel-requests/[requestId]/checkout` and `/account/travel-requests/[requestId]/checkout/[orderId]` from trip review. | Verified request owner. Checkout rechecks exact accepted versions, schedules and effective synthetic payment policies. Saved orders and their allocations remain readable by their owner. |
| Synthetic payment order oversight | `/operations/foundation/payment-orders` | Separate current checkout-reader capability. Read-only, with own-customer and supplier-organization conflict exclusions. |
| Payment verification, booking and authorized contact access | Future provider and fulfilment stages. [Experience specification](recovery/168_PHASE_5C4_UX_SECURITY_AND_QA.md) | Exact accepted version, independently verified payment allocated to the service, and eligible fulfilment before any directional contact grant. |

Exact-version acceptance is enabled in the default isolated demo. Production commercial acceptance, payment and contact disclosure remain separate checkpoints. The assigned reviewer mode is available for historical fixture compatibility. The default isolated demo uses customer comparison, supplier submission and internal oversight through their existing routes. [Authorization and database contract](recovery/142_AUTOMATIC_ANONYMOUS_QUOTATION_ARCHITECTURE.md) · [Corrective roadmap](recovery/143_AUTOMATIC_ANONYMOUS_QUOTATION_PLAN.md)

## Phase 5UX navigation and observed routes

- `/account` shows supplier, platform operations, or quotation staff shortcuts when the profile and memberships authorize them. The exact organization stays in the supplier URL. The chooser under `/supplier` uses an explicit document navigation into that organization.
- The supplier and operations roots have separate workspace shells. Supplier groups work under Sales and Business. Operations groups Requests and offers, Suppliers, and Platform. Acceptance oversight remains a separate capability under `/operations/foundation/acceptance`.
- `/search?type=destination` is the implemented destination directory entry. The canonical destination details use `/destinations/[slug]`. The catalogue offers preview or fixture behavior for inventory. `/account/saved` and `/trips` currently render holding pages.
- `/agency/[orgId]`, agency RFQs, commercial checkout and booking confirmation remain planned. The audit records concrete routes, sample states and gaps. [Observed inventory](recovery/159_PHASE_5UX_ROUTE_AUDIT.md)

Consumer routing uses independent overnight, pickup and first-boarding anchors without Tours. Every Tours-containing request matches from the verified trip start and has one atomic package decision. Qualified supplier workspaces serve consumer packages. Agency procurement requires a separately authorized route and workflow.
