# Custom Travel Quotes customer experience and acceptance readiness

Phase 5C.3R adds per-service schedule overrides and exact-version review and acceptance in the isolated demo. This document records the previous shared-schedule milestone. [Current customer experience](156_PHASE_5C3R_CUSTOMER_EXPERIENCE_AND_PAYMENT_READINESS.md)

## Customer experience

The homepage has a single **Get custom travel quotes** section. Four similarly styled entry cards and tailored banners link to the existing wizard with the category preselected. The category routes retain their separate catalogue search and detail interactions. The quotation landing explains request, supplier response, anonymous comparison and the future verified-payment step.

| Step | Customer task |
| --- | --- |
| Services | Select one or more eligible categories and see the current selection. |
| Requirements | Open each service to set its matching locality, quantity, relevant preferences and optional notes. Transport and buses can include stops. |
| Trip details | Confirm trip dates or flexibility, adults and children, optional context and private budget. A known service location can fill the primary destination. |
| Review and submit | Confirm the plain-language summary and understand what providers will see. Submit, then separately choose whether to share the exact request revision. |

The first fixture uses one shared trip date window and party count. It does not yet schedule different dates, times or participant groups for each service. The verified single-stay hotel and single-tour contracts use this shared window. Service context and private notes stay in the customer's request. The separate supplier projection shares only authorized data. A tour's participant count follows the trip party. Child-specific counts remain private on the customer side of tour matching and are used to validate eligibility.

The dashboard shows the request, summary and independent service progress. Published offers contribute actual counts, lowest current totals and a recent publication timestamp. The dashboard distinguishes location clarification, provider notification, current offers and unavailable offers without showing held bids or supplier identity. Customers can revise their request, withdraw sharing or cancel. Anonymous comparison keeps each service separate and sorts by total price. An offer detail uses the approved category projection and displays availability, material terms, itemized pricing and cancellation. **Shortlist offer** saves a private preference and asks for review when the version changes.

## Readiness for a separate acceptance checkpoint

The existing request owner, exact service line, opaque offer reference, immutable version, deadline and current authorization are usable anchors for a future binding selection. Define explicit acceptance separately from the private shortlist. The future operation needs transactional checks for latest version, expiry, conditional availability or reconfirmation, live party and supplier access, cancellation terms and idempotency. Existing shortlist records do not create reservations or payment obligations.

Payment and authorized contact access require an approved commercial state model. Define advance and full-payment rules, permitted payment methods, independently verified evidence and exact offer/service-line allocation, reconciliation, expiry, refunds, disputes and directional data access. Direct communication is appropriate after authorized disclosure. No acceptance or payment action is enabled in this phase.

[Category and tour contract](150_CONSUMER_QUOTATION_SCOPE_AND_TOURS.md) · [Owner walkthrough](153_PHASE_5C2R4_OWNER_TESTING.md)
