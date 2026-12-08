# Customer experience and payment readiness

## Customer and supplier experience

- **Requirements** groups dates and participants with each service. Travellers can keep the trip defaults and override only the facts that differ. The submitted review shows the resulting service scope and consent still follows submission.
- **Compare anonymous offers** keeps its price ordering and private shortlist. A current offer detail shows **Choose this offer** with its availability consequence and leads to **Review your trip**.
- **Review your trip** shows service-by-service dates, participants, quantity, version, relevant terms, itemized charges, validity and exact NPR totals. Travellers can choose a subset. A dated offer can be accepted after explicit confirmation. Conditional offers show the date proposal and supplier response. Unavailable choices link back to current offers.
- **Accepted selections** keeps the record of what was accepted. A current accepted service explains that payment is unavailable. Replacement requires cancellation or a scope change that closes the old choice. The request dashboard shows current progress and links to the review.
- **Supplier notifications** adds in-app availability requests for explicit date proposals. The supplier uses its own exact quotation to confirm dates and terms, decline or require a new version.
- **Offer selection oversight** shows authorized staff the request, precise source, dates, decision state and itemized terms.

The customer layout uses the existing account shell, border panels, orange primary actions and compact mobile navigation. Long commercial details expand within each service card. The UI keeps checkout and booking claims out of the selection action.

## Future payment handoff

The internal trusted payable input is keyed to the current accepted fixture record. Its amount is the full accepted service total in integer NPR minor units. The payment module will need to lock the same active acceptance and determine the approved required amount. It should verify idempotency, currency, latest version, expiry, supplier authority, confirmation and service scope at initiation and again before recognizing settlement or authorizing disclosure. Combined payment will need a separate record and exact allocations per accepted service line. An expired, cancelled, replaced or unavailable selection must stop that input from becoming actionable. Authentication and the acceptance record grant no counterpart contact access.

## Owner decisions for the payment checkpoint

| Decision | What the owner needs to settle |
| --- | --- |
| Required payment | Define when each category requires full payment or an advance and whether category or supplier policy can vary it. |
| Allocation | Specify which amounts apply to each service, rounding in NPR minor units, and how to handle partial success in a combined payment. |
| Expiry and availability | Set a payment window that respects offer expiry. Decide what happens if availability or eligibility ends while payment is in progress. |
| Cancellation and refunds | Approve service cancellation rules, the effect of an advance, customer notices, refund eligibility and amounts, and the treatment of unresolved mobility cancellation terms. |
| Independent verification | Specify acceptable evidence, who can independently verify payments, and how refunds or disputed payments affect eligibility. |
| Contact disclosure | Define minimum fields and direction for each party, audit history, timing, revocation and support access. |

This checkpoint contains neither commercial payment authority nor real inventory reservation. The local acceptance contract exists to verify exact terms and readiness ahead of separate approval.

[Acceptance architecture](155_PHASE_5C3R_ACCEPTANCE_ARCHITECTURE.md) · [Phase verification](157_PHASE_5C3R_COMPLETION_REPORT.md)
