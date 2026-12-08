# Phase 5B.3 readiness and implementation plan

Migration 009 indexes quotations by exact request UUID, submitted revision and service line. Each submitted snapshot contains quantity and structured service details, inclusions and exclusions, precise NPR components and total, conditional or dated availability, terms and an exact validity timestamp. The version and append-only withdrawal event identify the latest eligible offer and its historical state. Approval provenance is available through the durable grant. [Data model](108_PHASE_5B2_QUOTATION_DATA_AND_CATEGORY_CONTRACT.md)

## Proposed comparison contract

| Comparison field | Future projection |
|---|---|
| Offer identity | An opaque quotation ID and version scoped to one verified request owner and exact submitted revision. |
| Supplier | Approved display identity and verification disclosure, subject to the traveller-facing policy. |
| Scope | Canonical category, requested and offered quantity and unit, permitted service locations and structured offer details. |
| Price | Currency `NPR`, unit price, quantity, subtotal, additional charge amount and label, total in integer minor units. No claim of tax coverage until approved. |
| Terms | Plain-text inclusions, exclusions and fulfilment conditions, with an approved moderation and privacy policy. |
| Availability | Dated supplier confirmation or conditional availability with explicit reconfirmation requirements. |
| Validity and status | Nepal-local display of absolute validity, with effective submitted, expired, superseded, withdrawn or unavailable state under separately approved customer visibility rules. |

A future server-only owner read must resolve an active verified actor and select the request using both its ID and `customer_id`. Confirm the exact revision is current and submitted and has valid comparison/disclosure consent. Join by request ID, revision, service line and grant to obtain only that owner's submitted versions. Check current opportunity and supplier eligibility against the customer visibility policy, select the latest usable version per quote, and apply the strict comparison projection before rendering or returning JSON. Unauthorized actors and guessed or stale IDs should receive the same generic unavailable result. Private drafts, internal actor IDs, commercial review reasons and sensitive supplier information remain internal.

## Implementation sequence after approval

1. Approve customer offer visibility, supplier identity disclosure, redaction and retention, including treatment of withdrawn, expired and invalidated offers.
2. Implement and test a read-only owner service, grouping comparable offers by exact service line. Exercise multi-category requests, no results, expiry, replaced revisions and cross-tenant access in isolated data.
3. Add private comparison and offer detail in the existing `/account/travel-requests/[requestId]` journey. Verify keyboard and touch access, responsive comparisons, no-store responses and readable price units and conditions.
4. Keep negotiation, acceptance, quotation locking for booking, inventory revalidation, settlement and payments in separately approved work. A future acceptance must bind exact versions and full service scope, recheck expiry and availability, and use an idempotent conversion.

Phase 5B.2 supplies the persistence and supplier authorization foundation. Phase 5B.3 remains pending authorization and the decisions above.
