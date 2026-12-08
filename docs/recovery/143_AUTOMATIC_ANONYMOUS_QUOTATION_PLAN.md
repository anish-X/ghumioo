# Corrective implementation plan for automatic anonymous quotation publication

Phase 5C.2R.4 supersedes the original category rollout sequence below. Consumer quotation scope is closed to the four categories in the [current contract](150_CONSUMER_QUOTATION_SCOPE_AND_TOURS.md). [Acceptance and payment readiness](151_CONSUMER_QUOTATION_EXPERIENCE.md#readiness-for-a-separate-acceptance-checkpoint) records the next proposed checkpoint.

**Approved Phase 5C.2R.2 plan** · Automatic anonymous publication and exception oversight. The local implementation and its verification are recorded in the [checkpoint report](144_PHASE_5C2R2_COMPLETION_REPORT.md).

The primary acceptance journey is consented matching → supplier submits a valid quotation → Ghumioo sees the internal version → traveller immediately sees its anonymous version and can save a private preference. Run it through the normal local demo with independent traveller, supplier and staff accounts. Use the current category-specific matching and notification pipeline. [Architecture, data and authorization contract](142_AUTOMATIC_ANONYMOUS_QUOTATION_ARCHITECTURE.md)

## Scope and sequence

| Step | Deliverable and affected modules | Exit condition |
| --- | --- | --- |
| 1. Establish the contract | Define deterministic outcomes and policy versions in the quotation domain. Reuse the existing Transport and Bus Rentals public terms as the first fixtures. Generate trusted public labels from approved values. Document validation, required commercial fields, identity exclusions and permitted correction reasons for each enabled category. | Clean routine examples pass, and missing, inconsistent, suspicious or identifying examples produce explicit draft errors or bounded exception reasons. |
| 2. Extend storage additively | Add exact-version submission authority and typed publication decision provenance. Preserve the existing immutable revisions, historical reviewer events and anonymous aliases. Keep runtime write permissions limited to required fields. | Migration rehearsal reconciles counts and protected records. Constraints reject cross-line, wrong-version and incompatible provenance combinations. |
| 3. Publish on submit | Extend `src/server/quotations/quotations.ts` and share the server-only projection evaluator with the exception actions. Commit the decision and safe offer with the clean submission. Persist held versions and their queue state in the same transaction. Use an explicit system principal, the existing quote lock and source edit-version idempotency. | A clean submit has no later publish action. Retry, concurrent submission, transient write failure and supersession preserve exactly one valid result per source version. |
| 4. Add authorized oversight | Adapt `src/server/quotations/publication.ts`, `publication-actions.ts` and the existing operations quotation routes into a paginated internal queue and exact-version details. Cover all submitted categories for staff, even if their public projections remain disabled. Add independent internal read, exception decision and suspend visibility permissions. Use the existing operations and form primitives. Move request-by-request fixture assignment out of routine use. | A properly authorized staff account can find any in-scope internal submission through normal navigation. A generic platform admin, traveller or unrelated supplier cannot use those endpoints. Routine acceptance needs no terminal reviewer command. |
| 5. Preserve and exercise customer and supplier views | Extend compatible policy reads and status copy in `customer-comparison.ts`, `customer-actions.ts`, offer detail and comparison pages, the supplier quotation history and request matching progress. Include correction or pending states only for the intended audience. | Customer comparison shows the latest safe anonymous projection immediately after successful submit. Prior URLs and preferences fail closed on lifecycle changes. Suppliers see the state of their own submissions. |
| 6. Roll out category policies | First enable current Transport and Bus Rentals fixtures behind a dedicated local gate. Propose Hotels & Stays as the next isolated category after room-night pricing and its identity-safe disclosure policy pass acceptance. Enable remaining categories in groups only after each has a validated projection and fixture coverage. | Each enabled category follows the same automatic route for valid submissions. Publication availability remains explicit while a category contract is being prepared. |

### Category contract rollout

| Proposed group | Additional work before enablement |
| --- | --- |
| Transport and Bus Rentals | Reuse and verify vehicle class, seats, route, driver, fuel, price basis, charges and conditional availability. Convert approved material phrases into structured choices where practical. |
| Hotels & Stays | Define room type, occupancy, board, nights, room-night price and taxes or fees, check-in/out, availability and cancellation. Use approved area labels and prevent property identifiers or unique identifying descriptions. |
| Self-drive Cars and Bike & Scooter Rentals | Cover pickup and return, rental duration, vehicle class, eligibility, deposits, insurance and usage limits. |
| Tours & Experiences, Adventure and Wildlife | Cover safe meeting region, session, capacity, guide and inclusions, qualifications, restrictions and weather/cancellation conditions. |
| Attraction, Club, Mela and Event Tickets | Define safe venue area, ticket class, admission or session windows, authority, included access and material restrictions. |
| Swimming Pools and Spa & Wellness | Define admission or treatment duration, capacity or session, inclusions, cancellation rules and price basis. |

The first checkpoint ends at anonymous comparison and private preferences. Booking confirmation, a commercial acceptance button, customer payment, verified payment allocation, contact disclosure, staff-to-party messaging and direct chat are outside its implementation scope.

## Migration, rollout and recovery

- Rehearse an additive migration against a protected copy of the persistent demo after migration 017. Check existing requests, service lines, grants, bids, anonymous aliases and versions, review events, preferences and runtime privileges. Reconcile credentials and protected history before upgrading.
- Apply automatic decisions to new submitted versions in explicitly enabled cohorts. Preserve existing approved manual publications subject to the live policy and scope that created them. Route existing unpublished versions through a separately approved reconciliation or require a new supplier submission, especially where submission-time authority cannot be proven. Never bulk-copy raw historical quotations into customer output.
- Begin with local fixtures and a policy-specific flag. A shadow evaluator may record outcomes without publishing during testing. On enablement, clean submissions publish automatically. Disablement pauses new automatic publication and can suspend affected projections by policy. The private source history, published identity-free snapshots and audit records remain available under their own rules. A rollback must never expose raw source data or treat old consent as new authorization.
- Keep payment and contact feature gates closed throughout. Production enablement requires independent consent, retention, access-governance, category and release decisions.

## Verification and acceptance

| Surface | Required evidence |
| --- | --- |
| Projection and public rendering | Unit and DOM tests for exact terms, quantity, date or conditional availability, price basis, fees and totals. Test direct identity, links and contact patterns, misleading omissions and difficult regional text. Assert that uncontrolled source fields stay confined to authorized internal views. |
| Database and races | Verify unique publication/idempotency, exact service-line foreign keys, actor provenance, retry, transactional failure, supersession, expiry, withdrawal, consent and eligibility loss, suspension/reinstatement, and release/unpublish races. A held latest version never resurrects an earlier offer. |
| Permissions and privacy | Test distinct authorized and unauthorized staff, conflicted staff, cross-tenant suppliers, other travellers, inaccessible old URLs and forged IDs. Inspect HTML, RSC, action responses, URLs, logs, caches, notifications, exports and runtime grants for prohibited data. |
| Browser journey | Starting with the ordinary demo login, submit one clean and one held quotation. Verify clean visibility and private preference without reviewer setup, internal staff oversight and exception controls, and neutral supplier/customer views. Exercise keyboard and touch, empty/retry/stale cases, mobile and desktop layouts, and persisted state after a restart. |
| Regression | Run TypeScript, lint, production build, unit, PostgreSQL, foundation and storefront Chromium suites. Exercise category-specific matching and verified branches, supplier delivery, legacy privacy and untouched catalogue and agency boundaries. |

## Roadmap after this checkpoint

1. **Automatic anonymous publication and scoped oversight.** Implement the corrective checkpoint and extend public category policies as separately approved. Reuse the platform workspace and live authorization foundation.
2. **Exact offer acceptance.** Record a deliberate acceptance of one current offer version per service line. Preserve accepted terms and define availability, expiry and any category-specific reconfirmation or reservation requirement.
3. **Payment policy and verification.** Approve advance versus full amount, currencies and method, independent evidence and allocation, cancellation/refund and disputes before implementing payment. Record the payment state independently from booking and consent.
4. **Authorized contact disclosure.** Approve the minimal fields, who can receive them in each direction, recipient delegation, retention and reversal behavior. Grant access only after exact-line verified payment and authorization. The matched parties can then coordinate directly.
5. **Fulfilment, support and disputes.** Define service confirmation, incident handling, finance reconciliation, cancellations/refunds and settlement with separate permissions. Add optional communication features only if separately needed and approved.

The historical Phase 5C.0R roadmap sequenced mandatory intermediary channels and managed negotiation ahead of finalization. The corrected dependencies put automatic publication before acceptance and payment, and verified payment before authorized contact access. The approved Phase 5C.2R.2 fixture policies cover Transport and Bus Rentals. Hotels & Stays is the next proposed publication policy. Exact offer acceptance and payment and disclosure policies remain separate decisions.
