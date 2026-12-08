# Phase 5C.0R geographic matching and notifications

**Status** · Proposed architecture for owner review · 6 December 2026, Nepal time. The owner requires default matching within 50 km of the initial travel location. Alternative anchors, coverage exceptions and any widening require approval before use.

## Matching contract

1. A verified customer submits a valid request revision. Schedule matching transactionally when the submitted revision and effective consent first coincide, whether consent is captured at submission or in the existing post-submission flow. Key the outbox event to request, revision and consent policy. Drafts and private replacements never enter matching. The worker can reprocess the event safely.
2. Resolve each service line to its canonical category, verified anchor, service dates or flexibility, coordinates and quantity. Start with the initial travel location. Represent multiple stops and locations explicitly. Never substitute a city, supplier headquarters or destination for an unresolved initial origin under the default policy.
3. Query relevant, verified operating points within an inclusive 50,000-metre radius and require approved coverage for the service, dates and location where relevant. Filter active supplier organizations, approved category and scope, verified/eligible profiles, approved operating-point revision and eligible verified recipients. Check capacity and capability only where supported. Represent unknown capability explicitly and require supplier confirmation. Known incompatibility excludes a candidate. Geography and approval do not prove availability.
4. For each candidate, recheck live consent, request openness, the exact active revision and service line, policy, organization, recipient eligibility and coverage under the same transaction that issues the grant. Snapshot rule version, selected anchor and supplier approval provenance, and store privacy-safe projection. Commit grant and opportunity event together. Use one grant per organization, request revision and service line across automatic and manual issuance. Select a deterministic eligible branch and keep alternatives internal. If batching is approved, use deterministic rank with stable organization tie-breakers and record who was eligible and notified.
5. Suppliers open their portal to see current authorized details. Customers see a plain matching or response status and can review options if nothing is found. Persist outcomes such as unresolved location, matched, unmatched, interrupted and needs review separately from request state. Staff can investigate without taking over routine distribution.

Keep the distinct creator semantics of automatic and manually issued opportunities. Migration 008 currently requires a human creator and fixture policy. Add a typed system issuer with a match-run reference, and an authorized staff issuer with an actor and reason. Preserve the existing user-row references for manual legacy grants. Require a reviewed rule version and approved consent policy on both future paths. Never impersonate a platform administrator to distribute routine requests. [Migration 008 audit](130_PHASE_5C0R_IMPLEMENTATION_AUDIT.md#migration-inventory-and-incompatible-relationships)

```mermaid
flowchart LR
  A[Verified request and revision consent] --> B[Submission outbox]
  B --> C[Resolve service line and approved anchor]
  C --> D[Geographic candidates and live eligibility]
  C --> E[Needs location review]
  D --> F[Atomic scoped grant and event]
  D --> G[Unmatched or insufficient response queue]
  F --> H[In-app notice]
  F --> I[Email and SMS delivery jobs]
  H --> J[Authorized supplier portal]
  I --> J
```

### Data and distance

| Choice | Proposed approach and implications |
|---|---|
| Canonical places and request location | Keep existing Nepal place IDs and custom place support. Add a reviewed place/location directory with canonical ID, WGS84 coordinates, source, accuracy or precision, review state and revision. Store snapshot references for origin, stops and service-line anchors. Keep private addresses and fine coordinates separate. Derive an approved locality label or area from an internal point. Never include raw coordinates, exact distance or residential address in opportunity payloads or links. |
| Operating bases and service areas | A supplier organization can have several independently approved branches or pickup bases. Record category, reviewed operating point, effective period, capability and coverage revision. Support canonical service areas, approved polygons, pickup/drop-off pairs, and corridor or itinerary coverage for mobile operators. A new point or coverage claim requires review. Before the full operations workspace, limit the matching pilot to approved fixtures or explicitly delegated coverage reviewers. A postal address, legal office or out-of-date point is insufficient. Keep point geometry, approved coverage and capacity evidence separate. |
| Verification and geocoding | Prefer curated canonical areas and reviewed pins. Validate ranges, longitude/latitude order, precision and ambiguity. Keep provider/source, accuracy class, reviewed by/time and validity. Customer confirmation resolves a named ambiguity, while staff validate supplier points and high-risk or conflicting data. Obtain approval for any geocoder, storage rights, quotas and privacy before sending customer input. Minimize submitted strings and avoid residential lookups for routine matching. No missing-coordinate default or fallback to an unverified location. |
| PostGIS recommendation | Enable through an approved database migration after checking hosting support. Use `geography(Point,4326)`, a GiST index on approved operating points and `ST_DWithin(candidate.point, anchor.point, 50000, true)` for inclusive spheroidal distance. Use exact geodesic distance for deterministic ordering after eligibility and spatial filtering. Use an approved indexed polygon/corridor model chosen for regional coverage and explicit boundary treatment. Benchmark on realistic Nepal distributions and inspect query plans at service-line fan-out. [PostGIS ST_DWithin](https://postgis.net/docs/ST_DWithin.html) |
| Indexed fallback | Numeric latitude/longitude with a conservative indexed bounding-box prefilter and an exact geodesic final predicate is viable at lower volume if PostGIS is unavailable. A simple trigonometric scan or postcode radius cannot stand in for the exact rule. Account for latitude scaling, longitude wrapping and boundary accuracy. Validate both implementations with shared fixtures, including exactly 50 km. Pin the selected algorithm in the policy version. |
| Straight line and road distance | Recommend geodesic distance for the initial policy. Road distance can be materially different in Nepal and depends on routing coverage, mode, road closures, terrain and provider latency. Keep route feasibility as a separate capability. Treat district boundaries as administrative labels. With geodesic matching, eligible suppliers across a district boundary can qualify. An approved road-distance policy would require an explicit routing engine and different fallback semantics. |
| Uncertainty and performance | With an unverified or coarse location near the decision boundary, pause the affected line for review instead of silently including uncertain candidates. Keep accuracy evidence out of supplier payloads. Measure candidate counts, queue lag, spatial index usage, outliers and SLA by category. Batch bounded transactions and recheck policies before grants. Keep contact data outside matching jobs and metrics. |

### Category-specific matrix

The strict default applies to every line until an alternative policy is approved. A destination-specific anchor changes the applicable starting point for that service and does not widen the 50 km radius. Require the traveller to see and consent to the applicable disclosure scope before any alternate-anchor fan-out. Until then, flag affected destination services for review without issuing outside-policy grants.

| Canonical category | Proposed line anchor if owner approves | Additional eligibility |
|---|---|---|
| Hotels & Stays | Stay locality for each overnight segment | Property/approved lodging point, room type and capacity, stated date or flexibility. Use Pokhara stay scope for a Kathmandu-origin Pokhara hotel under an approved destination exception. |
| Transport | Service-leg pickup | Approved pickup/drop-off or route, airport mode where applicable, vehicle and passenger/luggage capability. |
| Self-drive Cars | Vehicle pickup | Eligible pickup/return branch pair, class, self-drive terms and dates. |
| Bus Rentals | Service-leg pickup or first boarding point | Approved route or operating area, charter mode, group and vehicle capacity. |
| Bike & Scooter Rentals | Vehicle pickup | Approved pickup/return points, class and licence constraints. |
| Tours & Experiences | Approved first meeting point or activity locality | Approved itinerary coverage, language, party size and relevant pickup scope. |
| Adventure | Activity launch or meeting locality | Approved site and category scope, verified credentials/capability where applicable, group and eligibility conditions. |
| Wildlife | Park/gate or safari pickup locality | Approved park, access and permit capability, dates and group. |
| Attraction Tickets | Venue locality | Approved ticket authority or inventory source, date/session and admission tier. |
| Club Tickets | Venue locality | Approved venue/session scope, admission tier, age/entry constraints. |
| Mela Tickets | Fair edition's locality | Approved edition, dates/session and seller authority. |
| Event Tickets | Event venue locality | Approved edition/session, ticket tier and authorized seller. |
| Swimming Pools | Facility locality | Approved facility, slot, day-pass scope and party capacity. |
| Spa & Wellness | Facility locality, or approved mobile service locality | Confirm fixed/mobile operating scope, treatment, session and capacity. |

### Exceptions and closure

| State | Proposed action |
|---|---|
| No eligible supplier or missing location | Keep the line visible to the customer with an accurate status and an assigned queue. Ask for a better location or a private request edit as needed. No fallback supplier notification. |
| Insufficient bids | Continue within the approved deadline. Let staff review delivery, availability and qualification. Offer a customer-approved revision or close with a plain response. Never fabricate supply. |
| Outside radius with approved route/coverage | Record separately for review. Consider only under a versioned, approved, consented exception evaluated against exact service scope. No operation override can bypass eligibility or live consent. |
| New supplier registers later | Initial recommendation is new submissions only. A future explicitly approved rematch can process open in-window lines with current consent, current approval and original policy. Track reason and avoid repeated notifications. |
| Replacement or cancellation | Private replacement has no effect until submitted. New revision needs fresh consent and its own match run. Invalidate old grants, offers, scheduled delivery and queued work at replacement/cancellation, preserving audit records. |
| Duplicate work | Uniqueness at exact organization/revision/line, one canonical issuance path, deterministic job key, conflict-safe insert. Retain the grant and immutable provenance on replay. Recheck live authority even if a prior job completed. |
| Consent withdrawn, eligibility revoked, expired opportunity | Deny private reads and writes immediately. Close queued work, suppress stale notices and disallow expired/revoked grant resurrection. Already delivered generic notices cannot be withdrawn. |
| Manual intervention and future radius expansion | Assigned staff may correct verified data, retry an authorized match or revoke a grant, with reason and audit. Exception and expansion require prior owner policy approval, visible customer consent where scope increases, an explicit new run and a policy/version record. |

## Notification contract

The portal is authoritative. External messages use a short localizable template such as “A travel opportunity is available. Sign in to Ghumioo to review it.” Link to a canonical signed-in inbox or opaque actor-scoped record. The link grants no access. Keep customer and supplier contact, origin precision, price, budget, message bodies, supplier identity, payment evidence and deal disclosures out of all notifications and provider metadata. Resolve the recipient's own verified destination only during delivery.

| Committed event | In-app recipient | External delivery policy proposal |
|---|---|---|
| Opportunity issued | Authorized supplier organization/delegates | Email and SMS to approved verified operational recipients, subject to consent/preferences and approved delivery policy. Avoid multiple sends to the same endpoint. |
| Supplier bid submitted | Assigned operations queue and submitting supplier receipt | Portal receipt initially. Generate customer notice only from offer publication. |
| Anonymous offer available or revised | Owning customer | Generic email when approved and opted in. Consider batching. SMS only under a separate approved policy. |
| Customer negotiation request | Assigned operations queue | No direct supplier alert. Notify a supplier only after a distinct approved supplier-facing action. |
| Supplier negotiation response | Assigned operations queue | No direct customer alert. A published offer or deliberate customer-facing reply emits its own event. |
| Preliminary acceptance | Assigned operations queue; customer receipt | Supplier is notified from the separate scoped reconfirmation task. |
| Supplier reconfirmed or declined | Assigned operations queue | Customer notice follows publication of exact final terms or an approved outcome. |
| Final deal agreed | Owner and selected supplier for own scope; assigned staff | Generic, subject to preferences. Customer payment action is enabled only by payment eligibility. |
| Payment pending, verified, failed, reversed or disputed | Customer and permitted finance/ops; supplier fulfilment status only where authorized | Generic status alert when approved. No evidence, private amounts or identity. |
| Disclosure eligibility or grant | Authorized recipients for the specific deal line | Sign-in prompt only. Retrieve approved details in the authenticated portal with fresh authorization. |
| Future booking events | Authorized customer, selected supplier and assigned staff | Future explicit booking policy and templates. |

Persist an immutable outbox row in the domain transaction using a unique event key for entity, exact version and transition. A worker claims due rows with bounded leases and row locks, creates deduplicated inbox and channel delivery records, and performs provider calls outside database transactions. Records carry event ID, recipient reference, template revision, channel, expiry, attempt state and provider receipt ID where applicable. Uniqueness is event × canonical recipient × channel. Provider request idempotency or reconciliation is needed for timeouts after provider acceptance. Without either, hold ambiguous attempts for reconciliation rather than blindly resending SMS.

Reauthorize the request/offer/deal and recipient immediately before dispatch and when opening or refreshing inbox content. Check membership generation, account status, verified channel, consent, current event scope, preference and expiry. Lease and retry transient failures with bounded exponential backoff and jitter, honor provider rate limits, cap bursts per request/organization/channel and stop on expiry or permanent failure. Persist queued, leasing, provider-accepted, delivered where verified, retryable, permanently failed, ambiguous and suppressed statuses. Authenticate callbacks and deduplicate provider events. A provider delivery receipt never grants portal access or proves someone read a notice. Staff monitor queue lag, failures and authorized redrive without seeing addresses or content by default. Essential versus optional delivery, SMS consent, quiet hours and fallback rules require owner approval. Keep in-app failure independent of external delivery.

Reuse existing authentication email infrastructure patterns where compatible, while keeping authentication templates and worker permissions separate from marketplace delivery. Use an in-app fixture sink, captured SMTP and a fake SMS adapter with deterministic failure/delivery outcomes for local and shadow testing. See provider evidence and open checks in [public research](134_PHASE_5C0R_RESEARCH.md).
