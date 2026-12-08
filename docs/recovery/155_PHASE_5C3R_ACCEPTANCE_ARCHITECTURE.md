# Exact-version acceptance architecture

The local contract records the traveller’s explicit selection of terms for possible future payment. A shortlist remains private, non-binding and independent of notifications, acceptance and reservations. Customers choose at most one offer per service line and can proceed with any subset of services. They accept each ready service independently. There is no automatic booking confirmation.

## Lifecycle

```mermaid
stateDiagram-v2
    state "Private shortlist" as Shortlisted
    state "Chosen for review" as Chosen
    state "Waiting for provider" as Awaiting
    state "Ready for acceptance" as Ready
    state "Accepted for future payment" as Accepted
    state "Unavailable" as Unavailable
    [*] --> Chosen: Choose a current offer
    [*] --> Shortlisted: Save privately
    Chosen --> Awaiting: Propose exact dates
    Chosen --> Ready: Published fixed dates
    Awaiting --> Ready: Confirm exact dates and terms
    Awaiting --> Unavailable: Decline or revised terms required
    Ready --> Accepted: Confirm acceptance
    Chosen --> Closed: Remove or current scope ends
    Awaiting --> Closed: Remove or current scope ends
    Ready --> Closed: Remove or current scope ends
    Accepted --> Closed: Cancel, expire, supersede or lose eligibility
```

Closed rows retain their original terms and acceptance timestamp. Choosing a competing offer requires removing the previous choice or explicitly cancelling the accepted selection. A declined offer or a request for new terms needs a new source version before it can be chosen again. The view recalculates active status from the live exact offer, latest version, request and consent, eligibility, cutoff and supplier confirmation authority. The previous version never regains eligibility merely because its replacement becomes unavailable.

## Availability contract

A current published offer with adequate dated scope can go directly to acceptance. For a conditional offer, the traveller enters a future date or date range covering the full quoted service duration. The portal sends the selected provider an in-app availability request and gives it the exact safe dates and quotation version. A provider confirms the exact terms, declines, or asks for a new version. Responses have one durable decision per proposal. No identity, private notes, budgets, competitor data or shortlist changes enter that notification.

The provider cannot edit a proposal or its price. Material changes require a new supplier quotation version, safe publication, and fresh customer review and acceptance. Confirmation is a supplier attestation for the stated service, not an inventory hold.

## Data and authorization

| Record or surface | Scope and authority |
| --- | --- |
| Service schedule | Immutable with the exact request revision and line. The owner sets it. The scoped grant carries only authorized service facts. |
| Chosen offer | Owner, request revision, exact service line, anonymous offer ID/version, source ID/version and provider organization. PostgreSQL copies immutable public terms and integer money from the publication. A partial unique index enforces one open choice per line. |
| Availability proposal and response | Owner proposes once for a current conditional choice. Active authorized supplier owner or admin for the exact quotation can respond once. The response stores the actor and membership authority generations internally. |
| Fixture acceptance | One immutable row per choice. The database binds the dates to the published version or confirmed proposal. The chosen snapshot and composite foreign keys carry all agreed terms, price and provenance. |
| Customer review | Verified owner of the request. Safe anonymous terms and lifecycle only. No source, supplier organization or response actor identifiers are serialized to the customer. |
| Supplier portal | Active role in the exact supplier organization and live grant. Only proposals or acceptances associated with that supplier’s source quotation appear. |
| Acceptance oversight | Separate fixture staff capability and current authentication generation. Conflicted traveller and supplier records are filtered. Staff can see lifecycle and exact source details. A quotation management role alone cannot open this queue. |
| Future payment input | Internal server query rechecks the current exact offer and authorization and returns the acceptance ID, request/revision, service line, anonymous offer/version, dates, expiry, policy, NPR currency and integer service amount. |

Customer and supplier writes verify origin and live actor membership. The organization and request locks serialize changes with quote revisions, consent, and competing choices. Repeated equivalent choice and acceptance commands return the existing result. Immutable snapshot columns, response rows, and acceptance rows have no runtime write path for rewrites or deletion. Customer amounts sum existing integer service totals. The UI distinguishes a full selected total from a partial total.

[Service schedule contract](154_PHASE_5C3R_SERVICE_SCHEDULING.md) · [UX and payment decisions](156_PHASE_5C3R_CUSTOMER_EXPERIENCE_AND_PAYMENT_READINESS.md)
