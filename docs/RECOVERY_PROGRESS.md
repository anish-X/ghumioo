# Marketplace reconstruction progress

**Decision · 3 December 2026, Nepal time.** Option B, staged presentation-layer reconstruction, is approved. Preserve the Next.js App Router, all 14 categories, validated URL criteria, working interactions, Nepal content and Ghumioo branding. The product scope continues to include customer travel bidding, Become a Supplier and agency B2B quotations.

## Milestones

| Milestone | Status | Scope and exit evidence |
|---|---|---|
| 0 · Align instructions and specifications | Complete | [Project hierarchy](../AGENTS.md#instruction-hierarchy), project skills, [design defaults](DESIGN_SYSTEM.md) and [approved pilot contract](audit/11_REVISED_DESIGN_CONTRACT.md) updated. Documentation-only verification. |
| 1 · Attraction Tickets landing pilot | Verified, awaiting rollout approval | Scoped measured hero, search, subtype and card roles. Desktop, tablet and touch captures and functional checks are recorded. [Pilot report](recovery/04_ATTRACTIONS_PILOT.md) |
| 2 · Homepage and global shell | Working desktop baseline approved | Product-owner approval applies to the desktop homepage for subsequent development. Same-role mobile visual fidelity remains unverified. [Corrections](recovery/08_HOMEPAGE_FINAL_CORRECTIONS.md) · [Review captures](recovery/09_HOMEPAGE_APPROVAL_REPORT.md) · [Image requirements](recovery/10_IMAGE_REQUIREMENTS.md) |
| 3a · Attraction Tickets results | Working baseline approved | Scoped Theme Parks listing adaptation with a desktop sidebar, three card tracks and a single-column phone feed. Approval is subject to the recorded reference and device-testing limits. URL-backed criteria and canonical card navigation verified. [Reference](recovery/11_ATTRACTION_RESULTS_REFERENCE.md) · [Implementation](recovery/12_ATTRACTION_RESULTS_IMPLEMENTATION.md) · [QA](recovery/13_ATTRACTION_RESULTS_QA.md) |
| 3b · Additional category results | Ticket and experience families verified | Club, Mela and Event use ticket-family adaptations. Tours, Adventure and Wildlife use category-specific experience attributes. Other category results retain their current presentation. [Implementation](recovery/19_TICKET_FAMILY_IMPLEMENTATION.md) · [QA](recovery/20_TICKET_FAMILY_QA.md) |
| 4a · Destination discovery and navigation | Complete | Eleven canonical fixture-backed destination pages. Homepage and category place tiles, typed global search and filtered category handoffs verified. [Navigation audit](recovery/01_NAVIGATION_AUDIT.md) · [Implementation and evidence](recovery/02_DESTINATION_IMPLEMENTATION.md) |
| 4b · Canonical Tours & Experiences details | Complete | Five fixture-backed tours use stable IDs and canonical URLs. Verified primary links, retained previews, package planning, stale slugs and touch behavior. [Implementation and screenshots](recovery/04_TOUR_PRODUCT_DETAIL.md) |
| 4c · Canonical Attraction Tickets details | Complete for fixture selection | Four stable product URLs, ticket selection with NPR estimates, legacy preview compatibility, and mobile landing corrections. [Reference](recovery/14_ATTRACTION_DETAIL_REFERENCE.md) · [Implementation](recovery/15_ATTRACTION_DETAIL_IMPLEMENTATION.md) · [QA](recovery/16_ATTRACTION_DETAIL_QA.md) |
| 4d · Club, Mela and Event Tickets | Complete for fixture selection | Three dedicated ticket journeys and 12 canonical listings. Shared estimates, category-specific admission and schedule descriptions, legacy previews and browser verification. [Architecture](recovery/18_TICKET_FAMILY_ARCHITECTURE.md) · [Implementation](recovery/19_TICKET_FAMILY_IMPLEMENTATION.md) · [QA](recovery/20_TICKET_FAMILY_QA.md) |
| 4e · Tours, Adventure and Wildlife | Complete for fixture selection | Shared experience discovery and results, five preserved tours, nine new canonical outdoor products, per-guest estimates and preference handoff. [Architecture](recovery/21_EXPERIENCE_FAMILY_ARCHITECTURE.md) · [Implementation](recovery/22_EXPERIENCE_FAMILY_IMPLEMENTATION.md) · [QA](recovery/23_EXPERIENCE_FAMILY_QA.md) |
| 4f · Hotels & Stays | Complete for fixture selection | Accommodation landing and results, five canonical properties, Nepal date-range and adult occupancy checks, nightly estimates and example review. [Architecture](recovery/24_ACCOMMODATION_ARCHITECTURE.md) · [Implementation](recovery/25_ACCOMMODATION_IMPLEMENTATION.md) · [QA](recovery/26_ACCOMMODATION_QA.md) |
| 4g · Transport | Complete for fixture selection | Dedicated one-way route search and comparisons, four canonical private rides, Nepal-local preferences, per-vehicle estimates, capacity validation and example review. [Architecture](recovery/27_TRANSPORT_ARCHITECTURE.md) · [Implementation](recovery/28_TRANSPORT_IMPLEMENTATION.md) · [QA](recovery/29_TRANSPORT_QA.md) |
| 4h · Self-drive Cars and Bike & Scooter Rentals | Complete for fixture selection | Dedicated search, eight canonical vehicle-class offers, Nepal-local pickup and return preferences, daily estimates, and example review. [Architecture](recovery/30_RENTAL_FAMILY_ARCHITECTURE.md) · [Implementation](recovery/31_RENTAL_FAMILY_IMPLEMENTATION.md) · [QA](recovery/32_RENTAL_FAMILY_QA.md) |
| 4i · Bus Rentals | Complete for fixture selection | Directed group charter search, four canonical charters, seating and luggage validation, per-trip examples, and the Travel Bidding handoff. [Architecture](recovery/33_CHARTER_ARCHITECTURE.md) · [Implementation](recovery/34_CHARTER_IMPLEMENTATION.md) · [QA](recovery/35_CHARTER_QA.md) · [Quotation handoff](recovery/36_CHARTER_QUOTATION_HANDOFF.md) |
| 4j · Swimming Pools and Spa & Wellness | Complete for fixture selection | Eight canonical examples, category-specific search and admission or session reviews. [Architecture](recovery/37_LEISURE_WELLNESS_ARCHITECTURE.md) · [Implementation](recovery/38_LEISURE_WELLNESS_IMPLEMENTATION.md) · [QA](recovery/39_LEISURE_WELLNESS_QA.md) |
| 4k · Production catalogue and availability | Planned | Extend the read model after agreeing on supplier-backed inventory and category-specific package and eligibility requirements. Start with one attraction availability quote. [Product navigation contract](recovery/03_PRODUCT_NAVIGATION_CONTRACT.md) · [Booking handoff](recovery/17_BOOKING_HANDOFF_CONTRACT.md) |
| 5 · Booking, customer bidding and supplier acquisition | Planned | Deliver separately scoped lifecycles. Validate real availability, server state, permissions, booking or offer terms, and recoverable failure paths. |
| 6 · Supplier and agency operations | Planned | Verify tenant-scoped supplier workflows and B2B quotations through authorized browser journeys with approved commercial policies. |

## Pilot baseline and open gaps

- The landing pilot uses the [measured Attractions evidence](audit/04_KLOOK_DESIGN_MEASUREMENTS.md), with 1440 × 900, 1280 × 800, 768 × 1024 and 390 × 844 touch comparisons. Preserve original Nepal content, media and branding, legible focus, touch targets and tablet reflow. Document any geometry differences these adaptations require.
- Saved desktop Klook homepage captures informed the reconstruction. Live homepage navigation returned HTTP 403 and a comparable mobile homepage capture is unavailable. The saved hotel landing and calendar provide role-specific observations. The saved car-rental opening informs the rental landing. Rental interaction states, results and detail still lack corresponding rendered evidence. Hotel and transport results and detail and touch product-detail templates remain provisional. [Homepage evidence](recovery/05_HOMEPAGE_REFERENCE_SPEC.md)
- All 14 categories have canonical fixture details and example reviews. Production inventory, availability and booking remain open. [Tour detail implementation](recovery/04_TOUR_PRODUCT_DETAIL.md) · [Ticket family implementation](recovery/19_TICKET_FAMILY_IMPLEMENTATION.md)
- Turbopack’s worker socket failed in the audit. The Webpack production build supported the passing browser suite. The audit results are a baseline for comparison with the next implementation run. [Test and quality report](audit/14_TEST_AND_QUALITY_REPORT.md)

## Attraction Tickets pilot verification

Scoped to the landing route. Verified the 1160 px grid, 60 px utility row, 340 px desktop hero, 800 × 56 px search, subtype tiles and compact discovery cards against measured evidence. Captured the four audit viewports plus a 360 px touch check. Webpack build, typecheck, lint, 7 unit tests and 57 browser tests passed. [Pilot comparison and deviations](recovery/04_ATTRACTIONS_PILOT.md)

## Destination slice verification

Desktop captures at 1440 × 900, 1280 × 800 and 768 × 1024, plus 390 × 844 and 360 × 800 touch captures, showed no document-width overflow. Verified direct load, back/forward, refresh, native new tab, keyboard and touch navigation, all 14 category landings and results, correct filtered handoffs and expected 404. Webpack production build, typecheck, lint, 7 unit tests and 50 browser tests passed. The destination layout is provisional because same-role rendered Klook evidence is unavailable. [Verification details and screenshots](recovery/02_DESTINATION_IMPLEMENTATION.md)

## Tour product detail verification

Webpack production build, typecheck, lint, 7 unit tests and 55 Chromium tests passed. Verified five canonical tours, legacy preview links, history and refresh, old-slug redirects, invalid product IDs, gallery browsing and focus return, package details, and desktop and touch planning estimates. Local captures span 1440, 1280, 768, 390 and 360 px widths without horizontal document overflow. The presentation uses saved Klook detail states as guidance and remains provisional without matching live or touch evidence. [Verification and evidence](recovery/04_TOUR_PRODUCT_DETAIL.md)

## Homepage and global navigation verification

The corrected fixture-backed homepage uses an edge-to-edge Pokhara hero, a transparent horizontal brand lockup, illustrated category shortcuts and directory, three curated campaigns and tighter discovery cards. At 1440px the inner grid measures 1066px and the hero search measures 736 × 56px. At 390px the hero is 252px high and the first destination photos begin at y780. Tablet and phone layouts are provisional because matching Klook homepage captures are unavailable. [Before and after](recovery/08_HOMEPAGE_FINAL_CORRECTIONS.md)

Webpack production build, lint, typecheck, 7 unit tests and 62 browser tests passed. Chromium verified the 14 category landings, canonical Bhaktapur and tour navigation, existing stay and adventure previews, search, keyboard, touch and browser history. Eight axe scans reported zero violations and rendered image-text contrast was checked. Travel Bidding and Become a Supplier still open their launch-status pages. The product owner approved the desktop homepage as the working baseline on 3 December 2026, Nepal time. [Review captures](recovery/09_HOMEPAGE_APPROVAL_REPORT.md) · [Initial QA](recovery/07_HOMEPAGE_VISUAL_QA.md)

## Attraction Tickets results verification

The first ticket card starts at y460 on desktop, y271 at 390 px touch and y291 at 360 px touch. Six before-and-after viewport captures showed no horizontal overflow or console errors. The results milestone passed the Webpack build, lint, typecheck, seven unit tests, 66 Chromium tests and ten axe scans with zero violations. The subsequent detail milestone verified the change from primary preview links to canonical product cards. Turbopack reproduced the sandbox worker-socket error. [Measurements, comparison captures and interaction results](recovery/13_ATTRACTION_RESULTS_QA.md)

## Attraction Tickets detail verification

The Webpack production build, lint, typecheck, seven unit tests and 74 Chromium tests passed. Six detail viewport captures showed no document overflow or serious console errors. Twelve axe scans reported zero violations. Verified the canonical discovery journey, legacy example links, gallery, preferred date, quantity, NPR estimates, recovery from invalid input, keyboard focus and touch controls. The shared horizontal lockup and corrected Attraction ideas rail were captured at 360 and 390 px. Domestic attraction photos and live inventory are still needed. The provisional detail presentation follows saved desktop marketplace patterns. [Detail QA and screenshots](recovery/16_ATTRACTION_DETAIL_QA.md) · [Booking handoff](recovery/17_BOOKING_HANDOFF_CONTRACT.md)

## Club, Mela and Event Tickets verification

Webpack production build, lint, typecheck, seven unit tests and 87 Chromium tests passed. The five viewport captures per opening cover each category landing, results and canonical detail. Settled-overlay and opening axe scans reported zero violations across 24 checks. The existing Attractions landing, results and detail preserved their measured landmarks. The added ticket records support example quantities and totals with supplied session, fair-edition and admission descriptions. Their calendar dates, precise venue terms and product-specific galleries remain future supplier data. [Responsive captures and verification](recovery/20_TICKET_FAMILY_QA.md) · [Booking handoff](recovery/17_BOOKING_HANDOFF_CONTRACT.md)

## Hotels & Stays verification

Webpack build, lint, typecheck, 29 unit tests and 98 Chromium tests passed. Forty-five screenshots at the five audit sizes showed no document-width overflow, broken visible images or browser errors. Twenty-eight axe scans reported zero violations. Verified destination and property discovery, Nepal date-range search, desktop and mobile filtering, canonical routes and history, room-night pricing and keyboard and touch review. The fixtures support one room type and rate per property and example adult occupancy. Supplier terms, property and room imagery, date-specific inventory and confirmed reservations remain open. The saved Klook calendar informed the landing controls. Results and detail geometry remain provisional. [QA and captures](recovery/26_ACCOMMODATION_QA.md) · [Booking handoff](recovery/17_BOOKING_HANDOFF_CONTRACT.md)

## Transport verification

Webpack build, lint, typecheck, 35 unit tests and 103 Chromium tests passed. Fifty-three screenshots at the five audit sizes showed no document-width overflow, broken visible images or browser errors. Thirty-two axe scans reported zero violations. The four canonical services bring the catalogue to 39 records and support one-way private transfers with time preferences, party and luggage validation and per-vehicle review. The adjacent Klook transport openings informed the search layout. Transfer results, details and touch geometry remain provisional. Live availability, supplier terms and fleet media remain open. [QA and screenshots](recovery/29_TRANSPORT_QA.md) · [Booking handoff](recovery/17_BOOKING_HANDOFF_CONTRACT.md) · [Image requirements](recovery/10_IMAGE_REQUIREMENTS.md)

## Experience-family follow-up

Adventure and Wildlife cards use the canonical product link for the title and card surface. The separate Preview action opens the legacy inline example. The experience journey suite covers canonical navigation from landing and results. Retain the following presentation work for a dedicated experience pass. [Card implementation](../src/features/catalogue/experiences/listing-preview.tsx) · [Experience browser journeys](../tests/browser/experience-family.spec.ts)

- Reduce the prominence of the Adventure and Wildlife Preview action and the size of the inline preview panels.
- Standardize date-input presentation across experience search and detail.
- Reassess the density of dark photographic overlays.
- Source product-specific media for the activities with only illustrative photos. [Image requirements](recovery/10_IMAGE_REQUIREMENTS.md)

## Record for each implementation milestone

Update its row with status and link to the implementation evidence. Record the affected routes and states, reference provenance and viewport/input context, local screenshots and the functional browser results. Include keyboard and touch behavior, final URLs, relevant tests and any preserved preview-only states. Log intended brand or accessibility adaptations, provisional choices and unresolved evidence or product gaps. A milestone reaches completion when both its functional and visual verification are recorded.


## Vehicle rental verification

Both rental categories complete the fixture-backed journey through canonical detail and example selection. Eight vehicle-class listings bring the catalogue to 47 records and fixture selection to 11 of 14 categories. The daily estimate charges one day per started 24 hours for one vehicle. Supplier rates and terms, fleet availability, media and reservations remain open. Both category journeys were captured at five viewports. Webpack, lint, typecheck, 46 unit tests and 109 Chromium tests passed. Forty-eight axe scans across 122 captured states reported zero violations. The reported Turbopack worker-socket restriction remains a separate baseline. [QA and screenshots](recovery/32_RENTAL_FAMILY_QA.md) · [Fleet handoff](recovery/17_BOOKING_HANDOFF_CONTRACT.md#vehicle-rental-fleet-and-reservations) · [Photo requirements](recovery/10_IMAGE_REQUIREMENTS.md)

## Transport follow-up

- Replace inappropriate vehicle and route imagery. The current sedan example shows a hatchback, and the Kathmandu–Pokhara route photo includes a tanker truck. Use class-accurate and route-relevant media. [Image requirements](recovery/10_IMAGE_REQUIREMENTS.md)
- Review the native pickup-time control across browsers and devices for inconsistent time presentation.
- Confirm the scheduled passenger transport scope from the original product material before implementing departures and per-seat inventory. The accepted Transport milestone covers private transfers. [Transport inventory contract](recovery/17_BOOKING_HANDOFF_CONTRACT.md#transport-inventory-and-fulfilment)

## Bus Rentals verification

Four canonical charters bring the catalogue to 51 records and fixture selection to 12 of 14 categories. The existing one-way price covers one vehicle and does not change with the number of travellers within capacity. Over-capacity groups and unsupported routes can bring validated route and party context into the existing Travel Bidding status screen. The Webpack build, lint, typecheck, 52 unit tests and 114 Chromium tests passed. Five viewport profiles, 65 captures and 60 axe scans record the layout, keyboard and touch checks. Charter-specific Klook captures, supplier fleet inventory and terms, production reservations and request submission remain open. [QA and screenshots](recovery/35_CHARTER_QA.md) · [Quotation scope](recovery/36_CHARTER_QUOTATION_HANDOFF.md) · [Fleet handoff](recovery/17_BOOKING_HANDOFF_CONTRACT.md#group-charter-inventory-and-fulfilment)

## Category journey completion

The eight pool and wellness listings bring the catalogue to 59 stable product identities. Lint, typecheck, Webpack, 61 unit tests and 121 Chromium tests passed. The two leisure journeys were verified at five viewport profiles with 82 scoped axe scans and zero reported violations. The selection column records fixture-backed review. Supplier confirmation, production availability, payments and fulfilment remain open. [Leisure and wellness QA](recovery/39_LEISURE_WELLNESS_QA.md)

| Category | Landing | Results | Canonical details | Example review |
| --- | --- | --- | --- | --- |
| Tours & Experiences | ✓ | ✓ | ✓ | Itinerary and guests |
| Attraction Tickets | ✓ | ✓ | ✓ | Dated admission |
| Hotels & Stays | ✓ | ✓ | ✓ | Room and night estimate |
| Transport | ✓ | ✓ | ✓ | One-way private ride |
| Self-drive Cars | ✓ | ✓ | ✓ | Vehicle and rental interval |
| Bus Rentals | ✓ | ✓ | ✓ | Directed group charter |
| Club Tickets | ✓ | ✓ | ✓ | Club admission |
| Mela Tickets | ✓ | ✓ | ✓ | Fair admission |
| Event Tickets | ✓ | ✓ | ✓ | Event admission |
| Swimming Pools | ✓ | ✓ | ✓ | Adult and supported child admissions |
| Spa & Wellness | ✓ | ✓ | ✓ | Session, preference and participants |
| Bike & Scooter Rentals | ✓ | ✓ | ✓ | Vehicle and rental interval |
| Adventure | ✓ | ✓ | ✓ | Activity and guests |
| Wildlife | ✓ | ✓ | ✓ | Experience and guests |

## Consolidated visual-polish backlog

- Review overly dark hero photography and inconsistent brand-orange treatments across route roles.
- Source professional, rights-cleared supplier and product photography. Revisit oversized galleries where the catalogue supplies few images.
- Standardize date and time controls, category icons, and header and navigation treatment across storefront roles.
- Review compact card density and mobile discovery hierarchy with actual catalogue content.
- Reduce legacy preview affordances that compete with canonical links. Keep fixture disclosures visible and proportionate.
- Extend same-role Klook evidence before making stronger fidelity claims, especially for touch detail and appointment selection.
- Revisit the Bus Rentals quotation handoff limit of 56 travellers and 50 luggage items for larger parties and multi-vehicle itineraries. [Quotation handoff](recovery/36_CHARTER_QUOTATION_HANDOFF.md)

## Phase 3A storefront visual consolidation

**4 December 2026, Nepal time.** Shared navigation, homepage and Attraction Tickets landing, results and canonical detail are implemented and verified for fixture journeys. Product-owner visual approval is pending. Chromium verified seven viewport profiles, including two touch sizes. The full regression reaches all 14 categories and 59 canonical products. The remaining families retain their category presentation with the shared shell, and their next rollout is recorded. Mobile homepage and mobile details remain local adaptations with unverified equivalent reference fidelity. [Plan and rollout](recovery/40_STOREFRONT_VISUAL_CONSOLIDATION_PLAN.md) · [Evidence matrix](recovery/41_REFERENCE_EVIDENCE_MATRIX.md) · [Design contract](recovery/42_STOREFRONT_DESIGN_CONTRACT.md) · [Implementation](recovery/43_VISUAL_FOUNDATION_IMPLEMENTATION.md) · [QA and comparisons](recovery/44_VISUAL_PILOT_QA.md)

## Phase 3A.1 visual language correction

**4 December 2026, Nepal time.** The homepage, Bhaktapur global search, Attraction Tickets landing/results/detail and Bhaktapur old-town walk detail have been corrected and verified on desktop, tablet and two touch profiles. All 14 category journeys and 59 canonicals remain reachable. Lint, typecheck, the Webpack production build, 61 unit cases and 129 Chromium cases passed. The remaining category roles have a provisional rollout contract. Product-owner visual approval is pending. [Reference review](recovery/45_VISUAL_CORRECTION_REFERENCE_REVIEW.md) · [Visual language and rollout contract](recovery/46_VISUAL_LANGUAGE_CONTRACT.md) · [Implementation decisions](recovery/47_VISUAL_CORRECTION_IMPLEMENTATION.md) · [Visual comparisons and QA](recovery/48_VISUAL_CORRECTION_QA.md)

## Phase 3B category and destination discovery

**4 December 2026, Nepal time. Accepted for continued development.** Thirteen category landings use the Phase 3A.1 discovery language, and Attraction Tickets retains the measured pilot. All eleven registered destinations use the shared inventory-backed discovery template. The rollout is verified against the existing fixture search, canonical detail, legacy preview and charter quotation paths. [Architecture](recovery/49_CATEGORY_DISCOVERY_ARCHITECTURE.md) · [Implementation](recovery/50_CATEGORY_DISCOVERY_IMPLEMENTATION.md) · [Visual and functional QA](recovery/51_CATEGORY_DISCOVERY_QA.md) · [Open storefront roles](recovery/52_REMAINING_STOREFRONT_GAPS.md)

## Phase 3C search results and comparison

**4 December 2026, Nepal time. Accepted for continued development.** All fourteen category result routes use the compact comparison rollout or the retained Attractions pilot. The complete browser suite covers the 59 canonical listings, eleven destinations, global and destination search, legacy preview URLs and the charter quotation handoff. The verification archive contains opening frames at five sizes, interaction captures and comparisons by family. Lint, typecheck, Webpack, 61 unit tests, 138 Chromium tests and 27 targeted axe scans passed. The earlier wellness-detail issue did not recur in ten isolated repetitions. Catalogue availability and pricing remain fixture-backed. [Architecture and reference evidence](recovery/53_SEARCH_RESULTS_ARCHITECTURE.md) · [14-category matrix](recovery/54_SEARCH_RESULTS_IMPLEMENTATION.md) · [QA and captures](recovery/55_SEARCH_RESULTS_QA.md) · [Phase 3D plan](recovery/56_PRODUCT_DETAIL_ROLLOUT_PLAN.md)

## Phase 3D product detail and selection

**4 December 2026, Nepal time. Verified for product-owner visual review.** All 14 categories and 59 canonical listings use the Phase 3D detail rollout. The two pilots keep their opening gallery geometry. Family planners provide editable preferences, service-specific NPR estimates and fixture reviews. Charter itinerary and capacity recovery lead to the existing Travel Bidding context. All canonicals passed direct, query-free canonical, fixture noindex and stale-slug checks. Visual evidence covers openings and full pages at five widths, paired comparisons and interaction states. Lint, typecheck, the Webpack build, 61 unit tests, 145 Chromium tests, ten isolated wellness repetitions and 31 targeted axe scans passed. The remaining reference, device and supplier gaps are recorded for review and Phase 3E. [Architecture](recovery/57_PRODUCT_DETAIL_ARCHITECTURE.md) · [14-category matrix](recovery/58_PRODUCT_DETAIL_IMPLEMENTATION.md) · [QA and comparisons](recovery/59_PRODUCT_DETAIL_QA.md) · [Phase 3E plan](recovery/60_FINAL_STOREFRONT_POLISH_PLAN.md)

## Phase 3E final storefront polish

**4 December 2026, Nepal time. Ready for final product-owner approval.** All 14 category journeys, 59 canonical listings and 11 destination routes were verified on the Webpack production build. The milestone improves discovery depth, photo accuracy, offer selection and the fixture review. The product pilot layouts and result opening positions match the accepted regression baselines. Lint, typecheck, 61 unit tests and 146 Chromium tests passed. Both wellness cases passed ten isolated repetitions. The 64 targeted axe scans reported zero violations, and 356 measured states had zero document overflow. Supplier media and commercial inventory, physical-device coverage and dedicated reference gaps remain open. The Phase 4 plan defines the authorization and database foundation for the future Travel Bidding workflow. [Audit](recovery/61_FINAL_STOREFRONT_AUDIT.md) · [Implementation](recovery/62_FINAL_STOREFRONT_IMPLEMENTATION.md) · [QA](recovery/63_FINAL_STOREFRONT_QA.md) · [Completion report](recovery/64_STOREFRONT_COMPLETION_REPORT.md) · [Phase 4 readiness](recovery/65_PHASE_4_TRAVEL_BIDDING_READINESS.md)

## Phase 4A marketplace foundation

**4 December 2026, Nepal time. Verified in the isolated foundation harness.** The owner’s normal development path required the Phase 4A.1 recovery below. PostgreSQL and Better Auth now support verified customer accounts, profile editing, supplier organizations, scoped membership, invitations, platform review and append-only audit events. The Travel Bidding handoff restores revalidated charter context after sign-in and still shows submission availability. Lint, typecheck, Webpack, 61 unit cases, 146 storefront Chromium cases, eight PostgreSQL integration cases and three account Chromium journeys passed. Fourteen responsive axe scans reported zero violations. The route sweep verified 14 landings and results, 59 canonical listings and 11 destinations. A disposable PostgreSQL backup restored successfully and supported a signed-in organization read. External SMTP delivery, public HTTPS behavior and physical-device testing remain open. [Architecture](recovery/66_MARKETPLACE_FOUNDATION_ARCHITECTURE.md) · [Database setup](recovery/67_DATABASE_SCHEMA_AND_MIGRATIONS.md) · [Authorization](recovery/68_AUTHORIZATION_AND_TENANCY_CONTRACT.md) · [Implementation](recovery/69_FOUNDATION_IMPLEMENTATION.md) · [QA and evidence](recovery/70_FOUNDATION_SECURITY_AND_QA.md) · [Phase 4B plan](recovery/71_PHASE_4B_CUSTOMER_BIDDING_PLAN.md)

## Phase 4A.1 recovery and Phase 4B Travel Bidding

| Checkpoint | Work recorded |
| --- | --- |
| A · Authentication recovery | Reproduced the normal-development login and registration failure. Added local database setup, restricted roles, loopback mail and readiness diagnostics. Verified registration, mail delivery, sign-in and sign-out on the running development application. [Recovery](recovery/72_AUTHENTICATION_RECOVERY.md) |
| B · Account and operations | Focused account forms, shared workspace navigation, profile and security, organization access and authorized supplier provisioning. Normal-development browser verification covers invitations, role changes and revocation. [Interfaces](recovery/73_ACCOUNT_AND_ORGANIZATION_INTERFACES.md) |
| C · Public landings | Owner-brief layouts on the Travel Bidding and supplier routes, licensed photography, editable example prefill, canonical partner category links and application status. [Design](recovery/74_BIDDING_AND_SUPPLIER_DESIGN_CONTRACT.md) · [Implementation](recovery/75_BIDDING_AND_SUPPLIER_LANDING_IMPLEMENTATION.md) |
| D · Private planner | Five steps, revision storage, public and charter seed validation, private itinerary, service and budget fields. [Architecture](recovery/76_CUSTOMER_BIDDING_ARCHITECTURE.md) · [Schema](recovery/77_CUSTOMER_BIDDING_SCHEMA_AND_SECURITY.md) |
| E · Lifecycle and dashboard | Owner-scoped lists and details, optimistic revisions, transactional submission and cancellation, with submission closed by default. [Implementation](recovery/78_CUSTOMER_BIDDING_IMPLEMENTATION.md) |
| F · QA | Normal development verified for identity, operations and gated drafts. Webpack, 61 unit cases, 12 PostgreSQL cases, six account and bidding Chromium journeys and all 146 storefront Chromium cases passed. The QA record lists targeted checks, viewport evidence and release prerequisites. [QA](recovery/79_CUSTOMER_BIDDING_QA.md) |

Supplier onboarding and quotations remain future work. [Phase 5A plan](recovery/80_PHASE_5A_SUPPLIER_ONBOARDING_PLAN.md)

## Phase 5A supplier onboarding

| Checkpoint | Work recorded |
| --- | --- |
| A · Normal development | Verified the running local server and SMTP, standard account flows, operations and persisted requests. [Checkpoint record](recovery/81_PHASE_5A_SUPPLIER_ONBOARDING_ARCHITECTURE.md) |
| B · Public pages and accounts | Refined the two public layouts and account entry. Separate owner screenshots were unavailable. [Visual refinement](recovery/83_PARTNER_AND_BIDDING_VISUAL_REFINEMENT.md) |
| C · Persistent application | Migration 004 adds versioned application data, catalogue scope and transition history. It applied to fresh and existing databases. [Schema](recovery/82_SUPPLIER_ONBOARDING_SCHEMA_AND_SECURITY.md) |
| D · Applicant experience | Verified applicants can save and resume a five-step private application, review corrections and see decisions. [Application](recovery/84_SUPPLIER_APPLICATION_IMPLEMENTATION.md) |
| E · Platform review | Authorized queue, protected search, decisions and atomic supplier provisioning. Submission requires an explicit server setting. |
| F · Supplier workspace | Separate business layout, scoped profile and status, organization switching and shared team controls. [Workspace](recovery/85_SUPPLIER_WORKSPACE_IMPLEMENTATION.md) |
| G · QA | Verified normal development, isolated application approval, responsive layouts, migrations, and storefront regression. [QA](recovery/86_SUPPLIER_ONBOARDING_QA.md) · [Completion](recovery/87_PHASE_5A_COMPLETION_REPORT.md) |

[Phase 5B plan](recovery/88_PHASE_5B_MATCHING_AND_QUOTATIONS_PLAN.md)

## Phase 5A.1 authentication and email recovery

**5 December 2026, Nepal time.** Reproduced registration success with SMTP offline in the normal development environment. Verified queued mail reaching the local inbox after startup, cross-device activation, password creation after mailbox proof, address correction, customer and supplier drafts, a locally authorized reviewer, workspace selection and a team invitation received and redeemed from SMTP. Chromium checked 1440, 768, 390 and 320 CSS pixels. Migrations 005 and 006 add expiring challenges and an encrypted outbox while preserving existing identity and marketplace records. Both normal-development submission gates stayed closed. Disposable database and browser suites verified application approval with the supplier gate explicitly enabled. Lint, typecheck, webpack, 61 unit tests, 20 persisted integration tests, nine authenticated browser tests and 146 storefront browser tests passed.

Public mail delivery and administrator MFA remain release dependencies. Phase 5B is gated on acceptance of this recovery. [Recovery and threat model](recovery/89_PHASE_5A1_AUTHENTICATION_RECOVERY.md) · [Owner testing guide](recovery/90_PHASE_5A1_OWNER_TESTING.md) · [Transactional email checklist](recovery/91_PHASE_5A1_TRANSACTIONAL_EMAIL.md) · [Verification and screenshots](recovery/92_PHASE_5A1_COMPLETION_REPORT.md)

## Phase 5A.2 authenticated journeys

**5 December 2026, Nepal time.** Reconstructed the customer account, five-step Travel Bidding planner and supplier application. Added searchable places, structured configurations across all fourteen canonical categories, per-category supplier operating profiles, ordered itinerary, exact NPR allocation feedback and resumable review. Supplier workspaces and operations expose approved or submitted scope through the existing authorization boundaries. Migration 007 extends revision data for travel services and incomplete draft stops. Normal-development submission gates remain closed.

Type generation, TypeScript, lint and the Webpack production build passed, along with 61 unit tests, 22 PostgreSQL tests, 9 authenticated Chromium tests and 146 public storefront Chromium tests. Both wizards reached review using only the keyboard at 320 × 568. Captured and visually reviewed responsive states at the five requested CSS viewports. Organization switching and SMTP invitation delivery and redemption passed in the normal development app. The completion report records the local and isolated test boundaries.

[Design contract](recovery/93_PHASE_5A2_AUTHENTICATED_DESIGN_CONTRACT.md) · [Travel Bidding](recovery/94_PHASE_5A2_TRAVEL_BIDDING_CONTRACT.md) · [Supplier and workspace](recovery/95_PHASE_5A2_SUPPLIER_AND_WORKSPACE_CONTRACT.md) · [Owner testing](recovery/96_PHASE_5A2_OWNER_TESTING.md) · [Audit and visual evidence](recovery/97_PHASE_5A2_AUDIT_AND_SCREENSHOTS.md) · [Completion report](recovery/98_PHASE_5A2_COMPLETION_REPORT.md)

## Phase 5B.1 matching and supplier opportunities

**5 December 2026, Nepal time. Complete and verified in the isolated test environment.** Migration 008 adds consent tied to a submitted revision and one durable supplier grant per authorized service line. Matching uses the approved application revision and category-specific catalogue coverage. Supplier disclosure and operator grant controls require the isolated test harness. Both existing intake gates stay closed in regular development.

Type generation, TypeScript, lint, the Webpack production build and diff checks passed. The final suites passed 65 unit, 28 PostgreSQL integration, 11 authenticated Chromium and 146 storefront Chromium cases. Visually reviewed 41 focused captures at five viewport sizes and two baseline comparisons. Public release requires separate approval of privacy, geographic and commercial policy, evidence, recipient permissions, retention, email delivery and administrator MFA.

[Architecture](recovery/99_PHASE_5B1_ARCHITECTURE.md) · [Matching](recovery/100_PHASE_5B1_MATCHING_CONTRACT.md) · [Consent and privacy](recovery/101_PHASE_5B1_PRIVACY_AND_CONSENT.md) · [Grant authorization](recovery/102_PHASE_5B1_OPPORTUNITY_AUTHORIZATION.md) · [Owner testing](recovery/103_PHASE_5B1_OWNER_TESTING.md) · [Visual evidence](recovery/104_PHASE_5B1_UX_AND_SCREENSHOTS.md) · [Completion report](recovery/105_PHASE_5B1_COMPLETION_REPORT.md) · [Phase 5B.2 readiness](recovery/106_PHASE_5B2_READINESS.md)

## Phase 5B.2 supplier quotations

**5 December 2026, Nepal time. Complete and verified in the isolated test environment.** Migration 009 adds one private quotation per opportunity grant, an editable draft, immutable submitted versions and withdrawal records. All fourteen category contracts use the existing canonical scope. Supplier owners and admins can save, price, review, submit, revise and withdraw a test quotation. Live eligibility, consent and exact revision checks protect every read and write. Expired quotations remain in history while the grant is active, and closed grants deny quotation access. Public intake and disclosure remain closed.

Route generation, TypeScript, ESLint, diff validation and the Webpack production build passed. The final runs passed 81 unit, 41 PostgreSQL integration, 17 authenticated Chromium and 146 public storefront Chromium cases. The quotation review records 52 viewport and interaction captures, zero axe violations on those states, and two Phase 5B.1 baseline pairs. Physical devices, assistive technology, production email, administrator MFA, legal consent and commercial decisions remain open. [Architecture](recovery/107_PHASE_5B2_ARCHITECTURE.md) · [Owner testing](recovery/112_PHASE_5B2_OWNER_TESTING.md) · [Evidence](recovery/113_PHASE_5B2_UX_AUDIT_AND_SCREENSHOTS.md) · [Completion](recovery/114_PHASE_5B2_COMPLETION_REPORT.md) · [Phase 5B.3 plan](recovery/115_PHASE_5B3_READINESS_AND_IMPLEMENTATION_PLAN.md)


## Phase 5B owner-accessible recovery

**6 December 2026, Nepal time. Verified in the persistent local demo.** The ordinary development instance had its isolation flags unset, zero submitted requests and zero approved category-scoped suppliers. The owner demo has its own application origin, database, mailbox and verified role accounts. The normal development and production disclosure boundaries remain in place.

Chromium exercised the fixed-date traveller request, operator matching and issuance, three competing hotel offers and a separate transport offer, price sorting, detail, revision, withdrawal and revocation through the app. A flexible trip received hotel and tour offers with a conditional availability result. A fresh browser verified the saved exact and flexible offers after the app and database restarted, and a different traveller received an empty denied quotation payload. Forty-five owner-demo captures cover the five requested CSS viewports. TypeScript, lint, Webpack, 94 unit tests, 45 PostgreSQL tests, 17 authenticated Chromium cases across the suite and targeted reruns, and all 146 storefront cases passed. Physical-device and assistive-technology verification remain open.

[Owner quick start](recovery/116_PHASE_5B_OWNER_QUICK_START.md) · [Root causes, routes and verification](recovery/117_PHASE_5B_RECOVERY_AND_VERIFICATION.md) · [Supplier portal](recovery/118_PHASE_5B_SUPPLIER_PORTAL.md) · [Operations portal](recovery/119_PHASE_5B_OPERATIONS_RECOVERY.md) · [Customer visibility policy](recovery/PHASE_5B3_CUSTOMER_COMPARISON.md)

## Phase 5B.4 customer quotation selection and request lifecycle

**6 December 2026, Nepal time.** Migration 010 adds private version-bound quotation preferences and a private replacement draft cursor. The persistent demo comparison and request detail show selected services, a validated NPR estimate, budget difference and options that need review. Replacement submission advances the active revision and requires fresh sharing consent. Cancellation closes open replacements. Commercial actions remain disabled. The final run passed lint, TypeScript, Webpack, 94 unit cases, 46 PostgreSQL cases, 17 foundation browser cases, 146 storefront cases, two demo cases and a browser recheck after restarting the app and PostgreSQL. The evidence includes five viewport sizes and 66 axe scans with zero violations.

[Selection and lifecycle contract](recovery/120_PHASE_5B4_DECISION_CONTRACT.md) · [Completion report and visual evidence](recovery/121_PHASE_5B4_COMPLETION_REPORT.md) · [Owner quick-start](recovery/116_PHASE_5B_OWNER_QUICK_START.md)

## Phase 5C.0 negotiation and acceptance architecture

**6 December 2026, Nepal time. Historical and superseded by Phase 5C.0R.** Planning proposed a traveller-initiated conversation per opportunity, an asynchronous in-app inbox, structured counteroffers through the supplier quotation chain and an independently approved acceptance stage. The readiness report preserves the earlier architecture, decisions and wireframe evidence.

[Architecture and research](recovery/122_PHASE_5C_ARCHITECTURE.md) · [Product contract](recovery/123_PHASE_5C_NEGOTIATION_CONTRACT.md) · [Data and security](recovery/124_PHASE_5C_DATA_AND_SECURITY.md) · [Wireframes and routes](recovery/125_PHASE_5C_UX_AND_ROUTES.md) · [Roadmap, tests and owner decisions](recovery/126_PHASE_5C_ROADMAP_AND_TESTS.md) · [Readiness](recovery/127_PHASE_5C0_READINESS_REPORT.md)

## Phase 5C.1a secure negotiation foundation

**6 December 2026, Nepal time. Historical separately gated server foundation.** Implemented one consent-bound bilateral conversation per exact opportunity, immutable transcript entries, rolling persisted rate limits and per-user read cursors. Migration 011 applied to existing demo data through the migration-only command. Lint, TypeScript, Webpack, 151 unit cases, 70 PostgreSQL cases, 17 foundation browser cases, 146 storefront browser cases, two demo cases and one post-restart demo check passed in that checkpoint. The 5C.1b implementation is paused and the legacy gate should remain disabled.

[Completion report, authorization matrix and regression results](recovery/128_PHASE_5C1A_COMPLETION_REPORT.md) · [Owner quick-start](recovery/116_PHASE_5B_OWNER_QUICK_START.md) · [Phase 5C roadmap](recovery/126_PHASE_5C_ROADMAP_AND_TESTS.md)

## Phase 5C.0R business model correction and architecture

**6 December 2026, Nepal time. Architecture and audit complete for owner review.** The approved business relationship is Customer ↔ Ghumioo ↔ Supplier. The revised architecture proposes automatic default 50 km initial-origin matching, independent anonymous offer publication, assigned travel operations and scoped identity release after verified required payment and authorization for the same deal and service line. Alternative anchors and commercial policies remain owner decisions.

The audit found supplier names and internal quote IDs in the gated demo's customer comparison, a requesting-customer status gap on supplier grant paths, and manual grant issuance. The prior direct messaging plan is superseded. Keep legacy flows fixture-only and the messaging gate disabled. Application code, database state and the persistent demo were untouched. TypeScript, lint and 151 unit tests passed in this checkpoint. Playwright checked 50 static wireframes at five viewport sizes, with keyboard and emulated touch journeys and 34 captures. The final 27 axe scans reported zero violations. [Audit and containment](recovery/130_PHASE_5C0R_IMPLEMENTATION_AUDIT.md) · [Browser and visual evidence](recovery/phase-5c0r-wireframes/README.md)

The owner authorized **5C.1R anonymous bidding and privacy foundation** on 7 December 2026. [Readiness and review pack](recovery/129_PHASE_5C0R_READINESS_REPORT.md) · [Roadmap and owner decisions](recovery/135_PHASE_5C0R_ROADMAP_AND_ACCEPTANCE.md)

## Phase 5C.1R anonymous bidding and privacy foundation

**7 December 2026, Nepal time. Implemented and verified for the isolated local demo and fixtures.** Transport and Bus Rentals bids require explicit fixture reviewer publication before they appear as anonymous customer offers. The old named comparison and bilateral enable path are closed. Migrations 012 and 013 add immutable publication versions, private version-bound preferences and live generation-bound supplier grants. Protected copy rehearsals and migration-only demo reconciliation preserved historical records and credential/settings fingerprints.

ESLint, TypeScript and the production Webpack build passed. Verification recorded 154 unit cases, 51 PostgreSQL cases, 17 foundation Chromium cases, 146 storefront cases, two persistent demo cases and one successful restart recheck. Fifty screenshots with 50 zero-violation axe scans cover the five required viewports. The reported scope is the local fixture pilot. [Implementation and privacy report](recovery/136_PHASE_5C1R_IMPLEMENTATION_REPORT.md) · [Browser and visual evidence](recovery/phase-5c1r-evidence/README.md) · [Owner testing](recovery/137_PHASE_5C1R_DEMO_OWNER_TESTING.md)

## Phase 5C.2R automatic geographic matching and notifications

**7 December 2026, Nepal time.** The owner approved the isolated geographic checkpoint. Migrations 014–016 bind marketplace records to exact service lines, persist matching and delivery work, and support approved synthetic branches across the fourteen canonical categories. A valid consent event queues origin-only automatic matching inside 50,000 m. Alternate anchors stay in shadow. The customer comparison remains an assigned-reviewer publication pilot for Transport and Bus Rentals.

The protected migration rehearsal and persistent demo upgrade reconciled pre-existing records and credential fingerprints. The automatic demo exercised origin matching, in-app and local delivery, private supplier bidding, anonymous publication, preference saving, withdrawal, and persistence through an app and PostgreSQL restart. ESLint, TypeScript, the production Webpack build, 178 unit tests, 56 PostgreSQL cases, 17 foundation Chromium cases and 146 storefront cases passed. The five screens produced 25 captures and zero axe violations at the required viewport sizes. The 320 px account header uses the accessible search link to fit the available width. The fixture uses the indexed WGS84 fallback because native PostGIS was unavailable.

[Implementation, migration and performance report](recovery/138_PHASE_5C2R_IMPLEMENTATION_REPORT.md) · [Owner walkthrough](recovery/139_PHASE_5C2R_DEMO_OWNER_TESTING.md) · [Responsive evidence](recovery/phase-5c2r-evidence/README.md)

**5C.3R** requires separate owner authorization.

## Phase 5C.2R.1 owner access and service-specific matching

**7 December 2026, Nepal time.** The owner’s running demo reproduced the missing geographic routes before correction. The isolated launcher now defaults to automatic matching and prepares the additive schema and reviewed fixtures. The ordinary development app keeps its separate database and closed matching gates. The traveller selects a named role-specific location on each service line. Migration 017 binds the active service-location policy to new versioned consent and preserves existing grants and history.

Chromium verified a Kathmandu Transport service and Pokhara hotel service in one trip, private bidding, assigned anonymous publication, saving preferences, withdrawing consent and following the normal portal links after restarting the app and PostgreSQL. The recheck also matched a new Pokhara hotel-only request after the restart. The approved publication pilot remains Transport and Bus Rentals. Chromium also verified Kathmandu bus boarding, a private Pokhara tour bid and the unresolved and outside-radius states. Eight screens produced 40 captures across the five required viewport sizes, each with zero axe violations.

[Completion and regression report](recovery/140_PHASE_5C2R1_COMPLETION_REPORT.md) · [Owner walkthrough](recovery/141_PHASE_5C2R1_OWNER_TESTING.md) · [Ordinary application screenshots](recovery/phase-5c2r1-evidence/README.md)

## Automatic anonymous quotation publication correction

**7 December 2026, Nepal time. Owner decision recorded and implementation plan prepared.** Keep service-specific matching, supplier notifications, immutable quotation versions, anonymous comparison and exact-line permissions. A routine valid quotation should publish automatically on submission. Authorized marketplace quotation staff need internal oversight across submitted categories and separate exception permissions. Future exact-offer acceptance precedes payment to Ghumioo, independently verified payment and authorized direct counterpart coordination.

Phase 5C.2R.2 supersedes the assigned-reviewer publication path in the default demo. Payment and disclosure policies remain separate approvals. [Architecture and contracts](recovery/142_AUTOMATIC_ANONYMOUS_QUOTATION_ARCHITECTURE.md) · [Corrective plan and roadmap](recovery/143_AUTOMATIC_ANONYMOUS_QUOTATION_PLAN.md)

## Phase 5C.2R.2 automatic anonymous publication and quotation management

**7 December 2026, Nepal time. Owner-authorized isolated implementation.** The default persistent demo automatically publishes clean Transport and Bus Rentals submissions. Staff with explicit read permission can inspect all categories and only independently authorized staff can decide exceptions or suspend publication. Migration 018 preserves historical review and preferences and records exact-version authority and publication provenance. The protected copy and persistent database matched 23 historical table fingerprints and preserved demo credential and settings fingerprints.

ESLint, TypeScript, the production Webpack build, 192 unit tests, 58 PostgreSQL tests, 17 foundation Chromium tests and 146 storefront Chromium tests passed. Four persistent-demo scenarios passed, including a full app and PostgreSQL restart. The buyer, supplier and staff screens produced 20 captures and 20 zero-violation axe scans across the five viewports. The next proposed publication checkpoint is Hotels & Stays policy approval.

[Implementation, security and Hotels & Stays readiness](recovery/144_PHASE_5C2R2_COMPLETION_REPORT.md) · [Owner walkthrough](recovery/145_PHASE_5C2R2_OWNER_TESTING.md) · [Responsive evidence](recovery/phase-5c2r2-evidence/README.md)

## Phase 5C.2R.3 Hotels & Stays automatic publication

**7 December 2026, Nepal time. Implemented and verified in the isolated persistent demo.** Verified overnight locality drives the existing hotel match. Structured room-night quotations now publish safely by default alongside Transport and Bus Rentals. Migration 019 preserved 25 historical table fingerprints and the credentials and settings. Chromium verified two competing Pokhara offers, independent selection in a combined journey, exact-version replacement, restricted handling of an identifying term and persistence after restarting both the app and PostgreSQL.

ESLint, TypeScript, the production Webpack build, 195 unit tests, 59 PostgreSQL integration tests, 17 foundation Chromium tests, 146 storefront Chromium tests and four persistent demo scenarios passed. Six screens produced 30 responsive screenshots and 30 zero-violation axe scans. The next proposed publication checkpoint is a separately approved common terms contract for Self-drive Cars and Bike & Scooter Rentals.

[Completion report](recovery/147_PHASE_5C2R3_COMPLETION_REPORT.md) · [Hotel pricing and disclosure contract](recovery/146_PHASE_5C2R3_HOTEL_QUOTATION_CONTRACT.md) · [Owner testing](recovery/148_PHASE_5C2R3_OWNER_TESTING.md) · [Screenshots](recovery/phase-5c2r3-evidence/README.md) · [Remaining-category readiness](recovery/149_ANONYMOUS_PUBLICATION_CATEGORY_READINESS.md)

## Phase 5C.2R.4 four-category scope and customer quote workflow

The owner superseded the proposed rental publication checkpoint. Consumer quotes now cover Hotels & Stays, Transport, Bus Rentals and Tours & Experiences. All 14 catalogue routes and the separate agency RFQ scope remain in place. The demo adds a single four-step request journey, independent service progress, and structured tour rates with automatic anonymous publication. A manually reviewed exception retains the immutable source and its exact service scope.

Migration 020 was rehearsed on a protected PostgreSQL copy before the existing demo upgrade. Historical data and local credential fingerprints matched after the intended closure of excluded workflows. The restricted staff archive preserves access to previously submitted excluded quotations. The active roadmap next calls for a separately approved exact-offer acceptance contract. Verified payment and disclosure have their own policy dependencies.

ESLint, TypeScript, the production Webpack build, 198 unit tests, 60 PostgreSQL integration tests, 17 foundation Chromium tests and 146 storefront Chromium tests passed. Persistent demo coverage included the four single-service journeys, the combined request, excluded input, entry navigation, held and revised offers, and a full app and PostgreSQL restart. Fourteen screens produced 70 viewport captures with no targeted axe violations or horizontal document overflow.

[Phase report](recovery/152_PHASE_5C2R4_COMPLETION_REPORT.md) · [Scope and tour contract](recovery/150_CONSUMER_QUOTATION_SCOPE_AND_TOURS.md) · [UX and readiness](recovery/151_CONSUMER_QUOTATION_EXPERIENCE.md) · [Owner walkthrough](recovery/153_PHASE_5C2R4_OWNER_TESTING.md) · [Browser evidence](recovery/phase-5c2r4-evidence/README.md)


## Phase 5C.3R service scheduling and exact-version acceptance

The four consumer categories now support service-specific dates and parties. Existing request revisions preserve the shared defaults. The request dashboard, anonymous offer detail and trip review support choosing and accepting a subset of services. The supplier inbox handles conditional availability and the restricted staff queue shows exact-version lifecycle history. Migration 021 and the existing demo were checked against 30 historical table fingerprints.

ESLint, TypeScript, the production build, 201 unit tests, 60 PostgreSQL tests, 17 foundation Chromium tests and 146 storefront Chromium tests passed. The persistent demo verified the four category journeys, exact independent schedules, partial selection, supplier confirmation and exceptions, stale offers, concurrent commands, and a full restart. Sixty responsive captures reported no targeted axe or overflow issues.

The next checkpoint requires owner decisions on advance and full payments, allocations, expiry and cancellation, independent verification, and minimum authorized contact disclosure.

[Phase report](recovery/157_PHASE_5C3R_COMPLETION_REPORT.md) · [Service schedule contract](recovery/154_PHASE_5C3R_SERVICE_SCHEDULING.md) · [Acceptance architecture](recovery/155_PHASE_5C3R_ACCEPTANCE_ARCHITECTURE.md) · [Payment readiness](recovery/156_PHASE_5C3R_CUSTOMER_EXPERIENCE_AND_PAYMENT_READINESS.md) · [Owner walkthrough](recovery/158_PHASE_5C3R_OWNER_TESTING.md) · [Browser evidence](recovery/phase-5c3r-evidence/README.md)

## Phase 5UX portal navigation and product experience

The persistent demo now uses native transitions into supplier and operations workspaces, with immediate pending feedback and stable tenant URLs. Supplier workspaces, operations and traveller bidding use revised queue, shell and review layouts. Browser evidence and the route audit record the seven target widths, fixture scope, known gaps and differences between observed behavior and inferred causes.

The production build, type checking, lint, 201 unit tests, 60 PostgreSQL integration tests, 146 storefront Chromium tests and all 17 foundation cases passed, including one focused foundation rerun. The persistent demo passed three portal regressions, multi-service partial acceptance and a fresh conditional tour acceptance. The Phase 5UX review remains the next owner checkpoint before payment work.

[Route and interaction audit](recovery/159_PHASE_5UX_ROUTE_AUDIT.md) · [Navigation diagnosis and design specification](recovery/160_PHASE_5UX_NAVIGATION_AND_DESIGN.md) · [Verification](recovery/161_PHASE_5UX_VERIFICATION.md) · [Owner walkthrough](recovery/162_PHASE_5UX_OWNER_TESTING.md) · [Before and after](recovery/phase-5ux-evidence/README.md)

## Phase 5UX.8 final polish and production preview

The isolated loopback preview uses a production build with its own session cookie and the persistent synthetic demo database. The final polish brings customer next steps and exact offer prices forward, reduces the height of mobile queue filters and keeps pending supplier availability visible above workspace counts. The authorized supplier read path reduced PostgreSQL statements from 91 to 25 on the dashboard, 79 to 13 on opportunities and 247 to 20 in notifications. Cold notification TTFB fell from 319 ms to 69 ms in the local benchmark.

The regular and preview builds, ESLint, TypeScript, 208 unit cases, 60 PostgreSQL cases, 146 storefront Chromium cases and 17 foundation Chromium cases passed. The production preview passed three portal cases and fresh tour and four-service acceptance journeys. The responsive sweep covered all seven widths and returned zero targeted axe violations across 36 scans. The reported simultaneous portal rendering remains unreproduced. The preview is ready for owner review with payment development paused.

[Production measurements and verification](recovery/163_PHASE_5UX8_POLISH_AND_PERFORMANCE.md) · [Owner screenshots and routes](recovery/phase-5ux8-evidence/README.md) · [Open the loopback production preview](http://127.0.0.1:3106/login)

The supplier switcher follow-up reproduced the reported letter-by-letter wrap in Demo Lakeside Hotel at 224 CSS px. The workspace identity now has a separate row on narrow screens and in the desktop rail. The rebuilt preview showed the name in two lines or fewer at all seven target widths and the 224 px stress width, with no horizontal overflow. Keyboard and touch navigation, three targeted sidebar axe scans, four preview navigation tests, the preview build, TypeScript, lint and 208 unit tests passed. [Switcher comparison and owner route](recovery/phase-5ux8-evidence/README.md#supplier-switcher-follow-up)

## Vercel account recovery

**8 December 2026, Nepal time.** Read-only checks confirmed the live registration and login pages fail the account readiness gate. The underlying production setting or database error requires the owner’s Vercel and PostgreSQL evidence. The local recovery keeps the existing Better Auth and PostgreSQL implementation, adds an owner-controlled hosted registration gate, and runs the SMTP outbox from a protected scheduled invocation on Vercel. The Webpack build, lint, typecheck, 216 unit tests, 62 integration tests, 146 storefront browser tests and 17 foundation browser tests passed. Fresh PostgreSQL applied all 21 migrations and passed the repeat run. Chromium verified keyboard and touch recovery and captured affected desktop, tablet and phone states. A separate local HTTPS test exercised scheduled TLS email, registration, secure sessions and reset. Real hosted delivery, hosted database and scheduler checks and public activation remain pending owner approval. [Recovery report](production/authentication-recovery-report.md) · [Verification and capture links](production/deployment-readiness.md#verification) · [Owner walkthrough](production/owner-deployment-checklist.md)

## Phase 5C.4.0 commercial, payment and booking architecture

**8 December 2026, Nepal time.** Architecture and commercial readiness documentation complete for owner review. Source, database constraints and the fixture payable handoff were checked on fresh local PostgreSQL. All eight geographic matching integration tests passed. The proposal defines exact per-service payment allocation, booking and availability, contact release, ledger and settlement, Nepal provider and regulatory readiness, and role-specific wireframes and QA. Phase 5UX.8 provides the current application browser baseline. The new flows have no application or browser implementation in this phase. Financial implementation awaits explicit owner approval of the commercial matrix. The legal review of required service-provider information before payment is a live activation dependency. [Architecture and evidence](recovery/164_PHASE_5C4_COMMERCIAL_READINESS.md) · [Owner decisions](recovery/169_PHASE_5C4_OWNER_DECISIONS.md)

## Phase 5C.4.1 secure checkout and payment orders

**8 December 2026, Nepal time.** The persistent synthetic demo now supports a single or combined checkout, independently calculated line allocations, read-only oversight and closing an uninitiated order. Forward migrations 022 and 023 preserve existing historical records. The customer journey continues from exact-version acceptance and preserves anonymity. The production preview passed the four-category checkout and isolation checks. Chromium reopened the saved and closed orders after restarting the app and PostgreSQL. Production commercial policy approval and separate provider verification remain pending. [Implementation contract](recovery/170_PHASE_5C4_1_CHECKOUT_CONTRACT.md) · [Verification and limits](recovery/172_PHASE_5C4_1_COMPLETION_REPORT.md) · [Owner walkthrough](recovery/171_PHASE_5C4_1_OWNER_WALKTHROUGH.md)

## Phase 6.1A business routing and geographic matching

**9 December 2026, Nepal time.** Confirmed Hotels, Transport and Bus matching and the independent Hotels + Bus scope on isolated PostgreSQL. The server classifies all 15 category combinations, keeps unresolved or unimplemented selections as drafts outside loopback, and preserves the local fixture journeys. The matching worker now issues opportunities nearest-first within each job with a stable organization tie-break. Expired-lease recovery, concurrent ownership, scope privacy and replay passed. No migration, hosted matching, package award or real provider activation was needed for this milestone.

TypeScript, lint, the production build, 235 unit tests, 67 PostgreSQL integration tests and 31 Chromium tests passed. Local browser captures verified the existing desktop, tablet and phone consent and supplier journeys. Tour/agency eligibility, genuine packages and real location approvals remain owner decisions. [Phase report](production/phase-6/6.1A-routing/00_COMPLETION_REPORT.md) · [Test evidence and captures](production/phase-6/6.1A-routing/03_TEST_EVIDENCE_AND_HANDOFF.md)

## Phase 6.1B.1 qualified agency package foundation

**9 December 2026, Nepal time.** The confirmed routing now treats every Tour selection as one complete scope. Forward migration 024 freezes the exact consented request revision and binds one existing matching job to the verified trip start. Reviewed supplier capabilities and branch coverage govern one private grant per eligible agency. Chromium verified the fixture consent at desktop, tablet and phone widths plus location-required progress and withdrawal. Genuine package quotations, anonymous comparison and atomic award remain deferred to Phase 6.1B.2. Production matching and the persistent demo were untouched. [Phase report](production/phase-6/6.1B1-package-foundation/00_COMPLETION_AND_FINDINGS.md) · [Evidence and captures](production/phase-6/6.1B1-package-foundation/02_TEST_EVIDENCE_AND_NEXT_CHECKPOINT.md)

## Phase 6.1B.2 complete agency quotations and anonymous comparison

**9 December 2026, Nepal time.** The existing supplier opportunity workspace now supports a private draft, review, automatic anonymous publication, revision and withdrawal for one complete package. Migration 025 preserves exact scope and immutable submitted versions, enforces integer NPR totals and reconciles optional allocations across all constituent services. Travellers compare current offers by package total and can inspect their schedule, availability and history. This milestone is verified in the isolated fixture environment.

TypeScript, ESLint, the production build, 235 unit tests, 80 PostgreSQL tests and 34 Chromium tests passed. Package browser checks included keyboard, emulated touch, privacy payloads and nine axe scans at desktop, tablet and phone sizes. The private Ghumioo comparison and quotation screens supplied the same-role visual baseline. The new comparison presents one complete itinerary above the offers and stacks cards on phones. Phase 6.1B.3 requires owner approval for an exact-version atomic award and whole-package reconfirmation where applicable. [Completion report](production/phase-6/6.1B2-package-quotations/00_COMPLETION_AND_FINDINGS.md) · [Verification and screenshots](production/phase-6/6.1B2-package-quotations/02_TEST_EVIDENCE_AND_ACCEPTANCE_HANDOFF.md)


## Phase 6.1B.3 exact package acceptance

**9 December 2026, Nepal time.** In isolated fixtures, travellers select one anonymous offer, request whole-package availability where needed, review the exact terms and accept the complete package. Migration 026 commits one request-level award and its audit entry against the immutable quotation version, exact NPR total, frozen itinerary and applicable reconfirmation. The existing traveller, supplier and operations pages show the authorized result. Production package bidding, payment, reservation, booking and contact access remain closed.

TypeScript, ESLint, the production Webpack build, 237 unit tests, 94 PostgreSQL integration tests in one canonical invocation and 34 Chromium tests passed. Overlapping PostgreSQL transactions exercised competing awards, status and version changes, expiry, duplicate responses and rollback. The Migration 025 upgrade preserved historical independent acceptance and synthetic checkout records. The full conditional browser walkthrough and direct path for confirmed offers passed. Private Ghumioo comparison and workspace patterns served as the visual baseline. Desktop, tablet and phone captures record terms, reconfirmation and award states with keyboard, touch, overflow, privacy and representative axe coverage. [Completion and inventory](production/phase-6/6.1B3-package-acceptance/00_COMPLETION_AND_FINDINGS.md) · [Concurrency contract](production/phase-6/6.1B3-package-acceptance/01_PACKAGE_ACCEPTANCE_AND_CONCURRENCY_CONTRACT.md) · [Evidence and Phase 6.2 handoff](production/phase-6/6.1B3-package-acceptance/02_TEST_EVIDENCE_AND_PHASE_6_2_HANDOFF.md)

## Phase 6.2A database reliability

**9 December 2026, Nepal time.** The shared pool now disposes broken checked-out PostgreSQL connections and distinguishes an uncertain COMMIT from a definite rollback. Transactions enforce local statement, lock and idle limits. Real acknowledgement interruption recovered one exact package award and preserved issued matching candidates through fresh leases. The account overview now reads one latest draft. Migration 026 remains the tip. The local logical restore preserved exact terms and restricted runtime grants.

TypeScript, ESLint, the production Webpack build, 237 unit tests, 103 serial PostgreSQL integration tests and 34 Chromium regressions passed. The final-build account and package smoke verified normal entry points, keyboard, emulated touch and representative accessibility at desktop, tablet and phone widths. Phase 6.2B awaits owner authorization for protected Preview roles, TLS and pooler budgets, contention and recovery verification, and an isolated hosted restore. [Completion and captures](production/phase-6/6.2A-database-reliability/00_COMPLETION_AND_FINDINGS.md) · [Recovery contract](production/phase-6/6.2A-database-reliability/01_DATABASE_RELIABILITY_AND_RECOVERY_CONTRACT.md) · [Evidence and hosted runbook](production/phase-6/6.2A-database-reliability/02_TEST_EVIDENCE_AND_HOSTED_VERIFICATION_RUNBOOK.md)

## Phase 6.3A local authentication, phishing-resistant MFA and secure platform administration

**10 December 2026, Nepal time. Ready for final local acceptance.** Platform operator access on genuine local mode (`localhost`, fixture bypass disabled) now requires standards-compliant WebAuthn verification via `@simplewebauthn/server@14.2.0` bound to the exact active session (30-minute bounded assurance, 5-minute recent step-up for high-risk mutations, 120-second single-use ceremonies, 15-minute migration-owner bootstrap enrollment via `scripts/operator-security.mjs`, 1–5 active authenticators with ≥2 recommended, and confirmation-gated local offline recovery). Forward Migration 027 and restricted runtime grants preserve historical credentials and immutable audit records while invalidating active assurance on credential revocation, session deletion, grant rotation/deletion, and authorization-generation changes. Server-side least privilege and supplier-membership conflict-of-interest boundaries are enforced across all administrative surfaces.

TypeScript, ESLint, the production Webpack build (124 static pages; all 14 `/categories/*` routes preserved), 246 unit tests, 109 PostgreSQL integration tests in one clean canonical invocation (including 5 overlapping concurrency races and fresh/upgrade/repeat Migration 027 + runtime privilege verification), 23 foundation/WebAuthn Chromium browser tests (including genuine Chromium CDP virtual authenticators across desktop, tablet and phone touch layouts with 9 visually inspected captures, zero targeted axe violations and zero overflow), and 14 storefront Chromium browser tests (37 combined browser tests across two separate runs) passed. Hosted operator access, physical hardware-key validation, hosted offline recovery and `SEC-001` hosted verification remain mandatory release gates before production activation. [Recovery assessment](production/phase-6/6.3A-secure-administration/00_RECOVERY_ASSESSMENT.md) · [Completion and findings](production/phase-6/6.3A-secure-administration/00_COMPLETION_AND_FINDINGS.md) · [Security contract](production/phase-6/6.3A-secure-administration/01_AUTHENTICATION_AND_OPERATOR_SECURITY_CONTRACT.md) · [Test evidence and handoff](production/phase-6/6.3A-secure-administration/02_SECURITY_TEST_EVIDENCE_AND_HANDOFF.md) · [Final closeout](production/phase-6/6.3A-secure-administration/03_FINAL_CLOSEOUT.md)

## Phase 6.3B.1 geographic reference data and supplier location verification

**10 December 2026, Nepal time. Focused local verification complete; stopped for owner review.** Extended the existing geographic infrastructure via forward Migration 028 and updated runtime grants to support reproducible local Nepal reference dataset imports (`scripts/import-nepal-geography.mjs`), point-in-polygon Nepal/district validation (`geographic_admin_boundary`), tenant-scoped supplier operating branch drafts/submissions/revisions (`/supplier/[id]/operating-locations`), and recent 5-minute WebAuthn-protected unconflicted operator verification and revocation (`/operations/foundation/geographic-matching`). Real local CLI imports verified 913 GeoNames Nepal records (7 provinces, 77 districts, 754 municipalities, 71 localities, 3 areas, 1 reserve — all imported unverified with unknown source precision and broad centroids blocked from matching eligibility) and 77 Open Knowledge Nepal LocalBoundaries district polygons (CC BY 4.0) idempotently across repeated runs. Synthetic fixture provenance is strictly separated from real-world matching by database triggers, `live_geographic_grant`, and `verifiedPlace`.

TypeScript, ESLint on changed/added files, the production Webpack build (124/124 static pages), 50 focused unit tests, fresh/repeat/027→028 Migration 028 verification, 17 focused PostgreSQL integration tests (covering geographic verification, geographic matching, and package matching compatibility), and a supplier-to-operator Chromium browser verification journey (desktop `1280×800` and mobile `390×844` with genuine WebAuthn virtual authenticator, 4 visually inspected captures, zero axe violations, and zero overflow) passed. Live matching activation, hosted geographic permissions, production submission, and `retryGeographicMatch` hardening remain deferred to Phase 6.3B.2. [Completion and findings](production/phase-6/6.3B1-geographic-verification/00_COMPLETION_AND_FINDINGS.md) · [Geographic data and verification contract](production/phase-6/6.3B1-geographic-verification/01_GEOGRAPHIC_DATA_AND_VERIFICATION_CONTRACT.md)

## Phase 6.3B.2A geographic integrity and matching eligibility

**10 December 2026, Nepal time. Focused local verification complete; stopped for owner review.** Investigated the 754 vs. 753 GeoNames `ADM3` discrepancy using durable gitignored local snapshots (`.local-development/geo-datasets/`) and quarantined all 12 duplicate/misplaced `ADM3` records (6 duplicate `(district, name)` pairs including `Meringden 12095563` falling in Panchthar) as `verification_status = 'uncertain'` without deleting raw source provenance. Added all 11 operational priority destinations (`Sauraha` and `Birtamod` added for 915 total unverified GeoNames records) and zero-churn idempotent repeat imports (`unchanged: 915`, `updated: 0`). Forward Migration 029 enforces documented `accuracy_basis` for verified real-world places, adds a partial covering B-tree spatial index `supplier_operating_location_coords_idx` (`Index Only Scan` verified) plus conditional PostGIS GiST index (native PostGIS unavailable locally and explicitly recorded as unverified), removes real-world `COALESCE(b.latitude, p.latitude)` fallback in favor of exclusive branch-coordinate filtering and WGS84 50,000 m evaluation, distinguishes non-geographic corrections (≤ 100 m) from immediate material relocations and branch closures, and strengthens exact-revision customer anchor resolution across all 15 approved category combinations.

TypeScript, ESLint on changed/added files, the production Webpack build (124/124 static pages), 53 focused unit tests, fresh/repeat/028→029 Migration 029 + durable CLI import verification, 17 focused PostgreSQL integration tests, and the supplier-to-operator Chromium browser regression (genuine WebAuthn virtual authenticator, desktop `1280×800` and mobile `390×844`, 5 visually inspected captures, zero axe violations, zero overflow) passed. Real-world matching policy integration and `retryGeographicMatch` hardening remain deferred to Phase 6.3B.2B. [Completion and findings](production/phase-6/6.3B2A-geographic-integrity/00_COMPLETION_AND_FINDINGS.md) · [Geographic eligibility and handoff](production/phase-6/6.3B2A-geographic-integrity/01_GEOGRAPHIC_ELIGIBILITY_AND_HANDOFF.md)

## Phase 6.3B.2B matching policy integration and secure opportunity issuance

**10 December 2026, Nepal time. Focused local verification complete; stopped for owner review.** Integrated the reviewed real-world geographic eligibility foundation into travel request submission, durable matching jobs, and supplier opportunity issuance exclusively inside authorized disposable loopback `_test` PostgreSQL environments (production submission, hosted matching, and live notifications remain disabled). Forward Migration 030 and updated `db/runtime-grants.sql` add dedicated versioned real-world matching policies (`service-50000-wgs84-real-v1` and `package-50000-wgs84-real-v1`), enforce database-layer provenance separation and immutable `(anchor_key, anchor_revision)` binding, add `lock_geographic_fixture_operator(text)` alongside tightened `lock_geographic_location_operator(text)`, allow verified reference places to retire cleanly, and extend `govern_consumer_package_provider()` to `geographic_location_operator`. Connected `resolveCustomerMatchingAnchor` across atomic submission, consent, and worker paths for all 15 approved category combinations (7 independent + 8 complete packages), enforced portable PostgreSQL as the default spatial backend with pre-deduplication eligibility and inclusive 50,000 m WGS84 ranking, completed Phase 6.3A security hardening on `retryGeographicMatch` (5-minute recent WebAuthn, `FOR SHARE` operator locking, conflict-of-interest checks, and concurrent retry serialization), and suppressed legacy synchronous/fixture notifications for real-world jobs in preparation for Phase 6.3B.3A.

TypeScript, ESLint on all 26 changed/added files, the production Webpack build (124/124 static pages), 60 focused unit tests, fresh/repeat/upgrade Migration 030 + runtime privilege verification, and 42 focused PostgreSQL integration tests across 5 suites (`real-world-matching.test.ts` [9], `geographic-matching.test.ts` [12], `package-matching.test.ts` [4], `package-acceptance.test.ts` [16], `geographic-verification.test.ts` [1]) passed with zero failures and zero skips, including 5 genuine overlapping PostgreSQL concurrency races, independent and complete package quotation/acceptance journeys, privacy boundary checks, and environment isolation guards. [Completion and findings](production/phase-6/6.3B2B-matching-integration/00_COMPLETION_AND_FINDINGS.md) · [Matching policy and notification handoff](production/phase-6/6.3B2B-matching-integration/01_MATCHING_POLICY_AND_NOTIFICATION_HANDOFF.md)
