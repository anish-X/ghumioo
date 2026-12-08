# Phase 5C.1R anonymous bidding and privacy foundation

**Status** · Implemented and verified in local synthetic and fixture environments · 7 December 2026, Nepal time.

The owner approved a Transport and Bus Rentals pilot with explicit Ghumioo review, structured anonymous service terms and fixture-only pass-through pricing. The checkpoint extends the existing request, grant and quotation foundation. The original bilateral messaging checkpoint remains superseded.

## Architecture and publication contract

```mermaid
flowchart LR
  R[Current submitted service line and consent] --> G[Live scoped supplier grant]
  G --> B[Private immutable supplier bid version]
  B --> A[Assigned reviewer checks policy and terms]
  A --> H[Hold or reject recorded privately]
  A --> P[Immutable customer offer version]
  P --> C[Authorized anonymous customer comparison]
  C --> S[Private exact version preference]
  P --> U[Permanent unpublication event for that version]
```

| Record | Scope and behavior |
|---|---|
| Supplier grant | Exact supplier organization, request revision, category line and consent, with the requesting account's authorization generation. Verification loss or suspension advances the generation and closes earlier grants permanently. Reinstate the account and submit a new revision with fresh consent to start matching again. |
| Private source bid | The existing supplier draft/review/submit/withdraw model still stores immutable supplier versions, exact quantity, terms and integer NPR. Suppliers can quote in all canonical categories. Only Transport and Bus Rentals can enter the customer-visible publication pilot. |
| Fixture reviewer | An explicit maintenance assignment binds a verified staff account and authorization generation to the exact request revision and pilot line. An assigned reviewer can inspect an anonymous preview, hold, reject, publish or unpublish. Platform administration alone grants no review access. The supplier organization and request owner cannot review their own scope. |
| Review decision | Append-only publish, hold or reject against the exact submitted version. A separate terminal unpublish decision suppresses an already published version. The reviewed record does not include private conversations or free-form notes. Identifying or unsupported terms block publication for the whole version. A new supplier version can enter review. |
| Published offer | Independently generated, request-scoped anonymous reference, internally mapped to the immutable supplier version and exact line with composite foreign keys. Terms, publication policy and expiry are immutable. Store supplier payable and customer payable separately. The pilot database checks their equality and retains integer NPR minor units. Explicit release creates a planning offer only. |
| Customer preference | One append-only decision chain per exact line with an optimistic change number. A preference uses the anonymous reference and publication version. A draft leaves an active published offer in place. Submitting a new bid version immediately makes the old version unavailable, even while the next version awaits review. Publication of the next version still requires the customer to review and explicitly save it. |

Publication uses canonical location labels and vehicle types, structured capacity and route scope, validated dates or approved flexible-date conditions, price and quantity, driver/fuel, allowlisted inclusions, exclusions and service conditions. Free-form clauses, exact addresses, unique identifiers, external links, attachments and branded material are excluded. If a material term cannot be safely represented, the whole version stays private. The pilot treats unsupported category bids as private bids with their normal supplier lifecycle. There is no customer price construction outside the fixture pass-through gate. [Publication service](../../src/server/quotations/publication.ts) · [Allowed terms and validation](../../src/server/quotations/anonymous-terms.ts) · [Customer projection](../../src/server/quotations/customer-comparison.ts)

## Migration and compatibility

[Migration 012](../../db/migrations/012_anonymous_offers.sql) adds an authorization stamp, separate fixture reviewer capability, offer and version tables, review decisions and the customer preference ledger. [Migration 013](../../db/migrations/013_close_unproven_legacy_grants.sql) closes legacy grants when an account update after issuance makes their pre-generation provenance uncertain. Migrations 001–011 stay historical. The existing quote, request and selection records are preserved. The runtime role can read the legacy preference ledger for owner-scoped reconciliation. It cannot modify that ledger or read or write the bilateral conversation, entries or cursors. The former bilateral flag always resolves to disabled. [Runtime privileges](../../db/runtime-grants.sql) · [Retired service gate](../../src/server/negotiations/policy.ts)

Legacy grants can carry forward only when the current owner is active, verified and the account update time supports uninterrupted authorization. Unproven grants remain historical. New grants get their generation under a live owner lock. Legacy bids remain private pending current scope, review and policy checks. An existing preference appears selected only when the exact source revision and authorization generations reconcile to a current, approved anonymous publication. A legacy match can be read without modifying historical rows. Unreconciled and changed selections display private review-required or expired feedback and are excluded from the estimate.

Each demo migration was rehearsed on a private PostgreSQL copy before a migration-only upgrade of the persistent demo. Eleven historical table counts and protected fingerprints matched, excluding the new grant-generation compatibility field. Credential and settings fingerprints matched across both upgrades. Before the first browser attempt, reconciliation covered 20 users, 20 account records, six organizations and memberships, 18 requests, 99 request revisions, 46 grants, 31 quotation headers, 36 quotation versions, 55 legacy preferences and zero transcript entries. Before 013, the demo also contained disposable data from verification attempts. The copies and fingerprints stayed in private temporary directories. Runtime SQL privilege probes confirmed no legacy transcript read/write, cursor mutation or legacy preference insert.

A rolled-back rehearsal transaction confirmed that 013 closes an ambiguous pre-cutover grant and preserves a post-cutover grant for an account with the same later profile timestamp.

Recovery keeps migration history and immutable records in place. If the pilot must close, disable synthetic demo/fixture access or revoke explicit reviewer assignments. Use a forward correction for publication or projection problems. Never use the old identity-bearing comparison as a fallback.

## Privacy and authorization verification

| Finding from Phase 5C.0R | Checkpoint control and evidence |
|---|---|
| P1 named supplier and P2 internal ID / commercial projection | The customer comparison, request summary and detail consume the independent offer DTO. Customer-side identifiers are generated separately. No source bid ID, supplier trading name, supplier contact, raw bid object, reviewer or private pricing fields leave this projection. An old raw bid URL fails closed. An owner can recover a recognized stale anonymous route through a generic status page. |
| P3 requester authorization outlives their account | Supplier list, detail and quotation commands validate the current owner and original generation, exact revision/line and consent. Mutations lock current organization, request, owner/grant and quotation rows as applicable, and refresh authorization after locks. Fixture tests cover verification loss, suspension, reinstatement, replacement, cancellation and withdrawn consent. |
| P4 bilateral messaging | The old flag cannot open the service. Runtime transcript, conversation and cursor grants are revoked, including historical column-level grants. A fixture regression calls each retired entry point and probes runtime privileges. |
| P5 platform role and private reviewer access | Reviewer assignment is independent of platform administration, scoped to exact request revision and pilot service. New reviewer, publish and preference command paths check both actor and scope. Source IDs appear in the restricted reviewer route only. Tests check direct references from non-reviewer, platform admin and unrelated customer/supplier contexts. |
| P6 material facts and location leakage | Customer terms use exact allowlisted values and canonical service area labels. Unsupported text stops the whole version from being published. Verification includes contact-looking text, unknown fields, contradictory service facts, draft / review states and payload inspection. |

Private routes use the existing `private, no-store` response policy. Customer and supplier browser verification checks rendered HTML and hydration data, direct RSC responses, hrefs and labels, authenticated action responses, cross-tenant denial and expiry or supersession paths. Domain logs use fixed error messages. Audit records carry only scoped internal metadata. Cached content already seen by an authorized actor cannot be recalled. [Owner test procedure](137_PHASE_5C1R_DEMO_OWNER_TESTING.md)

## Verification results

| Check | Newly executed result |
|---|---|
| ESLint, TypeScript and production build | ESLint and TypeScript passed. The final Next.js Webpack production build passed with all 14 canonical category landings. The route manifest contains no messaging route. |
| Vitest unit | 154 cases passed across 14 files. New cases cover the isolated gate, supported structured terms, price math and holding contradictory or unsupported terms. |
| PostgreSQL integration | 51 cases passed across seven files on migrations 012 and 013. Coverage includes runtime permissions, concurrent review and preference writes, source revision while review waits on a lock, legacy reconciliation, scope, expiry, supplier suspension and customer verification loss or suspension. The historical bilateral and named comparison assertions are superseded by privacy and retirement tests. |
| Foundation browser | All 17 Chromium cases passed, covering account recovery, onboarding, consent and revocation, supplier quotation and request lifecycle workflows. |
| Storefront browser | All 146 Chromium cases passed. The standalone public server logged its existing local session and mail configuration messages. |
| Persistent demo | Both the anonymous publication journey and existing local email verification passed. A fresh-browser check after stopping and restarting the app and PostgreSQL also passed. The selected anonymous revision persisted, the unpublished offer remained absent and a different traveller received no private offer terms. |
| Visual and accessibility | 50 final PNG captures across 10 states and five viewports. All 50 axe scans reported zero violations. Checked keyboard, emulated touch, loading and stale recovery. [Browser evidence](phase-5c1r-evidence/README.md) |

The first integration run caught a fixture review queue permission regression and an Origin-test error. Both were corrected and the full suite rerun. Earlier demo runs encountered transient development-server streaming or navigation errors during captures. Final captures use separate authenticated contexts and the completed journey ran through the standard demo. Review of the local demo log found no generated fixture email addresses, credentials or private-term markers in the inspected output. Dev diagnostics can show route references in the restricted local log.

## Boundaries and 5C.2R readiness

- Pilot pricing is fixture-only and does not define a production financial rule. Material terms beyond the mobility allowlist require a new owner policy. The current category-line key preserves the existing one-line-per-category request shape. Repeated categories require explicit service-line identities before geographic fan-out.
- Reviewer operations are an isolated queue and exact version review, without generalized case management or external delivery. The local cluster and SMTP sink are the supported verification environment.
- The shared fixture runtime still reads bid records for the authorized supplier and reviewer flows. The scope and output checks live in server services. Independent production roles and physical-device or screen-reader verification remain later work. At 320 px the shared account header clips the search label, while the pilot panels and controls fit the viewport.
- Keep future 5C.2R behind separate owner authorization. It depends on geographic data and consent, approved category anchors and outside-radius policy, notification eligibility and controlled dispatch. Reuse the generation-bound grants and anonymous projections after those decisions. Production payment, booking, direct counterpart communications and identity disclosure remain separate.
