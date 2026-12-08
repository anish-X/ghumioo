# Phase 5C.4.1 secure checkout and payment orders

## Authorized scope

The new traveller checkout starts from **Review your trip**, after the verified owner accepts the exact anonymous offer and the required dates are confirmed. Checkout sits within the four-category consumer bidding workflow. It uses the existing acceptance, supplier opportunity and safe publication models. The ten other categories, direct catalogue journeys and agency RFQs retain independent contracts.

The owner authorized synthetic checkout in the persistent local demo. Advance rates, fees, cancellation terms, provider contracts and production commercial policies remain undecided. The same-role visual baseline is Ghumioo’s existing authenticated trip review and workspace design. The two-column checkout and mobile order summary follow the Phase 5C.4.0 proposal. Comparable public checkout measurements are unavailable. [Phase 5C.4.0](164_PHASE_5C4_COMMERCIAL_READINESS.md) · [Owner matrix](169_PHASE_5C4_OWNER_DECISIONS.md) · [5UX.8 baseline](163_PHASE_5UX8_POLISH_AND_PERFORMANCE.md)

## Data and authorization

| Component | Contract |
| --- | --- |
| Migration 022 | Adds demo policy versions, immutable order and line snapshots, exclusive claims and a distinct staff capability. The checkout session and saved payment order share a persisted identity. Previewing a selection creates no order. |
| Migration 023 | Adds an append-only order closure record and the restricted close command. Expired and closed order history stays readable. Closing releases the uninitiated allocation claims in the same transaction. |
| Policy resolver | Configurable per allowed category, supplier organization and mode. Each row has a version, effective start, optional end, status and synthetic order lifetime. The latest effective non-draft row wins per mode, with supplier precedence within the same mode. An expired or retired winner suppresses that mode. Add a new version to change a policy. Historical orders keep the chosen policy and terms. |
| Money contract | PostgreSQL bigint NPR minor units. Full payment uses the accepted service total. Fixed advance uses the policy’s exact positive minor units. Percentage advance uses `(total_minor × basis_points + 5000) / 10000` with integer division, which rounds half up to a paisa. A positive advance must be strictly below the accepted total. Unsupported options are excluded. Each remaining balance is the accepted line total less the required amount. Combine by summing computed line values. Browser display uses lossless integers. |
| Eligibility | The server takes a request ID, accepted choice and selected policy references. It resolves the current request owner from the verified session, checks current request revision and consent, and reuses the exact scoped comparison and acceptance projections. Rechecks cover latest source/public versions, action by the authorized supplier, organization eligibility, opportunity and approved location, confirmed dates, service scope, accepted price, session and policy. It names any selected unavailable service and refuses the entire command. |
| Transaction | Deterministic organization locks precede the request lock. Selected grants, supplier verification and application, consent, geography, source actors and conditional confirmation actors are locked before the final exact offer comparison. Queries are batched across the bounded selected set. The database write function derives money, dates, quote and policy snapshots again and checks expiry using its clock. Verify session freshness and write the audit event in that transaction. |
| Order contents | NPR, customer reference, request/revision, command, creation, expiry and aggregate totals. Each allocation stores the accepted choice and exact line, anonymous and source version lineage, quantity and price components, service schedule, accepted dates and terms, expiry and policy snapshot, required and balance amounts. Foreign keys tie the source and public versions together. The order expires at the earliest line offer, Nepal-local service cutoff, applicable policy end or configured synthetic window. |
| Idempotency | The request lock serializes combined and single-line writes. A canonical set of choice and policy IDs identifies equivalent active orders across browser tabs. A command ID ties a retry to its recorded selection. Each exact line has one database-enforced claim. A different overlapping selection returns an existing order reference and requires review. Close or expiry releases the claim, while the order and allocation history stay immutable. |
| Roles and privacy | A verified customer owns each checkout and order request. Reviewers need an explicit active capability bound to their authentication generation. Check it before and after reading the queue, exclude staff’s own and conflicted supplier orders, and audit authorized reads. Runtime grants allow scoped writes through the two database functions and deny direct mutation of policies, orders, items, claims and staff capability. Private routes use no-store. Customer projections exclude private entities, contact data and staff-only identifiers. Supplier portal access does not change. |

The demo launcher adds reviewed synthetic settings in [local-demo-checkout.mjs](../../scripts/local-demo-checkout.mjs). Version 1 exercises full payment, percentage examples for Hotels & Stays and Transport, and a fixed advance example for Bus Rentals. Tours & Experiences exercises full payment after conditional availability confirmation. These entries are fixture inputs and wholly separate from the owner matrix. The guarded database write functions require the persistent demo database or a dedicated test database. Hosted application pages remain closed.

## Lifecycle and user experience

```mermaid
stateDiagram-v2
    [*] --> Review: Current exact accepted services
    Review --> Saved: Verify whole selection and reserve allocation
    Review --> Review: Changed service, policy or overlap
    Saved --> Saved: Equivalent command or reopen
    Saved --> Closed: Customer closes an uninitiated order
    Saved --> Expired: Order deadline passes
    Closed --> Review: Review a new order
    Expired --> Review: Review a new order
```

Checkout shows selected services, service dates and time where available, party and quantity, accepted anonymous version, terms and itemized pricing. Native checkboxes and radio groups support independent service and payment selection. The sticky desktop summary shows exact NPR totals, while the mobile layout puts the summary and save action in the normal scroll path. Disclosure text explains that contact details remain private and that payment methods are unavailable. A saved order shows its reference, history, amounts, expiry and a route back to trip review. The owner can close it to release overlapping checkout allocations. The operations shell shows its bounded, read-only order queue and per-service policy/price summaries.

The saved order is the data handoff for a later simulated attempt. Acceptance, order creation, allocation protection and inventory remain distinct. There is no payment attempt, ready-to-charge control, transaction success state, inventory reservation or confirmed booking in this phase. [Owner walkthrough](171_PHASE_5C4_1_OWNER_WALKTHROUGH.md)
