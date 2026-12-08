# Phase 5C.0R anonymous offers, deals and disclosure

Historical commercial and storage proposal. Use the [current quotation, payment and disclosure contract](142_AUTOMATIC_ANONYMOUS_QUOTATION_ARCHITECTURE.md) for the updated publication and coordination rules.

**Status** · Proposed PostgreSQL and domain contract · 6 December 2026, Nepal time.

## Commercial boundaries

An opportunity is permission for one eligible supplier organization to respond to one requested service line on one submitted, consented request revision. A bid is the supplier's private commercial record. A bid revision is immutable once submitted. An anonymous offer is a separate customer-facing record, and each published version points internally to the exact eligible source bid revision and line scope. A preference is a private planning decision. A negotiation case is an operational request to clarify or change terms. A selected offer enters finalization only through a separate customer command. A final agreement records exact terms confirmed by both sides. Payment, disclosure, reservation and fulfilment own their respective state and authorization.

### Projection and publication

| Option | Assessment |
|---|---|
| Continue projecting live supplier bids | Small schema change, but customer terms change with internal content, the bid identifier/price basis is coupled to the customer route, and there is no independent release, review or history. Suitable only for evaluating which existing validators to reuse. |
| Immutable customer-facing offer versions | Recommended. Reuse the existing supplier bid chain, internal pricing primitives, current-eligibility checks and schedule validators. Add a distinct offer identity, versions and publication decisions with deliberate visibility and separate price fields. Customer actions target the published version and exact submitted line. |
| Staff review every routine bid indefinitely | Useful as an initial limited or fallback mode. It introduces manual delays, uneven coverage and unnecessary access. Automate release only after owner-approved policy, deny-by-default checks and observed performance on synthetic/authorized shadow data. |

Use explicit server-side schemas for supplier requirements, customer offers, privileged operations and post-payment details. Construct allowlisted DTOs before React props, API or RSC serialization. Comparable terms can include category and service type, privacy-safe area, dates/flexibility, quantity and unit, documented availability limitations, inclusions/exclusions, measurable or evidenced quality, verified-supplier indicator and conditions. A validated offer carries disclosure rule version, review/evidence provenance, valid-until, normalized terms and exact money fields. Customer list/detail, accessible text, client actions and data caches see a request/service-line-scoped opaque reference and publication version. Supplier-facing references are scoped separately to its organization/opportunity. Never re-use internal account, organization, bid or cross-request identifiers as public references. Scope IDs and authorization independently.

Store supplier payable and customer payable as distinct amounts, with currency, unit basis, quantity, allowed charges and exact totals. Continue integer NPR minor-unit arithmetic with PostgreSQL BIGINT, database checks, overflow bounds and exact serialization. Customer sees the approved customer price and transparent applicable conditions. Staff commercial access is separate and supplier internal economics stay within authorized supplier and Ghumioo commercial scopes. Equality of supplier and customer payable, even for an isolated pilot, requires an explicit price-construction decision before displaying amounts. Fee, commission, markup, rounding across components, taxes and settlement require separate policy. No automatic discount or fee calculation follows from an anonymous offer.

A publication worker or assigned reviewer validates source version, live availability evidence where required, actor and organization eligibility, publication policy, operational exceptions and expiry. Use structured values and approved phrases for routine publication. Hold or reject ambiguous, identifying, unsupported or materially incomplete content, log a restricted reason, and ask the supplier to correct it or route it to assigned review. Policy and data access are checked again when reading or taking action. If a policy tightens, suspend affected versions until reviewed and record the change. Emergency unpublish stops future retrieval and clears client state on refresh. Prior exposure must be handled as an incident.

### Category and content safe disclosure

| Service family | Useful anonymous fields | Boundary and escalation |
|---|---|---|
| Hotels & Stays | Coarse locality, room configuration, occupancy, amenities, accessibility, cancellation, check-in and dates. | Hold property name, address, links, trademarked imagery and uniquely identifying combinations. If a meaningful property feature cannot be assessed without identifying the property, hold that offer from anonymous finalization pending an approved disclosure policy. |
| Transport and rentals | Approved general pickup area, time, vehicle class, capacity, insurance, deposit and mobility/accessibility constraints. | Withhold private pickup address, plates, driver/operator identity, personal contact and exact depot. If route constraints are material, use a reviewed summary. |
| Tours, Adventure and Wildlife | General itinerary/site class, party size, duration, difficulty, safety credentials as a verified claim, permit and equipment conditions. | Withhold provider credentials or licence numbers, private meeting point or unique branded programmes. Escalate operator or site identity when legally necessary or material to safety. |
| Attraction, Club, Mela and Event Tickets | Session, admission/access tier, age and entry terms, seating class, refunds and venue area if sufficient. | Public venue/event identity can be material and may identify the supplier or route around the platform. An approved exception may name the item only if provider identity remains protected and the owner approves the residual risk. If item and provider are inseparable or withholding is misleading, hold the offer. |
| Swimming Pools and Spa & Wellness | Facility/service class, time, access or treatment terms and relevant qualifications. | Treat venue or branded treatment names as potential identifiers. Hold when identity or exact accessibility/safety information is material. |

Initial recommendation is structured details only, no external links, documents, raw free text, branded images, licence files or supplier-provided media on the anonymous side. When approved, allow reviewed assets from a controlled pipeline with metadata stripped and human review for branding, OCR, embedded contacts, unique visual identifiers and rights. Assess combinations, route hints, prices and repeated identifiers for correlation. Keep public catalogue content and anonymous RFQ records separate. No exception can silently weaken the mandatory pre-payment protection for counterpart identity/contact.

### Versioned actions

- A new supplier draft leaves an eligible published offer in place. A committed materially changed bid makes the previous published version non-actionable immediately, even if its replacement needs review. No old version resurrects after latest withdrawal or expiry. Withdrawal, grant expiry, suspension, loss of eligibility or request cancellation closes current actions. If neither price nor terms changes and retention is desired, require an explicit validated policy for continued publication.
- An operations-authored new customer-facing version always records immutable provenance and invalidates previous commercial actions. A saved preference can show “Review updated offer”, with current details only as authorized. Old records can be displayed as limited historical receipts according to retention and eligibility policy.
- Saving a preference updates an owner-only, version-bound record. It does not alert the supplier or create a negotiation, price commitment, payment, hold or booking. An owner can ask about more than one active offer without letting suppliers infer private choices, competing terms or counts. Limit use through case policy and rate limits.
- The initial scope is one separately awarded service line per deal, with the ability to view several deals under one request. Prefer a stable service-line ID separate from category. A quantity or scope change uses a new request revision with new consent and matching. Separate approvals are needed for same-category segments, bundles, split quantity, cross-supplier packages and all-or-nothing dependencies. Do not silently transfer quotes or preferences between lines or revisions.
- A supplier reconfirmation must bind to exact dates, quantities, availability statement, inclusions/exclusions, customer terms, supplier terms and deadline through the final terms version. This is distinct from inventory authority. Changed terms require a revised published version and fresh review, reconfirmation and final customer agreement. Never overwrite the prior record.

## Proposed PostgreSQL relationships

These diagrams show proposed entities and scoping. Add versions and domain-specific transition records. Preserve current migrations and supplier bid, opportunity and request history. Columns below are constraint requirements rather than executable DDL.

```mermaid
erDiagram
  TRAVEL_REQUEST ||--|{ REQUEST_REVISION : has
  REQUEST_REVISION ||--|{ SERVICE_LINE : contains
  REQUEST_REVISION ||--o{ MATCH_CONSENT : authorizes
  SERVICE_LINE ||--o{ LINE_ANCHOR : resolves
  SERVICE_LINE ||--o{ OPPORTUNITY : scopes
  MATCH_CONSENT ||--o{ OPPORTUNITY : permits
  SUPPLIER_ORG ||--o{ OPERATING_POINT_REV : approves
  OPERATING_POINT_REV ||--o{ OPPORTUNITY : qualifies
  OPPORTUNITY ||--o| INTERNAL_BID : receives
  INTERNAL_BID ||--o{ BID_VERSION : versions
  OPPORTUNITY ||--o| CUSTOMER_OFFER : permits
  CUSTOMER_OFFER ||--o{ OFFER_VERSION : publishes
  BID_VERSION ||--o{ OFFER_VERSION : sources
  OFFER_VERSION ||--o{ PRIVATE_PREFERENCE_EVENT : references
  OFFER_VERSION ||--o{ NEGOTIATION_CASE : references
  OFFER_VERSION ||--o{ DEAL_LINE : references
  OPERATION_EVENT ||--o{ NOTIFICATION_DELIVERY : dispatches
```

```mermaid
erDiagram
  DEAL ||--|{ DEAL_LINE : groups
  DEAL_LINE ||--|{ FINAL_TERMS_VERSION : proposes
  FINAL_TERMS_VERSION ||--o| SUPPLIER_RECONFIRMATION : binds
  FINAL_TERMS_VERSION ||--o| CUSTOMER_FINAL_AGREEMENT : binds
  FINAL_TERMS_VERSION ||--o{ PAYMENT_REQUIREMENT : prices
  PAYMENT_REQUIREMENT ||--o{ PAYMENT_ALLOCATION : receives
  VERIFIED_PAYMENT_EVENT ||--o{ PAYMENT_ALLOCATION : funds
  FINAL_TERMS_VERSION ||--o{ DISCLOSURE_GRANT : authorizes
  DISCLOSURE_GRANT ||--o{ DISCLOSURE_EVENT : records
  DEAL_LINE ||--o| BOOKING_LINE : coordinates
```

- Scope links with composite foreign keys through request, revision, service line, consent and organization. Bid versions and published offers must reference the same opportunity scope. Payment requirements, allocations and grants must reference the same finalized terms and deal line. Record request-owner and selected-supplier bindings at finalization from trusted records. Never accept counterpart IDs from a client.
- Make version rows and decisions append-only, with a small lockable current pointer or unique live slot per scope where appropriate. Add uniqueness for opportunity issuance, publication revision, decision command, final agreement per terms version, payment provider event, allocation and grant per counterparty/direction under a policy. Enforce only one active finalization per requested service line in the first policy. Add foreign-key and workload indexes before rollout.
- Stage introduction of line identity additively via a one-to-one mapping from existing request/revision/category. Dual-read or dual-write only where needed with one authoritative write source and consistency checks. Phase 5C.1R can stay on the existing single-category line shape with a scoped line reference. Enable repeated categories only once grant, bid, customer selection, routes and constraints use canonical line identity and backfill is reconciled.

## Independent lifecycle and concurrence

| Aggregate | Proposed states, triggers and closure |
|---|---|
| Request | Draft → submitted → cancelled/replaced/expired/closed. Replacement draft is private; serving revision advances on submit. Keep matching progress and consent separate. |
| Opportunity | Proposed candidate (internal) → issued → revoked or expired. Responses are bid data, independent of grant status. Revalidate current account, consent and supplier approval. |
| Internal bid | Draft → submitted v1 → submitted vN; current version withdrawn or expired. Withdrawals are append-only and never revive earlier terms. |
| Customer offer | Pending review → published version → superseded, withdrawn, suspended or expired. Rejected stays internal. Revised publication creates a new version. |
| Preference | Unset/saved/removed, with derived current, revised, unavailable or expired status. Private and version-bound. |
| Negotiation case | Submitted → triaged → coordinating → awaiting customer/supplier as appropriate → resolved, declined, withdrawn, superseded or expired. More than one offer may have a case; selection for finalization is separate. |
| Conversation | Open → restricted/read-only → closed. Access can be denied independently due to reassignment, revision/policy, consent or status. Internal notes have separate access. |
| Finalization/deal line | Requested → awaiting supplier reconfirmation → awaiting final customer agreement → finalized. Terms changes restart review on a new immutable version. Decline, expiry, cancellation or eligibility changes close unresolved work. An agreed record is historical even when the current transaction later cancels. |
| Payment eligibility | Ineligible → eligible once authorized terms and approved policy are recorded → suspended/expired/closed. A reservation dependency applies only under a separately approved policy. |
| Payment | Uncreated → pending → verified, failed or cancelled. Track additional payments and verified reversals, refunds or disputes as separate events and recompute the current eligible allocation. |
| Identity access | Locked → eligible → granted → suspended/revoked/expired. An audit event of prior exposure persists. |
| Future booking | Uncreated → pending reservation or authorized hold → confirmed, expired, failed or cancelled. Capture reservation expiry separately from deal and payment milestones. |

```mermaid
stateDiagram-v2
  [*] --> Requested
  Requested --> AwaitingSupplier
  AwaitingSupplier --> AwaitingCustomer: exact terms reconfirmed
  AwaitingCustomer --> AwaitingSupplier: publish changed terms
  AwaitingCustomer --> Finalized: customer agrees to same version
  Requested --> Closed: withdrawn or expired
  AwaitingSupplier --> Closed: declined, revoked or expired
  AwaitingCustomer --> Closed: cancelled or expired
  Finalized --> Closed: cancellation recorded
```

Use an expected revision/version and a semantic idempotency key scoped to command, actor and entity. Store the request digest and result receipt in the committed transaction. Same key with changed inputs conflicts. Reauthorize safe replay before providing sensitive results. Serialize mutations with a documented lock order spanning live actor and membership, organization, request, grant, quote, offer, deal, payment and disclosure as applicable. Validate the order against existing callers in two-connection tests before changing locks. Keep external calls out of lock-held transactions. Use foreign keys, uniqueness, compare-and-swap state checks and transactional events as independent protections. A stale confirmation must fail with a clear “Review updated terms” path. Confirmations and deliveries may be retried without duplicating side effects.

## Payment and identity disclosure

A future independent payment module creates an exact deal-line requirement from a finalized terms version and approved policy. It supports full payment or approved advance/deposit/balance schedules. Use explicit amount and currency, independently verified provider or approved reconciliation evidence, unique payment/attempt identifiers and immutable payment events. Authenticate callbacks, validate expected merchant, provider event and transaction identifiers, amount, currency, terminal success and intended line allocation. Deduplicate and reconcile out-of-order events. Neither client redirects, untrusted frontend state, agent assertions nor uploaded screenshots qualify. Keep payment provider evidence restricted to finance and a reconciliation job. No live payment is designed into this checkpoint's UI.

In a separate transaction, an identity service locks the exact deal line, terms, matching counterpart bindings and verified allocation balance. Revalidate final agreement, supplier reconfirmation and eligibility, time limits, parties, policy and unresolved cancellation, reversal or dispute. Ensure the eligible verified sum for **that line** meets its requirement and that funds are not counted twice across lines. A future aggregate payment may fund several lines only through explicit reconciled allocations. Issue idempotent, direction-specific grants for the customer and selected supplier. Recheck live grant and recipient delegation on every read. Support a restricted fulfilment delegation instead of granting every member of a paid supplier organization access. Never send unlocked data by SMS/email, in RSC-prefetched props, URLs, broad exports or shared caches.

Disclose only fields required by the approved category and scope, such as a minimum representative name and a designated contact method or precise service instructions. Treat household address, companion identities, payment data, government IDs and unrelated trip details as restricted. Issue events for eligibility, grant, actual minimum-detail exposure, denial where warranted, suspension and revocation, with scope, recipient, time, decision version and evidence reference. Event metadata contains no plaintext contact data. If payment is pending, fails, or is below the line requirement, details remain locked. A cancellation, reversal, refund or dispute before access prevents release according to the approved policy. After access, suspend further retrieval when required, record prior exposure and direct the affected parties to support under an approved policy. Previously seen or copied information cannot be recalled. Keep general in-app communication scopes unchanged by disclosure. Any authorized post-payment contact is specific to fulfilment and independent of the original intermediary threads.

Booking and inventory design can proceed after deal semantics are agreed. Confirm a booking only through its own inventory and confirmation contract, which determines whether inventory is held before payment and which events create or cancel a booking. A verified payment or a granted disclosure alone never asserts that a supplier has fulfilled, issued a voucher or confirmed a reservation.
