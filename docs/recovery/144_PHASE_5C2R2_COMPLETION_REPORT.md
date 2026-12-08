# Phase 5C.2R.2 automatic anonymous publication and quotation management

**Scope** · Owner-authorized isolated demo and test fixtures. Automatic publication is enabled by default on the persistent loopback demo for Transport and Bus Rentals. Private bids and internal quotation management cover the 14 canonical categories.

## Implemented contract

| Submission outcome | Committed result | Customer visibility |
| --- | --- | --- |
| Valid and publishable | Immutable source revision, captured submission authority, first system event, independent anonymous alias and immutable customer projection commit together. | Available to the verified request owner on the next navigation or reload. |
| Invalid | Scope and commercial fields are checked at review and again at submit. The saved draft remains available for correction or a fresh review. | No new offer. |
| Internally valid and unsuitable for disclosure | The immutable version and a bounded held decision commit together. Staff inspect the source inside the quotation workspace. | The held version and its terms are private. Any previous offer version immediately stops being current. |
| Transaction failure | The transaction rolls back its source revision, event, projection and draft transition. A retry for the same draft edit version is safe. | The customer sees the last committed state. |

The submit path reuses the existing request and opportunity locks, consent, exact service line, organization and quotation composer. The pre-submit review remains the supplier’s action. Public terms are regenerated from the approved structured fields and exact permissible phrases. A version with unapproved pickup instructions, charge descriptions, inclusion or exclusion text, flexible availability text, inconsistent seats or conflicting capacity is held. Category-disabled submissions are private with a bounded internal reason. The public offer includes an independent reference, category, approved localities, service features, dates or availability, quantity and price basis, NPR total, inclusions and exclusions, validity and cancellation information where available. Where the policy has no public cancellation clause, the detail page says so. Fixture pricing passes through without commission or markup. [Approved architecture](142_AUTOMATIC_ANONYMOUS_QUOTATION_ARCHITECTURE.md)

| Module | Responsibility |
| --- | --- |
| `src/server/quotations/quotations.ts` and `automatic-publication.ts` | Exact-version submission, provenance and atomic publication or exception routing. |
| `src/server/quotations/anonymous-terms.ts` | Shared allowlist and consistency evaluator for customer reads, trusted submissions and exception release. |
| `src/server/quotations/customer-comparison.ts` | Version-specific owner read and preference. It rechecks live consent, grant, current service line and supplier generations, policy eligibility, most recent decision, expiry, withdrawal and supersession. A saved preference gives no access to a stale version. |
| `src/server/quotations/oversight.ts` and `publication-actions.ts` | Staff-only read, preview, decisions and audit. The publication decision rechecks authorization under lock and takes an expected sequence. |
| `src/components/operations/quotation-oversight.tsx` | Search, filters, 12-row pagination, exact-version details, supplier/source terms, anonymous preview, history and capability-dependent actions. |
| `scripts/local-demo.mjs` and `local-demo-geography.mjs` | Apply migrations, preserve existing seed records and credentials, explicitly provision the verified fixture operator and enable the loopback workflow. |

## Staff access and audit

| Capability | Effect |
| --- | --- |
| Internal read | Read submitted versions, internal terms, supplier organization, preview and publication history through **Quotation management**. The query excludes the actor’s own requests and supplier membership conflicts. |
| Exception decision | Hold a current publication, reject a held submission with a bounded reason, or release an eligible held version through the same policy. Release requires the original submitter’s live account and membership generations and a current consented grant. Existing projections remain immutable. |
| Suspension | Remove customer visibility for the exact current published version, with a bounded reason. The v1 authorized historical publication can also be suspended. Suspension cannot be reversed on that version. |

The capabilities are independently recorded and tied to a verified active account generation. Internal read is needed for each mutation. Generic platform administration and a legacy reviewer assignment grant no access to the new workspace. Decision events and privileged detail reads are recorded. Actor IDs and system provenance stay internal. Supplier workspaces remain scoped by organization and live grant. Customer results carry no supplier identifier, address, contact information, source ID or internal publication reason. Supplier views carry no competing bids, customer contact, budget or saved preferences.

## Migration, compatibility and operational recovery

Migration 018 adds the nullable submission account and membership generations to immutable revisions and binds the decision ledger and projection to the exact quotation version and service line. `quotation_publication_event` enforces bounded decision states, system/staff provenance, line scope and ordered transitions. The v2 projection references its qualifying publication decision and matching submission generations. The v1 projection retains its historical reviewer-event relation and published price and terms. The runtime role has only the required read and insert paths for the new ledger, and has no ability to mutate grants of staff capabilities or update customer projection terms.

The protected rehearsal ran before migration on the actual demo. Restoring the private dump and applying 018 preserved row fingerprints across 23 historical tables and preserved offer, grant and preference scope. New decision and capability tables were empty immediately after migration. The persistent demo upgrade then matched those historical row fingerprints and both credential/settings fingerprints. Historical authorized publications remain eligible under their original contract. Old unpublished versions receive no automatic retroactive publication. A new supplier submission receives the active policy. The gate can be switched off using `GHUMIOO_AUTO_QUOTATION_FIXTURES=false` to stop automatic publication and customer display of v2 offers, while keeping their saved records and decisions. The compatibility path cannot manually publish a version captured by the automatic policy. This migration is forward-only.

## Hotels & Stays readiness

The existing private composer, specific stay location, eligibility, notification, quotation and exact-source authorization can be reused. Before enabling customer projection, approve a separate public contract for room type, quantity, room and guest occupancy, room-night arithmetic, meal plans, Nepal-local check-in and check-out including day boundaries, approved amenities, taxes or extras, flexible availability and cancellation rules. Define whether nightly rates may vary and whether charges apply per room, per night or per stay. Validate traveller and child occupancy against room capacity and require commercial totals to reconcile. Approve coarse locality labels and rules for suppressing property names, contact, links, exact addresses, precise coordinates, branded phrases and identifiable descriptions or combinations of amenities.

Use a room-night projection policy with its own test fixtures and explicit enablement. Exercise a clean, held and revised hotel bid with the same staff and traveller roles. Production deployment, payment, contact access, reservations, settlement and legally binding acceptance require separate decisions. The recommended next isolated publication checkpoint is the Hotels & Stays policy and fixture approval. Exact-version offer acceptance and later payment and disclosure policies retain their separate roadmap stages. [Roadmap and release criteria](143_AUTOMATIC_ANONYMOUS_QUOTATION_PLAN.md)

## Verification

| Check | Result |
| --- | --- |
| ESLint, TypeScript and production Webpack build | Passed. |
| Unit tests | 192 passed. |
| PostgreSQL integration | 58 passed. The automatic publication case includes invalid drafts, injected transaction failure, concurrent submission and decisions, a mismatched service-line FK, runtime privileges, read and action permissions, supplier isolation, held and superseded versions, expiry, consent and account generation changes, and suspension. |
| Foundation Chromium | 17 passed. The account, supplier onboarding, touch and legacy quotation journeys were included. |
| Storefront Chromium | 146 passed on the final production build. The run logged the existing public session fallback while serving anonymous storefront pages. |
| Persistent demo Chromium | Four passing scenarios on port 3105. Transport matched and notified the supplier, published on submit, supported a saved preference, published a clean revision and then hid all Transport offers after a held version. Staff could inspect the held terms and previous versions. Bus Rentals matched, notified, published and saved a preference. The fourth scenario re-opened the Bus offer and preference and the held Transport submission after restarting the app and PostgreSQL. |
| Privacy and caching | Authenticated HTML, RSC, the actual preference action response, supplier notification and quotation responses, and inaccessible internal and superseded URLs were checked for protected values and cache behavior. Demo application logs had zero matches for the scanned synthetic identity, contact, credential, internal submission, budget and held-term markers. |
| Responsive and accessibility | Twenty screenshots and twenty scans with zero axe violations at 1440 × 900, 1280 × 800, 768 × 1024, 390 × 844 and 320 × 568. Browser tests exercised keyboard activation, touch controls and horizontal overflow. The existing mobile supplier menu emitted a development hydration warning when opened before hydration. It remained usable in the completed touch journey. |

[Responsive captures](phase-5c2r2-evidence/README.md) · [Owner walkthrough](145_PHASE_5C2R2_OWNER_TESTING.md)
