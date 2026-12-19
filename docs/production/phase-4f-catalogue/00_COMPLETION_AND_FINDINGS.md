# Phase 4F catalogue integration and acceptance

**Status.** The owner accepted Phase 4F as a local-only milestone after successful verification across all 14 categories. The migration tip remains `042_website_content_fixtures.sql`.

## Baseline and findings

Owner authorized local implementation, verification and documentation from `6fb03e63258b936c5845521ed11e579bb66fe404`. The working tree was clean. Cached `origin/main` was `021b788a40e0715292fe3c2a76e34ee9e1b2e243`. The tracked migration sequence ended at `042_website_content_fixtures.sql`. Phase 4D remains at `87a31bcfa5a5212cc3326b4c62c53ccbaa96e496` with migration 041 preserved. No hosted migration ledger was contacted. [Phase 4E owner handoff](../phase-4e-website-content/03_RELEASE_COST_AND_OWNER_HANDOFF.md)

| Observed before implementation | Consequence |
| --- | --- |
| The shared public read returned every publication passing its joins, with zero SQL limit. An empty global search still fetched all these payloads and the search matcher displayed zero. A category highlight rendered up to four supplier cards after reading all eligible revisions for that category. | Data transferred and parsed grew with the full eligible catalogue, independent of the number displayed. |
| Destination discovery derived rows only from local examples. | A published stay could appear in its category and global search while its destination page still displayed only examples. |
| A revision required an upcoming date at approval, but undated searches and landing pages continued to list it after its final date. | Public visibility differed between undated and dated searches. Canonical detail still loaded. |
| The review queue grouped ongoing submissions and all recorded publications, including listings that were no longer public. Returned or withdrawn revisions disappeared from that queue. | Operators could not distinguish recorded publication from current visibility or find withdrawn records there. |

## Catalogue and publication behavior

- The public reader reuses the supplier publication flags, the independent moderation workflow and canonical listing identity. It requires the published revision to match the current approved application, active supplier organization, verified and eligible profile and approved category. The destination and any explicit trip origin must match that category’s approved coverage. Legacy flat coverage applies to a single approved category. The reader validates the stored payload with its existing category schema before rendering. Draft, submitted, returned, withdrawn, suspended and ineligible inventory stays private.
- Under the existing supplier model all 14 types require explicit listed dates. A publication remains discoverable through its last date in `Asia/Kathmandu`. After that day public reads hide it, including direct detail. No scheduled job or automatic withdrawal is involved. The last recorded publication remains in the database and audit trail. Date and capacity filters retain their category-specific meaning. Visibility does not offer a reservation or confirm inventory.
- Destination discovery shows a separate supplier section with existing canonical cards. A stay, activity, admission or rental appears at its declared destination or pickup. Transport and bus charter appear at their departure location, matching existing sample destination discovery. A category results search can filter by both ride endpoints. Global search also recognizes the origin label. There is no expansion to parent areas, nearby locations or quotation matching rules.
- A public search request fetches at most 25 candidate payloads per read and renders at most 24. The additional row enables forward pagination at a deterministic combination of selected sort, timestamp and listing ID. Exact detail fetches at most one. SQL applies category, place, listed-date and keyword candidate filtering where supported. Existing application-side capacity, facet, continuous-date and Tour filters still apply. An unfiltered category page shares its shortlist with category options. Filtered category results can read one additional bounded shortlist to preserve selector context. Sample lists continue to use their existing data. Empty global search and the destination-directory-only toggle skip supplier payload reads entirely. [Public reader](../../../src/server/listings/public-supplier-listings.ts) · [Existing category criteria](../../../src/features/listings/supplier-listing-search.ts)
- A supplier database read failure keeps the sample content usable and displays a generic supplier availability message on discovery pages that attempted a read. Exact detail retains its existing unavailable response. Within an eligible catalogue, a continuation page can contain fewer matches after application filters. Supplier place suggestions are drawn from the bounded shortlist and the current results. Historical exact selection remains in the existing operator shell. The review queue shows latest returned and withdrawn records on its history view. A recorded publication with inactive supplier status, stale application approval or dates that have ended shows as unavailable. The supplier owner or administrator sees current visibility on the selected record. Existing write grants, contact verification, independent moderation checks and audit behavior carry forward.

## Category acceptance matrix

The focused integration scenario uses the actual save, submit and independent approval services for one synthetic listing per category. All 14 rows passed. The checks cover private draft and submitted state, owner publication denial, exact publication identity, category landing and results, canonical detail, global search, destination discovery, category membership and wrong-geography exclusion. Dedicated browser paths cover representative supplier form journeys and public cards. [Integration scenario](../../../tests/integration/catalogue-acceptance.test.ts) · [Browser scenario](../../../tests/foundation-browser/supplier-listing-publication.spec.ts)

| Category | Existing listing type exercised | Destination association |
| --- | --- | --- |
| Tours & Experiences | Guided tour, group size, duration and departure dates | Service destination |
| Attraction Tickets | Venue, admission, entry terms and ticket quantity | Venue destination |
| Hotels & Stays | Room configuration, occupancy, nightly rate and available nights | Property destination |
| Transport | Transfer endpoints, passenger and bag capacity and fare | Departure city |
| Self-drive Cars | Vehicle, licence, rental terms and rental days | Pickup destination |
| Bus Rentals | Charter endpoints, coach type, capacity and charter terms | Departure city |
| Club Tickets | Venue session, ticket quantity, age and dress requirements | Venue destination |
| Mela Tickets | Fair and edition, admission and entry terms | Venue destination |
| Event Tickets | Event and section, admission date and quantity | Venue destination |
| Swimming Pools | Pass, session start and end and admissions | Pool destination |
| Spa & Wellness | Treatment, appointment slot, duration and capacity | Venue destination |
| Adventure | Activity, itinerary, group capacity and safety notes | Activity destination |
| Wildlife | Park, meeting point, permits and group capacity | Park or reserve destination |
| Bike & Scooter Rentals | Vehicle class, gear, licence and rental days | Pickup destination |

## Compatibility, release and cost

The migration tip remains 042. The existing schema, partial current-revision index and runtime grants support this change. Bounded application reads limit payload transfer and parsing. PostgreSQL can still scan or sort more rows than it returns. No production-size query plan, infrastructure bill or performance estimate was inferred from the fixture workload. The destination route can now execute one public supplier query when the existing flag permits it. Fixed incremental infrastructure cost is **$0**, with no new dependency, provider, storage, job or hosted resource.

The catalogue is locally exercised using synthetic content. Hosted flags, role grants, provider settings and commercial activation require separate approval. Any later rollout should verify the exact candidate, allowed supplier cohort, request and database usage, publication visibility and rollback on the approved protected environment under the Phase 4B release gates. The existing listing flags close supplier reads and the sample pages continue to render. An application rollback needs no schema change. Historical visibility for ended listings, supplier self-service renewal, additional publication rules and any requirement for exhaustive selector options or locale sorting across pages remain owner decisions. Large catalogue query plans and separately approved indexes can be evaluated if observed inventory or usage justifies them. [Release gates](../phase-4b-release-readiness.md) · [Verification](01_VERIFICATION_AND_EVIDENCE.md)

## File inventory

The dedicated implementation commit `5fd866ce27cce2ea1cb6b1388ca4391512af0f31` is a direct child of the accepted Phase 4E checkpoint and contains exactly the 23 paths below. The 16 changed `src/` and `tests/` files match the verified aggregate SHA-256 `9d210c972c534ba8ec30bcaee1855d9a4d38581cfa4d30ee4749899e7485167a`, computed from the sorted repository-relative paths, a NUL byte after each path and each file’s raw SHA-256 digest. The phase record and screenshots are listed separately from this source fingerprint.

| Scope | Files |
| --- | --- |
| Shared public eligibility and date boundary | `src/server/listings/public-supplier-listings.ts`, `src/features/listings/supplier-tour.ts` |
| Category landing and results, global search and pagination | `src/features/editorial/category-view.tsx`, `src/app/(marketplace)/categories/[category]/search/page.tsx`, `src/features/catalogue/experiences/results.tsx`, `src/app/(marketplace)/search/page.tsx`, `src/features/listings/supplier-catalogue-pages.tsx` |
| Destination discovery | `src/app/(marketplace)/destinations/[slug]/page.tsx`, `src/features/destinations/discovery.tsx`, `src/features/destinations/inventory.ts` |
| Supplier and operator status | `src/server/listings/supplier-drafts.ts`, `src/server/listings/supplier-listing-review.ts`, `src/app/(business)/supplier/[id]/listings/page.tsx`, `src/app/(operations)/operations/foundation/tour-listings/page.tsx` |
| Focused coverage | `tests/integration/catalogue-acceptance.test.ts`, `tests/foundation-browser/supplier-listing-publication.spec.ts` |
| Documentation and sanitized evidence | `.gitignore`, `docs/ROUTE_MAP.md`, `docs/RECOVERY_PROGRESS.md`, `docs/production/phase-4f-catalogue/00_COMPLETION_AND_FINDINGS.md`, `docs/production/phase-4f-catalogue/01_VERIFICATION_AND_EVIDENCE.md`, `docs/production/phase-4f-catalogue/evidence/attraction-tickets-landing-390.png`, `docs/production/phase-4f-catalogue/evidence/destination-supplier-390.png` |
