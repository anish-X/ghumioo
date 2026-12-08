# PostgreSQL commercial data and financial ledger

The diagram is a proposed logical model. Names are provisional. `ACCEPTED_SERVICE` is the production boundary derived from migration 021, with exact provenance constraints to the immutable request, public and private quotation records. The diagram omits some shared references and audit columns for readability. No schema changes accompany this milestone.

```mermaid
erDiagram
    TRAVEL_REQUEST_SERVICE ||--o{ ACCEPTED_SERVICE : scopes
    ANONYMOUS_OFFER_VERSION ||--o{ ACCEPTED_SERVICE : supplies
    SUPPLIER_QUOTATION_REVISION ||--o{ ACCEPTED_SERVICE : originates
    COMMERCIAL_POLICY_VERSION ||--o{ ACCEPTED_SERVICE : governs
    ACCEPTED_SERVICE ||--|{ PAYMENT_OBLIGATION : owes
    ACCEPTED_SERVICE ||--o{ AVAILABILITY_COMMITMENT : checks
    ACCEPTED_SERVICE ||--o| BOOKING : converts
    AVAILABILITY_COMMITMENT ||--o| BOOKING : consumed_by
    CHECKOUT ||--|{ CHECKOUT_LINE : contains
    PAYMENT_OBLIGATION ||--o{ CHECKOUT_LINE : targets
    CHECKOUT ||--o{ PAYMENT_ATTEMPT : initiates
    PAYMENT_ATTEMPT ||--o{ ATTEMPT_RESERVATION : reserves
    CHECKOUT_LINE ||--o{ ATTEMPT_RESERVATION : guards
    MERCHANT_ACCOUNT ||--o{ PAYMENT_ATTEMPT : routes
    PAYMENT_ATTEMPT |o--o{ PROVIDER_OBSERVATION : receives
    PAYMENT_ATTEMPT |o--o{ PAYMENT_RECEIPT : matches
    MERCHANT_ACCOUNT ||--o{ PAYMENT_RECEIPT : records
    PAYMENT_RECEIPT ||--|{ RECEIPT_ALLOCATION : distributes
    CHECKOUT_LINE |o--o{ RECEIPT_ALLOCATION : attributes
    PAYMENT_RECEIPT ||--o{ REFUND : returns
    REFUND ||--|{ REFUND_LINE : itemizes
    RECEIPT_ALLOCATION ||--o{ REFUND_LINE : sources
    BOOKING ||--o{ CONTACT_GRANT : authorizes
    CONTACT_GRANT ||--o{ CONTACT_EVENT : records
    BOOKING ||--o{ BOOKING_EVENT : records
    BOOKING |o--o{ DISPUTE : concerns
    PAYMENT_RECEIPT |o--o{ DISPUTE : concerns
    BOOKING ||--o{ SUPPLIER_PAYABLE_ITEM : earns
    SETTLEMENT_BATCH ||--|{ SETTLEMENT_ITEM : contains
    SUPPLIER_PAYABLE_ITEM ||--o{ SETTLEMENT_ITEM : applied_to
    SETTLEMENT_BATCH ||--o{ PAYOUT_ATTEMPT : submits
    STATEMENT_IMPORT ||--o{ STATEMENT_LINE : contains
    STATEMENT_LINE ||--o{ RECONCILIATION_MATCH : supports
    FINANCIAL_EVENT ||--o{ RECONCILIATION_MATCH : matches
    FINANCIAL_EVENT ||--o| JOURNAL : posts
    JOURNAL ||--|{ JOURNAL_LINE : balances
    LEDGER_ACCOUNT ||--o{ JOURNAL_LINE : uses
```

## Keys, constraints and transaction boundaries

| Area | Proposed enforcement |
| --- | --- |
| Terms and scope | Immutable accepted facts include customer, request/revision, category and line, both offer versions, supplier, normalized schedule/time zone or local dates, quantity, currency, total, policy and time. Composite FKs enforce lineage and tenant equality. One commercially open acceptance per exact service line and one booking per acceptance. For replacements, lock the request plus affected service scope and check any open booking or in-flight attempt before permitting a conflicting replacement. Track an explicit predecessor for replacements affecting a booked service. |
| Policy and obligation | Approved, immutable versions with category, effective window and evidence of approval. Prevent two active policies for the same scope and instant. Obligations have unique `(acceptance_id, sequence)`, allowed kinds and positive bounded bigint amounts. A creation command enforces exact sum against the line total. Capture the policy's revision separately from publication provenance. Use append-only adjustments for credits and changes. |
| Checkout and attempts | Composite keys bind customer, request, currency, accepted line, obligation and amount. Unique obligation per checkout. Each attempt uses one version of the frozen allocations. Unique command keys scope by actor, purpose and payload digest. Enforce one active attempt per obligation with a partial unique index on reservation records across all checkouts and rails. One attempt may reserve several obligations or none once released. Merchant reference uniqueness is scoped by provider, environment and merchant account. Deduplicate provider attempt identifiers where present. |
| Verification and receipt | Record observations append-only with a stable event ID or normalized evidence digest for redelivery handling. Preserve conflicting evidence for review. A receipt has a unique external transaction identity within its merchant account and environment or a stable bank movement identity. Keep suspense receipts matchable when they arrive without attempts. Use inbox/outbox rows with stable effect keys for verification, posting and notifications. Conditions such as amount mismatch prevent application and release. |
| Allocation and refund | Receipt disposition rows allocate applied, excess, unavailable or unmatched value. Every amount belongs to one disposition including unassigned suspense. Require their sum to equal the recognized gross receipt. Applied service allocation references the intended checkout line and obligation with matching acceptance and parties. Corrections post compensating reclassifications. Ghumioo refund reservations must fit the remaining source credit net of settled claims and reversals across all channels. Record any independently verified external debit that exceeds this limit in reconciliation with a corresponding exception entry. Use locks and transactional summed checks for cross-row totals. |
| Booking and privacy | Unique use of each commitment. Database-owned conversion checks reservation/commitment, verified net applied funds and policy while locking the acceptance and availability. Serialize supplier capacity for the relevant units and interval. Enforce one active grant per booking/direction, consistent counterpart FKs and monotonic grant generation. Keep PII in a separate access-controlled record with audited reads. |
| Cases and approvals | A dispute must reference an exact booking, receipt or both with consistent scope. Retain append-only case decisions and evidence references. Bind financial approval to the immutable action version and role at decision time, and recheck current authority and target state at execution. A material edit requires a new decision. |
| Payouts, journal and reconciliation | Settlement batch and lines match supplier, currency and verified payout-account version. Sum reserved and completed settlements against releasable payable under lock. Bind one independently verified bank outcome per movement identifier and deduplicate external payout IDs. Deduplicate statement files and stable lines. Match sums and provenance across grouped settlement entries and explicit fee records. Give each financial event a unique typed source/effect key and each journal a unique event. The event must have a valid typed business reference. |
| Transactions and permissions | Create checkout/attempt plus job in one transaction, then call the provider outside locks. Verified receipt, dispositions, mandatory journal and next jobs commit together. Use short later transactions for booking/disclosure, refund authorization and settlement reservation. Share lock order across affected commands. Recheck under locks after waiting, use serialization/deadlock retries with the same idempotency key, and use a durable worker lease with guarded completion. Restrict financial commands to distinct least-privilege roles. Keep app, posting/verification, migration and audit duties separate. |

Use enforceable foreign keys, checks and unique indexes for row-local invariants. Put cross-row totals and legal transitions behind restricted posting functions or a single constrained write surface with transaction-level validation. Deferred checks may enforce balanced final sets where needed. Restrict any privileged function to a fixed safe search path, qualified objects and explicitly granted execution. Protect financial and audit history from application DML, cascades and unsafe deletes. Maintain protected backups, evidence access logs and business continuity checks. Keep per-role projections bounded and private as in Phase 5UX.8.

## Double-entry ledger

Recommend an append-only double-entry operational subledger from the first verified receipt. An event log alone explains sequence but leaves reconciliation, reversals and payable proof to derived logic. Posting adds explicit account conservation and auditability, at the cost of chart governance, finance operations and cross-row checks. Keep settlement and refund reservations in source subledgers. A pending attempt creates no cash journal. Outstanding collectable obligations come from billed instalments, applied verified allocations and approved credits or cancellations. Taxes and statutory books follow accounting sign-off.

Each journal has an immutable source event, effective and recorded times, approved mapping version and stable caller references. Each ledger line has account, debit or credit side, positive integer NPR amount and the applicable service, receipt, merchant, supplier and case dimensions. A posting command validates the sum of debits equals credits, and prevents runtime edits or deletes. Corrections use a linked reversal and replacement or a documented adjustment. Control period reopening and retention separately. Derive balances and read models from postings and reconcile any snapshots to the journal.

The example assumes a proposed collection-agent model with a customer funds liability at receipt. Amount symbols describe accounting relationships only.

| Event | Illustrative balanced postings |
| --- | --- |
| Independently verified gross payment `G` | Debit rail clearing `G` or bank for verified bank credit. Credit customer funds liability `G`, with exact line liabilities and any unapplied amount in suspense. Recognize actual duplicate and mismatched payments the same way. Reduce obligations only for eligible applied allocations. |
| Provider remittance with evidenced fee `F` | Debit bank `G−F` and payment fee expense or approved fee account `F`. Credit rail clearing `G`. Use batch, withholding and timing dimensions if contractually applicable. |
| Recognition of allocated, earned funds `A` | Debit service funds liability `A`. Credit supplier payable `P`, earned platform commission `C` and any applicable tax liability `T`, with `P+C+T=A`. Post only when the approved recognition trigger occurs. Calculate commission from the approved versioned base, exclusions and rounding. Subscription business stays distinct. |
| Refund approved, then externally verified | Debit affected customer funds liability or the applicable supplier payable, commission, tax or recovery accounts for amounts already recognized. Credit refund payable. On verified execution debit refund payable and credit rail clearing or bank. A reversal or chargeback posts once with its separate evidence and any dispute fee. A rejected refund request produces no executed refund entry, and reversal of a recognized refund liability needs documented approval. |
| Supplier payout verified | Debit supplier payable and credit bank or payout clearing as appropriate. Reconcile the subsequent bank movement if a clearing account is used. Record held amounts through scoped reservations. Returned money reinstates the payable through a linked event. |
| Adjustment and dispute | Keep case, finance approvals, original event, effective date and reason. Disputes reserve eligible payout amounts. Confirmed losses, recoveries or allowable post-settlement offsets post distinct balanced events. |

Daily reconciliation compares application receipts and refunds, provider transaction and settlement reports, and bank credits/debits. Verify transaction ID, merchant account, reference, dates, gross, fees, net and batch totals. Support one-to-many batches and clearing timing differences. Ingest immutable import identifiers and source row hashes. Preserve late and disputed items in an aging queue with owners, evidence and resolutions. Block settlement of affected amounts while `unmatched` or disputed, and investigate unidentified balances. Require independently verified bank evidence before marking a payout complete. Maintain separate debtor/creditor and settlement reporting as guided by accounting.

## Proposed forward migrations

1. Inventory and rehearse against a fresh database and a sanitized upgrade copy with migrations 001–021. Reuse current composite keys or add the smallest required referential keys. Introduce approved commercial policy and acceptance provenance behind runtime gates. Leave historical fixture rows in their existing lifecycle. Verify schema migration ownership, constraint validation and table lock budget.
2. Add obligations, checkout, merchant account mappings, attempts/reservations, provider inbox, durable outbox, receipt dispositions, reconciliation inputs and journal tables together before supporting any verified capture. Establish runtime grants, audited role provisioning, immutable histories and posting safeguards. Seed only approved policy or chart versions in the intended environment through separately reviewed data changes.
3. Add fulfilment commitments, bookings, events, contact grants and scoped secure projections. Test current request/quote supersession, categorical availability and revocation while traffic and data coexist.
4. Add refunds, disputes, supplier payables, payouts, reconciliation results and operational queue access. Deliver any required refund/reconciliation path before a live rail is enabled. Deploy with expand-first changes and validating indexes/constraints. Rehearse recovery and retry against partial jobs and duplicated messages.
5. Deactivate new initiation without disabling verification, refunds and incident reconciliation if a future release rolls back. Preserve existing money records and recover forward from posting or schema defects. Use backup/restore drills and confirm idempotent reruns against actual migration tooling.

[Payment lifecycle](165_PHASE_5C4_PAYMENT_TO_FULFILMENT.md) · [Commercial gates](164_PHASE_5C4_COMMERCIAL_READINESS.md)
