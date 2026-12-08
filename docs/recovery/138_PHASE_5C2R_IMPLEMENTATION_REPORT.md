# Phase 5C.2R geographic matching and notifications

Historical checkpoint. For current service-specific matching and the default isolated launcher, see the [Phase 5C.2R.1 completion report](140_PHASE_5C2R1_COMPLETION_REPORT.md) and [owner walkthrough](141_PHASE_5C2R1_OWNER_TESTING.md).

7 December 2026, Nepal time. Scope covers the isolated synthetic demo, automated fixtures and controlled shadow runs. Customer ↔ Ghumioo ↔ Supplier remains the operating relationship. Matching creates permission to submit a private bid. Only an assigned reviewer can publish an anonymous customer offer, and publication remains limited to Transport and Bus Rentals.

## Stable line identity and consent

Migration 014 gives each immutable service line a UUID. The existing request, revision and canonical category remain available for compatibility. Composite keys bind opportunities, quotations, anonymous offers and review assignments to that exact line. Quotation and offer versions, review decisions and preferences inherit their parent’s line. The existing one-line-per-category contract remains. A replacement revision has new line IDs and requires fresh consent. Earlier offers and preferences remain attached to their historical versions.

Consent for the submitted revision and its per-line matching jobs commit in one transaction. A unique line key makes repeated consent events idempotent. Existing consent and legacy grants are preserved. Automatic issuance applies to newly enqueued work.

## Geography and category eligibility

Migration 015 stores versioned canonical Nepal localities with district, province, private WGS84 coordinates, reported precision, provenance and verification. It links verified place revisions to approved operating branches and category-specific scopes. Supplier-facing views project locality names and approved coverage. Matching distances and coordinates remain in the geographic store. The fixture loader provisions reviewed synthetic data and the dedicated fixture operator capability.

Automatic matching uses the verified initial travel location and an inclusive 50,000 m spheroidal radius. Origin resolution fails closed when no current verified catalogue place exists. The worker records alternate-anchor candidates for diagnostics. An alternate resolves to the first canonical service location in the current ordered service line. Pickup, stay, launch and venue describe the intended policy for that location. The alternate strategy and full shadow mode can record candidates only.

Every category requires live supplier approval, approved coverage of the line’s localities and capacity for the requested units where a capacity limit is configured. Explicit class, route, transmission, facilities, session and level requirements must be present in approved capabilities. Passenger, guest and group limits apply as shown below. Approved directed route restrictions must cover each adjacent requested leg. Date requirements travel with the opportunity and on to quotation validation. Actual inventory and date availability remain unconfirmed.

| Canonical category | Operating scope checked | Alternate role |
| --- | --- | --- |
| Hotels & Stays | Room quantity, guest capacity, property class and requested facilities | Overnight stay |
| Transport | Vehicle class, passenger seats, route and ordered pickup/drop-off coverage | Pickup |
| Self-drive Cars | Rental units, vehicle class, transmission, requested capacity and pickup/drop-off coverage | Pickup |
| Bus Rentals | Bus class, passenger seats, route and ordered pickup/drop-off coverage | Pickup |
| Bike & Scooter Rentals | Rental units, class, transmission, requested capacity and pickup/drop-off coverage | Pickup |
| Tours & Experiences | Activity subtype, group capacity, meeting locality and requested session | Meeting point |
| Adventure | Activity subtype and level, group capacity, session and approved adventure qualification | Launch point |
| Wildlife | Activity subtype, group capacity, session and approved park operator scope | Park |
| Attraction Tickets | Admission quantity, product class, session and ticket authority | Venue |
| Club Tickets | Admission quantity, product class, session and ticket authority | Venue |
| Mela Tickets | Admission quantity, product class, session and ticket authority | Venue |
| Event Tickets | Admission quantity, product class, session and ticket authority | Venue |
| Swimming Pools | Admission quantity, facility class and requested session | Venue |
| Spa & Wellness | Service quantity, treatment subtype and requested session | Venue |

### Query, independent verification and benchmark

The tested PostgreSQL installation did not offer PostGIS in `pg_available_extensions`. The active path narrows candidates with an indexed latitude/longitude box and evaluates Vincenty inverse distance on WGS84. A 0.1 mm normalization at the radius boundary absorbs floating-point error. Tests use coordinates generated independently with GeographicLib 2.1 at 0 m, 49,999.99 m, 50,000.00 m, 50,000.01 m and farther distances across multiple bearings. Native PostGIS support uses a geography expression GiST index and spheroidal `ST_DWithin` when the extension is already installed and visible. The native path was unavailable in this environment. [PostGIS ST_DWithin](https://postgis.net/docs/ST_DWithin.html) · [Vincenty equations](https://www.movable-type.co.uk/scripts/latlong-vincenty.html)

A warm local fixture benchmark used 20,000 generated operating points, a Kathmandu origin and the same indexed-box and category join shape as the worker. PostgreSQL used a bitmap scan of the partial geographic index, a hash join to operating branches and indexed category-scope lookups. The box returned 429 candidates and the geodesic check retained 319. `EXPLAIN ANALYZE` recorded 2.990 ms execution and 0.359 ms planning. Over 20 runs the query plus JavaScript distance check took 3.60 ms median and 5.43 ms p95. The benchmark uses temporary PostgreSQL tables. To regenerate the distribution for integers `i = 1..20000`, set latitude to `26 + 5 × ((i × 2659) mod 20011) / 20011` and longitude to `80 + 9 × ((i × 3433) mod 19999) / 19999`. Assign each point one active branch and one Transport scope, analyze the tables, then use the portable candidate query and a Kathmandu origin at 27.7172, 85.324. The measurement covers the candidate query and distance check. Current cohort materialization and authorization remain fixture-scale. [Candidate query](../../src/server/geographic-matching/geography.ts) · [Boundary points](../../tests/support/geographic-fixtures.ts)

## Worker and authorization lifecycle

| Stage | Durable record and checks |
| --- | --- |
| Queue and lease | Jobs contain the exact line, consent policy, owner generation and deadline. Workers claim a 30-second token with `FOR UPDATE SKIP LOCKED`. Unfinished match work can recover from an expired lease. |
| Cohort | The first run freezes the candidate cohort and geographic place revisions. The nearest eligible branch per organization wins, with location UUID as the deterministic tiebreaker. Each pass processes up to 12 organizations by default, configurable from 1 to 50, until the cohort is exhausted. |
| Revalidation and issuance | Request ownership, verification, generation, consent, revision, deadline, supplier and organization approval, exact category, approved coverage, branch and radius are checked again around locks and issuance. The typed `geographic_worker` issuer has provenance without a staff user. Grant and notification outbox writes are atomic. One grant per organization and exact line prevents duplication. |
| Results and recovery | Jobs record matches, no match, unresolved location, shadow completion, expiry, suppression or failure. Automatic retries are bounded. A fixture operator can review diagnostics, retry scoped work or revoke a grant or branch. The current automatic scope cannot be bypassed through legacy manual issuance. |
| Portal and publication | Live account, membership, approval, source grant and revision checks apply to opportunities, quotations and published offers. Account and membership generations keep historical authority closed after reinstatement. Consent, request, branch and grant termination suppress stale work or deny stale retrieval. |

Customer progress uses per-line lifecycle and current publication authority. Grant creation denotes dispatch to the supplier workspace. “Offers available” requires a current reviewed publication. Suppliers retain their existing private draft, review and submission flows.

## Delivery and privacy contract

Migration 016 persists recipient generations, channel preferences, template versions, opaque provider references, outbox work and delivery records. The only automatically selected recipients are active verified supplier owners or admins at issuance. Inbox access and dispatch revalidate the same request, line, grant and recipient. The supplier portal is independently accessible while the grant remains live.

- In-app alerts are persisted and support acknowledgement. Closed opportunities have no active link.
- Email uses local SMTP and an eligible verified synthetic `.test` recipient. Acceptance by the local SMTP service is recorded separately from confirmed delivery.
- SMS uses a deterministic fake provider with an opaque receipt reference. It uses no phone number. Receipts are idempotent and apply monotonically.
- Email and SMS lease individual channel records and deduplicate by notice and channel. Recoverable provider rejection retries up to four attempts. The recipient/channel acceptance rate is capped at 15 per minute. Uncertain acceptance or loss of a sending lease records an ambiguous result for investigation.
- Generic templates contain a portal sign-in path and opportunity wording. They omit both counterpart identities, trip facts, exact geography, budget, bid terms, preferences and payment data. Portal routes require normal authentication and scoped authorization.
- Only a member of the explicit fixture geographic operator capability can see diagnostic state. An independent exact reviewer assignment authorizes bid review. Diagnostics use status, counts, generalized locality and opaque operational references. Account, supplier and operations routes retain private, no-store responses.

## Migration and rollback

Migrations 014, 015 and 016 extend migration 013. The pre-upgrade rehearsal restored a protected isolated copy of the existing demo and validated the exact line joins, offer and preference references and unchanged legacy transcript access. Counts and fingerprints for the pre-existing fields of 18 protected tables reconciled, including 26 accounts and 26 credential records, 24 requests, 128 revisions, 192 service lines, 56 grants, 40 submitted quote versions, three anonymous offer versions and two preferences. Credential files and settings fingerprints reconciled. Migration-only upgrade repeated these checks on the persistent demo before synthetic geography was installed. Legacy grants generated zero automatic jobs or notification records during upgrade.

For an operational pause, stop the app and restart with the geographic flag omitted. Shadow mode can continue new fixture cohort analysis. Pause or revoke scoped fixture work through the restricted controls as appropriate. Preserve the additive schema and data for a forward repair. Recovery from the protected pre-migration snapshot belongs in a separate isolated copy with the anonymous publication and legacy access policies intact. Keep the rehearsal dump and hashes private.

## Readiness and limitations

The next checkpoint can use immutable service-line IDs, private bids, reviewer publications and the geographic grant and notification lifecycle as inputs. Broader operator workflows, alternative anchor fan-out, new publication categories, verified real geography, external delivery, deal decisions and production authorization require independent owner decisions. Remaining validation includes the native PostGIS path, scale beyond the synthetic cohort, real-device and assistive-technology testing, and production geography, retention, consent, and channel policies.

[Owner walkthrough](139_PHASE_5C2R_DEMO_OWNER_TESTING.md) · [Browser and verification evidence](phase-5c2r-evidence/README.md)

## Verification results

| Check | Result |
| --- | --- |
| ESLint, TypeScript and production Webpack build | Passed. The build generated 121 static pages and included all fourteen canonical category landings. |
| Unit | 178 passed, including the fourteen category strategies and independent boundary cases. |
| PostgreSQL integration | 56 passed, including five geographic and delivery cases, concurrency, live authorization and runtime privilege checks. |
| Foundation and storefront Chromium | 17 foundation and 146 storefront cases passed. |
| Persistent demo | Passed the automatic Kathmandu-origin journey, a fresh browser after the app and PostgreSQL restart, and the ordinary email verification regression. |
| Accessibility and responsive evidence | 25 captures across five viewports with zero axe violations or horizontal overflow on the captured screens. |

Playwright inspected private HTML, RSC and the preference action response, checked no-store, exercised direct URLs in a different supplier tenant, checked the generic local email and verified stale-link denial. A targeted log scan found zero matches for nine protected markers from the synthetic journey. The end-to-end offer test uses Transport. The existing PostgreSQL regressions cover the Bus Rentals publication scope and the anonymous version, withdrawal, expiry, replacement and preference lifecycle.

## Verification commands

```sh
pnpm lint
pnpm typecheck
pnpm exec next build --webpack
pnpm test
pnpm test:integration
pnpm test:foundation:browser
pnpm exec playwright test
```

The authenticated suites require the dedicated loopback test PostgreSQL configuration described in the README. The demo checks run separately against port 3105. Geographic data and benchmark inputs are synthetic. [Repository setup](../../README.md) · [Demo commands](139_PHASE_5C2R_DEMO_OWNER_TESTING.md)
