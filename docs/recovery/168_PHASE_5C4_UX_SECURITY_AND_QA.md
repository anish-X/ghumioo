# Commercial experience and verification

These low-fidelity wireframes propose information order and state boundaries. They use placeholder field labels and describe future actions. No checkout or payment interface has been added to the application. Preserve the Phase 5UX.8 account and workspace shells, semantic tokens, existing typography and private route behavior. Use white bordered surfaces, navy or charcoal text, blue focus and the existing orange primary action. Use text alongside semantic status colours. Existing shell evidence guides this proposal. The new commerce layouts are provisional until approved and tested. [Design system](../DESIGN_SYSTEM.md) · [Component inventory](../COMPONENT_INVENTORY.md) · [5UX.8 screenshots](phase-5ux8-evidence/README.md)

## Customer checkout and My Trips

```text
Wide checkout
 ┌───────────────────────────────────┬───────────────────────────┐
 │ Account navigation                │                           │
 │ Review and pay                    │ Payment summary           │
 │ Selected services                 │ Accepted total · [NPR]    │
 │ [Service, dates, guests, version] │ Pay now · [NPR]           │
 │ [Line amount | now | later]       │ Remaining · [NPR]         │
 │ [Terms, fees and deadlines]       │ [Balance due dates]       │
 │ Payment method                    │ [Continue to provider]    │
 │ [Approved method options]         │ [Ghumioo help]            │
 └───────────────────────────────────┴───────────────────────────┘

Phone checkout                 Phone My Trips · booking detail
 ┌──────────────────────────┐  ┌──────────────────────────┐
 │ Account / Trip review    │  │ My Trips / Booking       │
 │ Review and pay           │  │ [Service and dates]      │
 │ Pay now · [NPR]          │  │ [Booking status]         │
 │ Remaining · [NPR]       │  │ Paid · [NPR]             │
 │ [Selected service list]  │  │ Remaining · [NPR / due]  │
 │ [Amounts and terms]      │  │ [Receipt and terms]      │
 │ [Payment method]         │  │ [Contact access status]  │
 │ [Continue to provider]   │  │ [Cancellation / help]    │
 └──────────────────────────┘  └──────────────────────────┘
```

- Start from the existing **Review your trip** accepted selection with a per-service or combined entry. Review exact selected dates, terms, quote version and total, payable now and future balance by line. Show applied pricing, taxes and authorized fees, deadlines, method and who collects. Confirm the total and terms before leaving for the provider. Recompute affected services after a change and require a fresh review. Keep anonymous labels before authorized release, subject to approved statutory business disclosures.
- After return, open the platform’s private payment status using an opaque reference. Initial copy is **Checking your payment**. Pending or uncertain explains when to check again and preserves the existing reference. A verified retryable failure offers a new attempt. Expired or invalid checkout links back to the service choices. A verified receipt shows **Payment received** with booking confirmation independently pending. Mixed outcomes show which bookings confirmed and which amount is in review or awaiting refund per service.
- **My Trips** shows upcoming, completed and cancelled bookings. Pending payments or bookings being confirmed have distinct labels and link to status. Detail shows date/time and itinerary, receipt/invoice, remaining balance and due date, cancellation or support entry and exact service contact when authorized. Show an explanation and support path while contact is unavailable. Never include contact information in list views or notifications. Keep cancelled records and refund progress readable.

## Supplier workspace

```text
Wide supplier workspace
 ┌─────────────────┬─────────────────────────┬────────────────────┐
 │ [Organization]  │ Confirmed / Upcoming    │ Booking detail     │
 │ Bookings        │ [Date, status, search]  │ [Schedule + scope] │
 │ Fulfilment      │ [Service and date]      │ [Contact status]   │
 │ Earnings        │ [Booking reference]     │ [Fulfilment task]  │
 │ Settlements     │ [Status and next step]  │ [Report a change]  │
 └─────────────────┴─────────────────────────┴────────────────────┘

Phone
 [Organization menu] → [Upcoming bookings] → [Booking detail]
 [Exact dates and scope] → [Fulfilment] → [Authorized contact / help]
 [Earnings] → [Payable, held, paid with statement and references]
```

The home view leads with upcoming confirmed services and things that need action. The scoped booking detail supports reporting availability or cancellation changes, fulfilment evidence and completion within the assigned role. Direct contact appears via the authorized exact booking action. Separate earnings and settlement views show service proceeds, adjustments, commission where authorized, held reasons and payout status. Verify the organization remains visible on every view. Supplier roles without financial access see the fulfilment views they are assigned.

## Admin workspace

```text
Wide operations workspace
 ┌─────────────────┬────────────────────────┬─────────────────────┐
 │ Operations      │ Payment exceptions     │ Case detail         │
 │ Payments        │ [Status + merchant]    │ [Payment / booking] │
 │ Bookings        │ [Reference + age]      │ [Scoped evidence]   │
 │ Refunds         │ [Mismatch and owner]   │ [Allocation]        │
 │ Reconciliation  │ [Next permitted step]  │ [Timeline]          │
 │ Commissions     │                        │ [Review decision]   │
 │ Settlements     │                        │                     │
 │ Disputes / audit│                        │                     │
 └─────────────────┴────────────────────────┴─────────────────────┘

Phone
 [Operations menu] → [Queue and filter disclosure] → [Case detail]
 [Status and next step] → [Amounts] → [Masked evidence] → [Audit]
```

Show provider verification, confirmation, line allocation, case and merchant remittance independently. Reconciliation queues distinguish missing provider/bank data, fee differences and aging suspense. Case pages expose permitted verify, propose, approve, execute and dispute actions explicitly. Review immutable target, amount and reason before any approval, and provide assigned operators the outcome. Commission shows the applied policy and calculation basis. Settlement shows pending batches, held lines and bank evidence. Keep all searches scoped, lists bounded, amounts exportable only for authorized roles, and exceptional contact access case-based.

On phones use a compact native disclosure for workspace navigation and filters, single-column details, and readable table labels on stacked rows. At tablet widths let summaries and workspace detail panels stack when necessary. Follow existing focus rings, touch sizes, labels and reduced-motion behavior. Use one main landmark, a heading on entry, named native forms, inline error plus error summary and a polite status region. Support keyboard and focus return after review dialogs. Allow progress changes without unsolicited focus movement. Keep any later sticky customer action from obscuring controls or focus when virtual keyboards, safe-area insets, zoom or long Nepali labels are present.

## Threat model and controls

Trust boundaries include browser-to-app, provider-to-ingress, app-to-provider API and statements, app-to-financial storage, supplier organization scope and role-separated finance operations.

| Threat or failure | Required controls |
| --- | --- |
| Forged status or callbacks | Independent authenticated server lookup and exact merchant, reference, environment, amount, currency and status checks. Validate signatures where specified, redact payloads, rate-limit ingress and use a fixed allowlist for outbound destinations. Acknowledgements and user claims enqueue work. |
| Price and scope manipulation | Strict input schemas, locked immutable acceptance and currency, server-only calculation, per-line policy snapshots and scoped composite keys. Show reviewed totals again after change. |
| Replay, repeated checkout or concurrent verification | Principal-scoped idempotency, stable provider and effect keys, payload digest conflict checks, one active attempt per obligation, independent receipt uniqueness and durable jobs. Keep stale observations from downgrading recognized funds. |
| Payment close to expiry, capacity loss or supplier ineligibility | Database-clock cutoffs, time-bounded evidence and locked fulfilment checks. Preserve actual cash and a refund/exception case. Release competing reservations only with reliable status evidence. |
| Cross-tenant or stale contact reads | Live ownership/organization, current assignment and role generations, exact-direction grant and verified net funding checks on every read, private no-store and audit. Revocation and denied requests must avoid leaking party identity. |
| Unauthorized refunds, payout change or settlement | Binding of request, maker and checker, step-up, scoped approvals, independently verified execution, caps and payout-account version. Conflicted staff are denied. |
| Financial mutation or evidence loss | Restrict role privileges and command surfaces, immutable journals and source events, balanced postings and compensation, protected external evidence, reconciliation alerts, privacy-preserving logs and backup/recovery tests. |

## End-to-end regression plan

The cases below are implementation exit criteria. Payments, bookings, provider callbacks and disclosure are proposed, so these cases have no executed application results in this phase.

| Layer | Test and expected result |
| --- | --- |
| Domain and persistence | Verify full, fixed advance, percentage advance and balance arithmetic including one-paisa differences, rounding boundaries, provider min/max and safe bounds. Reject invalid policy or combined sum, unapproved category, mixed owner, stale offer and cross-tenant allocation. Compare PostgreSQL stored snapshots, allocations and journals with exact expected results. |
| Existing normal entry | Start at traveller request submission and consent, scope anonymous supplier opportunity, publish an eligible version automatically, accept dated and conditional lines as owner and retain independent selection of a subset. Verify a revision, suspension or consent change prevents a new payable input. Verify agency RFQs and all 14 catalogue entry points stay separate. |
| Checkout and concurrency | Exercise single-line, combined multi-supplier and later balance journeys, double clicks, parallel tabs using overlapping sets and timeouts prior to and after an external response. Assert one active attempt per obligation and revalidation of changed totals. For partial combined service fulfilment, assert exact dispositions and a total preserving the provider receipt. |
| Payment verification and recovery | Simulate verified success, pending, unpaid failure, wrong amount and owner, unsupported status, tampered callback, duplicate deliveries, out-of-order observations and independent lookup or worker failure. Assert hints never confirm payment, duplicate notifications never duplicate postings, and separately verified excess cash is accounted for once. Test late success both inside and outside accepted commitments and restore forward after a crash at each commit boundary. |
| Fulfilment race | Cover expiry, schedule boundary in Nepal time, lost inventory, revised terms, cancelled supplier, revoked authority and conversion retry. Assert at most one booking and no oversell. Before eligible conversion, assert accepted and verified states are distinct from booking. Preserve receipt history when conversion fails. |
| Disclosure | In synthetic signed-out, other-customer, same organization without assignment, competing supplier, sibling unpaid service and stale-role sessions, open booking and contact endpoints directly and assert generic denial. Verify a claimed client payment state and duplicated observations cannot grant contact. Test exact directional access after approved payment and commitment, then withdrawal when booking, assignment, threshold or policy changes. Verify no PII in payment, list, cached, redirect or notification payloads. Test exceptional staff case scope, expiry, step-up and audit. |
| Refund, settlement and disputes | Rehearse pre-payment cancellation, customer and supplier cancellation, partial and full refund, prior refund/reversal, cancellation after contact access, unknown refund response and confirmed late refund. Exercise separation of duties, changed payout account, simultaneous settlement runs, settlement after an open dispute, return after payout and balanced adjustment. Assert exact customer and supplier amounts reconcile through statement reruns. |
| Browser and accessibility | Run each authorized role from its normal entry point and include direct URLs, reload, back/forward, empty states, invalid references, held and pending flows, request errors and session loss. Capture 1440 × 900 desktop, 768 × 1024 tablet and 390 × 844 touch, plus a 320 px overflow check. Test keyboard and touch, zoom, focus, names and live feedback, reduced motion and accessible status. Use axe plus manual checks. Compare the designs with approved same-role evidence before rollout. |
| Deployment and audit | Rehearse fresh and upgraded databases, restricted grants, provider sandbox contract tests, statement and bank reconciliation, alert routing, outbox restart and restore. Measure private route query counts and check that existing Phase 5UX.8 behavior, authorization and cache isolation retain their baseline. |

[Current phase verification](164_PHASE_5C4_COMMERCIAL_READINESS.md) · [Data and ledger](166_PHASE_5C4_DATA_AND_LEDGER.md)
