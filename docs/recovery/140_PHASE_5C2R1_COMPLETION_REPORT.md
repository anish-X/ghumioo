# Phase 5C.2R.1 functional recovery and owner acceptance

This report records the running fixture at this checkpoint. The owner’s subsequent automatic-publication direction and recommended next checkpoint are in the [current architecture](142_AUTOMATIC_ANONYMOUS_QUOTATION_ARCHITECTURE.md) and [corrective plan](143_AUTOMATIC_ANONYMOUS_QUOTATION_PLAN.md).

7 December 2026, Nepal time. The isolated demo now starts in automatic, service-specific matching mode. The owner walkthrough uses ordinary authenticated pages and the existing persistent demo. [Start and test the demo](141_PHASE_5C2R1_OWNER_TESTING.md)

## What the owner encountered

The working Phase 5C.2R captures used the persistent demo with an explicit automatic-mode flag. The running demo at the start of this checkpoint served sign-in on port 3105. Chromium signed into the ordinary fixture accounts and found Fixture offer review, while the operator’s geographic link and the supplier’s locations and notifications links were absent. The existing launcher required the separate geographic flag to expose those routes and start the worker. The traveller’s profile also used a shorter new-request label when there was an existing draft. The operator overview directed staff to the historical manual matching queue.

Normal development on port 3000 initially had no listener. Its own database was at migration 011 and had no geographic job table. The additive local development update brought it to migration 017 with zero geographic jobs. Chromium then exercised the normal sign-in and public planning handoff. The normal runtime still has closed submission and matching gates. The geographic fixture role and supplier data live in the demo only.

| Environment | App and database | Matching and delivery |
| --- | --- | --- |
| Ordinary development | [Local development](http://localhost:3000/) · `ghumioo_dev` on loopback port 55432 | Geographic flag unset. No fixture delivery. |
| Persistent owner demo | [Demo sign-in](http://127.0.0.1:3105/login) · `ghumioo_demo` on loopback port 55433 | `pnpm demo:start` defaults to automatic. Local SMTP uses 1026, the local mailbox uses 8026 and SMS uses the deterministic fake adapter. `shadow` and `legacy` are explicit overrides. |
| Automated PostgreSQL and foundation browser suites | `ghumioo_test` on 55432, separate loopback application and SMTP listeners | Each suite supplies its own isolation flags, migrations and fixtures. |
| Phase 5C.2R browser captures | Existing demo on 3105 | Explicit automatic flag and historical trip-origin matching. |
| Phase 5C.2R.1 browser captures | Existing demo on 3105 | Default launcher and active verified service-location matching. |

## Product corrections

- A single launch command runs any pending migrations, applies the runtime grants, loads approved synthetic geography and starts the application and mailbox. The diagnostic command reports app and database availability, schema, branch counts and queue counts without credentials or identities.
- The account uses **Start a new travel request** even with a saved draft. A newly created draft opens in a fresh document. Saving a wizard step updates the editor from its own response, which preserves focus when continuing. The request editor names the matching location by service and keeps other route stops separate. The general trip origin is optional in this fixture mode.
- The operator overview and sidebar expose **Geographic matching** only for an explicitly authorized geographic fixture operator. **View match run details** shows the service location, eligible suppliers, issued grants and per-run channel outcomes. Publication still requires a separate exact reviewer assignment and a deliberate publish action.
- Customer progress names the applicable locality, explains a missing or unverified location and links to replacement editing. Hotels and tours can report a private bid while anonymous comparison remains empty until an authorized publication exists in a pilot category.
- The supplier opportunity identifies the applicable pickup, stay, meeting or venue locality. It shares the approved general area and service terms. Coordinates, private budget and customer identifiers remain protected.

## Active geographic policy

A customer selects an explicit location under the category-specific label. The worker resolves its verified catalogue revision and matches the line within an inclusive 50,000 m WGS84 geodesic radius. An arbitrary additional stop, the overall destination or a custom location cannot substitute for the anchor. Other service stops and qualifications continue to constrain coverage. A missing or unresolved location is recorded as **Location verification required**. A verified location with zero eligible suppliers produces **No eligible suppliers found**.

| Category | Active matching location |
| --- | --- |
| Hotels & Stays | Overnight stay location |
| Transport | Service pickup location |
| Self-drive Cars | Vehicle pickup location |
| Bus Rentals | First boarding location |
| Bike & Scooter Rentals | Vehicle pickup location |
| Tours & Experiences | Tour meeting location |
| Adventure | Activity launch location |
| Wildlife | Park or safari meeting location |
| Attraction Tickets | Attraction location |
| Club Tickets | Club venue |
| Mela Tickets | Fair venue |
| Event Tickets | Event venue |
| Swimming Pools | Pool facility location |
| Spa & Wellness | Treatment location |

The policy changes only eligibility for a private opportunity. Service availability still requires supplier confirmation. The verified fixture uses the PostgreSQL indexed search and WGS84 geodesic fallback. The local PostgreSQL installation still has no PostGIS extension available.

## Data and worker verification

Migration 017 adds an explicit location field to immutable service-line revisions and permits versioned service-location consent. The worker issues new grants only for `travel-opportunity-service-v2`, and each geographic opportunity has an exact candidate and service-line foreign key. Historical consent retains its version, existing opportunities retain their provenance and prior bids and published offers keep their scope. Rechecking old consent can never start a new policy job on the same revision. A replacement revision can receive the new consent.

Rehearsal on a protected isolated copy reconciled 23 historical table fingerprints, exact line references and retired transcript privileges. The persistent demo upgrade reconciled the same historical data and credential-file fingerprints after migration and before the new browser requests. No migration seeded new match jobs or notices. The demo startup continued to check six approved synthetic branches and one active fixture operator.

## Owner entry points

- [Sign in](http://127.0.0.1:3105/login) · [My profile](http://127.0.0.1:3105/account) · [My travel requests](http://127.0.0.1:3105/account/travel-requests) · [Start a new travel request](http://127.0.0.1:3105/account/travel-requests/new)
- [Supplier workspaces](http://127.0.0.1:3105/supplier) · [Local mailbox](http://127.0.0.1:8026/)
- [Platform operations](http://127.0.0.1:3105/operations/foundation) · [Geographic matching](http://127.0.0.1:3105/operations/foundation/geographic-matching) · [Fixture offer review](http://127.0.0.1:3105/operations/foundation/quotations)

Individual requests, opportunities, quotes, offers and runs should be opened through their visible links. The reviewer setup command explicitly assigns the operator to the chosen request revision and category. [Exact buttons, values and troubleshooting](141_PHASE_5C2R1_OWNER_TESTING.md)

## Remaining publication and production scope

Transport and Bus Rentals have the anonymous publishing contract, version validation and private preference behavior. The geographic pilot supports private bids in the other categories within approved scope. Their customer-facing publication policies need separate approval.

| Service family | Material terms a future anonymous publication must preserve |
| --- | --- |
| Hotels & Stays | Room and occupancy, nights, board, check-in and check-out, taxes or extra charges, availability and cancellation. Validate room-night totals, publishability of property-area and amenity facts, and safe handling of identifying information. |
| Self-drive and two-wheel rentals | Vehicle category, pickup and return terms, rental period, deposits and eligibility, insurance and usage limits. |
| Tours, adventure and wildlife | Meeting region, activity and session, group capacity, included guide, qualifications, relevant operating restrictions and cancellation or weather terms. |
| Attraction, club, mela and event tickets | Ticket class, authority, venue and date or window, included access, admission rules and material restrictions. |
| Pools and wellness | Treatment or admission scope, capacity or session requirements, inclusions and applicable time and cancellation conditions. |

Each supported publication will need a reviewed category-specific projection and material-term rules, precise quote/version linkage, matching price-unit and comparison tests, and permission/identity review. Production geocoding, external delivery, inventory confirmation, negotiation, commercial deals and identity disclosure remain outside this checkpoint.

**Phase 5C.3R recommendation.** Use the exact service lines, reviewed offers and audited geographic grants as foundations for the next design review after the owner accepts the demo. Further implementation requires separate authorization.

## Owner journey verification

The browser checks use normal clickable routes and distinct authenticated Chromium contexts against the running persistent app. Chromium actions are scripted and the desktop owner can repeat them using the same controls. Separate PostgreSQL fixtures cover timing and authorization cases that need controlled worker steps.

| Feature | Implemented and accessible | Exercise and verification | Scope |
| --- | --- | --- | --- |
| Profile and request draft | My profile → Start a new travel request → Create private draft | Chromium selected the route, category and service locations and moved through validation, saving and submission. Foundation browser tests also cover the ordinary planning and charter handoffs. | Live local application. The full bidding flow uses synthetic data. |
| Sharing and matching progress | Demo supplier sharing → Save sharing consent, then Matching by service | Chromium checked per-line matching and revocation. PostgreSQL verified exact scope, concurrency, location boundaries and historical-consent isolation. | Synthetic automatic policy. |
| Operating locations and coverage | Supplier workspaces → Operating locations | Chromium checked branch approval, named localities, party and unit capacity and no-store payloads. | Read-only synthetic branches. |
| Inbox and delivery | Supplier workspaces → Notifications, operator run details and the local mailbox | Chromium checked unread, marking read, authorized access and closure. PostgreSQL checked deduplication, retries, simulated receipts and queued suppression. | Persistent in-app, local SMTP and fake SMS. |
| Opportunities and private quotations | Opportunities or Open opportunity → Open quotation → Review quotation → Submit quotation; then Quotations | Chromium opened scoped opportunities and verified saved submissions. Database tests verify that stale, unverified and cross-tenant access fail closed. | Private synthetic quotations in approved categories. |
| Run details and counts | Platform operations → Geographic matching → View match run details | Chromium inspected resolved locality, eligible supplier counts, issued grants and local delivery outcomes. Integration checks deny access without the fixture capability. | Restricted diagnostics. |
| Review, customer comparison, preference | Fixture offer review → Open review → Publish anonymous offer; then Compare quotations → View offer → Save preference | Chromium used the terminal’s explicit exact-scope reviewer assignment, published on the ordinary web page and verified no-store comparison and preference action data. | Transport and Bus Rentals publication pilot. |
| Public publication for other categories and production delivery | Outside the current pilot | Private bidding is separate. See the material-term and production requirements above. | Publication and external delivery remain unsupported. |

The final build generated 121 static pages. Regression runs recorded 192 unit tests, 57 PostgreSQL tests, 17 foundation browser tests and 146 public storefront browser tests. After final navigation adjustments, 13 focused PostgreSQL cases and five focused foundation browser cases also passed. ESLint, TypeScript and diff checks passed.

### Category journey results in the persistent demo

| Scenario | Observed result |
| --- | --- |
| Pokhara hotel only | With the general origin blank, the Pokhara stay matched three approved hotel organizations. A hotel supplier submitted a private quotation and customer comparison showed zero published offers. |
| Kathmandu to Pokhara Bus Rentals | The Kathmandu boarding point matched one carrier, which submitted a quotation. The assigned reviewer published an anonymous bus offer through Fixture offer review. |
| Kathmandu Transport and Pokhara hotel on one request | Transport matched one Kathmandu carrier and the hotel line matched three Pokhara organizations. The traveller opened and saved the reviewed anonymous Transport offer. The supplier read its notice and published offers remained scoped to the appropriate traveller. |
| Pokhara local tour | The explicitly chosen Pokhara meeting point matched one guides organization. Its supplier submitted a private quotation and the traveller saw the private-quotation status. |
| Unverified locality | The custom hotel locality displayed Location verification required with a route to update the service. Its record had no automatic grant. |
| Carrier outside the radius | Pokhara pickup produced No eligible suppliers found. The carrier’s authorized opportunity list matched its pre-request state. |

The owner flows were verified in focused runs against the same persistent demo, with the radius case run independently. A separate restart check stopped the app and PostgreSQL, signed in again and opened the saved offer, the closed supplier notice and the operator runs through visible links. It also submitted a fresh hotel-only request and observed automatic matching after restart. Browser privacy checks inspected HTML, RSC and the preference action response, verified private no-store headers, and checked the restricted link in a different supplier account. [Responsive screenshots](phase-5c2r1-evidence/README.md)
