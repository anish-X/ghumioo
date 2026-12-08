# Phase 5B recovery and verification

[Owner quick start](116_PHASE_5B_OWNER_QUICK_START.md) · [Operations and matching](119_PHASE_5B_OPERATIONS_RECOVERY.md) · [Supplier portal](118_PHASE_5B_SUPPLIER_PORTAL.md) · [Customer visibility policy](PHASE_5B3_CUSTOMER_COMPARISON.md)

## Root-cause matrix

The regular development instance identified on 5 December 2026 was the Next.js process for this checkout at `http://localhost:3000`. Its sign-in response was HTTP 200. PostgreSQL at port 55432 used the restricted development runtime role with migrations 001–009 applied. SMTP at port 1025 and the mailbox at port 8025 were reachable. The development database had verified platform access records, zero approved supplier applications, zero submitted requests, zero current consents and zero live grants. Investigation used configuration flags, HTTP readiness and aggregate counts. The owner's private browser session was outside that inspection.

| Problem | Reproduction | Root cause | Affected files | Fix | Verification |
| --- | --- | --- | --- | --- | --- |
| Matching is inaccessible in ordinary development | Open the port 3000 app backed by `ghumioo_dev` | `AUTH_LOCAL_TEST_MODE` and `OPPORTUNITY_ISOLATED_TEST_ENABLED` are unset. The former boundary also required loopback origin and SMTP and a loopback database ending in `_test`. Both intake flags were unset. | `src/server/database/environment-config.ts`, `src/server/opportunities/policy.ts`, `tests/support/foundation.ts` | Add a separate validated, persistent owner demo with intake enabled within its own boundary. | Unit boundary checks, listener checks and ordinary demo sign-in and request submission. |
| Matching has no eligible supplier to reveal | Check submitted revisions and approved structured supplier profiles on the development database | The regular database had no submitted requests or approved supplier applications. A development organization provisioned without an approved service profile has no matching scope. | `src/server/opportunities/matching.ts`, `scripts/local-demo-seed.mjs` | Provision reviewed category profiles for disposable suppliers. Create requests, consent and grants using the app. | Three independent hotel businesses and transport matched to their exact fixed-date service lines. |
| Screenshots show different quotation actions | Compare archived fixture captures with the regular-development gate and a current supplier grant | The archived before-and-after pair spans matching-only and quotation states. The quotation route also requires the exact tenant, permitted recipient role and a live grant, current consent and supplier eligibility. The old opportunities page used an empty list for the disabled gate. The cause of any individual older screenshot without its originating session is unavailable. | `src/server/opportunities/supplier.ts`, `src/server/quotations/authorization.ts`, supplier opportunity routes | Show an explicit unavailable state and add authorized list, detail and quotation management entry points. | Owner reached **View opportunity → Open quotation** and saved, reloaded, reviewed and submitted a fixed-date hotel draft. |
| Operators lack a home and matching context | Start from the account's **Platform operations** link | Review, supplier provisioning and matching were spread across screens within the storefront shell. | `src/app/(operations)/operations/foundation/`, `src/components/operations/` | Dedicated shell, real queue counts, protected directories, search, service-line filters, grant status and a revoke dialog. | Browser navigation from the account and matching queue, responsive evidence and role denial checks. |
| Customers cannot compare | Open a submitted request with supplier quotations | Phase 5B.2 had no traveller-facing projection or route. | `src/server/quotations/customer-comparison.ts`, account quotation routes | Add a demo-only read projection with exact ownership, revision, consent, supplier approval, version and expiry checks. | PostgreSQL visibility regressions and the owner-demo browser journey. |
| Private fields can enter development logs | Save a trip draft with Next.js server function logging on | Next development logging included function arguments. | `next.config.ts` | Turn off server function argument and browser log forwarding, and suppress private route paths and queries in access logs. | Reused normal draft and quotation server actions after the logging change. |

## Local architecture and authorization

- The demo launcher binds the app to `127.0.0.1:3105`, PostgreSQL to `127.0.0.1:55433`, SMTP to `127.0.0.1:1026` and the inbox to `127.0.0.1:8026`. The database `ghumioo_demo` and its distinct migration and restricted app roles live in a dedicated cluster. Its settings, generated accounts and database files are local and excluded from version control.
- The demo gate rejects production, noncanonical origins, other databases, SMTP endpoints and fixture flags. The owner signs in through Better Auth with a persisted password credential and verified user. Demo session and registration cookies use a separate prefix. The demo app enforces its canonical Host on private reads and authentication writes. The existing origin, role, tenant, audit and rate-limit checks still apply. Public registration grants traveller permissions only. Bootstrap creates one explicitly identified administrator and records the grant using the existing audit table.
- Initialization runs the same forward migrations and restricted runtime grants. It creates disposable identities and reviewed supplier applications in a transaction. Repeat initialization preserves previous credentials and persisted work. Provisioning creates zero travel requests, consents, grants and quotations. Those records are created through app workflows.
- Matching verifies exact revision, service category, all structured category locations, verified and commercially eligible organization status, an active verified owner or admin recipient, applicable declared quantity and current consent. Declared rooms and fleet sizes apply when their units match the request. Other declarations remain contextual. A supplier confirms the service and quantity on the quotation, within dates or conditional on reconfirmation. Issuance and revocation remain manual and audited.
- The quotation keeps the exact grant binding, server-derived integer NPR values, version history and optimistic edit checks. The supplier can see expired and withdrawn versions only while their underlying authorization remains open. The runtime role retains write-only access to the general audit table and narrow append/update permissions for quotations.
- The customer projection requires a verified request owner and explicit current sharing consent. It only displays the effective version with a valid grant. This implementation also requires the original submitting actor to retain verified supplier owner or admin access. Arbitrary supplier prose is withheld. Traveller-visible fields use validated structured values and explicitly permitted phrases. Earlier versions and invalid offers remain stored under existing access and retention rules.

## Actual routes

| Role | Entry and child routes | Scope |
| --- | --- | --- |
| Traveller | `/account`, `/account/travel-requests`, `/account/travel-requests/new`, `/account/travel-requests/[id]`, `/account/travel-requests/[id]/edit` | Account, planner, persisted request and consent for the exact submitted revision. |
| Traveller comparison | `/account/travel-requests/[id]/quotations`, `/account/travel-requests/[id]/quotations/[offerId]/[version]` | Persisted local demo only. Private selection by service, price ordering and permitted detail. |
| Supplier applicant | `/partners/apply`, `/partners/application/[id]` | Applicant and application status. |
| Supplier workspace | `/supplier`, `/supplier/[id]`, `/supplier/[id]/business`, `/supplier/[id]/team`, `/account/security` | Workspace selection, authorized counts, profile, coverage, business eligibility, team, security. |
| Supplier opportunities | `/supplier/[id]/requests/customer`, `/supplier/[id]/requests/customer/[opportunityId]` | Authorized opportunity list and grant-specific scope. |
| Supplier quotations | `/supplier/[id]/quotations`, `/supplier/[id]/requests/customer/[opportunityId]/quotation`, `?view=review` | Filtering, draft editor, saved review, immutable submitted versions, revision and withdrawal. |
| Operations | `/operations/foundation` with `/travel-requests`, `/opportunities`, `/opportunities/[requestId]` and `/grants` | Role-protected dashboard and request, matching and grant review. |
| Supplier administration | `/operations/foundation/supplier-applications`, `/operations/foundation/supplier-applications/[id]`, `/operations/foundation/supplier-organizations`, `/operations/foundation/supplier-organizations/[id]` | Application decisions, structured service coverage, verification and commercial eligibility. |
| Operational controls | `/operations/foundation/users`, `/operations/foundation/activity`, `/operations/foundation/quotations` | Existing email-based account status action, links to scoped workflow history, and explicit unavailability for general quotation oversight and platform-wide audit reads. |

## Interface evidence

Public reference material describes task-based merchant workspaces, searchable queues, distinct pricing and availability workflows, and actionable summaries. Booking Holdings identifies its public reservation screen illustration as a mock-up. Airbnb describes its Today view and recent work. Klook describes portal booking and activity management. Ghumioo adopted dense responsive navigation, list rows, meaningful counts and a context-and-editor quotation layout using its existing design language. Authenticated references were unavailable. [Klook Merchant](https://merchant.klook.com/introduction) · [Booking Holdings public Extranet illustration](https://www.bookingholdings.com/wp-content/uploads/2026/11/2026-DMA-Compliance-Report.pdf#page=23) · [Airbnb hosting tools](https://www.airbnb.com/resources/hosting-homes/a/exploring-your-hosting-tools-738)

## Verification results

| Check | Result |
| --- | --- |
| `pnpm typecheck`, `pnpm lint`, `git diff --check` | Passed. |
| `pnpm test` | 94 unit tests passed. |
| `pnpm test:integration` | 45 PostgreSQL tests passed. |
| `pnpm test:foundation:browser` | 15 passed in the full run. Two tests exposed organization creation and suspension navigation gaps. Both passed targeted reruns after the fixes. The matching and revocation case also passed on the final build. |
| `pnpm exec playwright test --workers=2` | All 146 storefront tests passed. |
| `pnpm build --webpack` | Passed using the repository's documented build path. |
| Persistent demo on `127.0.0.1:3105` | Normal-browser verification across separate signed-in sessions on 5–6 December 2026, Nepal time. The operator issued four fixed-date grants. The traveller compared three hotel offers and one transport offer, inspected details and sorted prices. Revising the Lakeside offer changed the total from NPR 6,751.25 to NPR 7,151.25. The old URL closed. Withdrawal removed the second offer and revocation removed the third and denied its supplier route. A separate flexible-date request received hotel and tour offers. Its tour detail showed terms requiring reconfirmation. |
| Restart and private response | Passed after stopping both the app and the demo database, rerunning the initializer, and starting again. The revised exact offer and the conditional tour detail remained available to the traveller. Another signed-in traveller received HTTP 404 for the document. Their streamed response had a not-found result, a no-store header and no quotation content. |

The persisted demo and the fixture test database were exercised separately. Cold browser navigation exposed missed interactions on some private links and dialog triggers. The main operations and supplier paths and the customer comparison now use document links for the affected navigation. The revoke and withdrawal triggers wait until the client can handle clicks. A persisted quotation review has a direct entry in the composer. A successful supplier organization creation opens its exact record so its visibility is independent of directory pagination. Chromium signed in using the existing email and password forms. Test helpers selected visible controls and captured screens. They did not create requests, grant opportunities, or change quotations through database or test endpoints. The resumed run picked up the saved hotel offers and transport draft from the same browser-created request.

The PostgreSQL integration suite passed 45 tests. It covers request and tenant ownership, verification and role changes, consent, approval scope, current membership, withdrawal, expiry, revision replacement, suspension, origin, quote price and quantity validation, competing writes, stale edits, retries, immutable versions and restricted database privileges. The demo email run used the loopback inbox to verify a public registration, confirmed ordinary traveller permissions, and checked rejection of a sign-in request from a different origin.

### Viewport evidence

The owner-demo captures are under `references/recovery/phase-5b-recovery/owner-demo/`. File suffixes identify the five requested CSS viewports. The 45 owner-demo captures are local to this checkout. The browser checked document overflow, WCAG 2.0 and 2.1 A and AA axe rules, keyboard focus for wizard and dialog controls, and emulated touch for supplier navigation.

| State | Desktop example | Small phone example |
| --- | --- | --- |
| Operations overview | [1440 × 900](../../references/recovery/phase-5b-recovery/owner-demo/operations-overview-1440x900.png) | [320 × 568](../../references/recovery/phase-5b-recovery/owner-demo/operations-overview-320x568.png) |
| Exact service matching | [1440 × 900](../../references/recovery/phase-5b-recovery/owner-demo/operations-matching-1440x900.png) | [320 × 568](../../references/recovery/phase-5b-recovery/owner-demo/operations-matching-320x568.png) |
| Supplier overview | [1440 × 900](../../references/recovery/phase-5b-recovery/owner-demo/supplier-overview-1440x900.png) | [320 × 568](../../references/recovery/phase-5b-recovery/owner-demo/supplier-overview-320x568.png) |
| Supplier composer | [1440 × 900](../../references/recovery/phase-5b-recovery/owner-demo/supplier-composer-1440x900.png) | [320 × 568](../../references/recovery/phase-5b-recovery/owner-demo/supplier-composer-320x568.png) |
| Supplier review | [1440 × 900](../../references/recovery/phase-5b-recovery/owner-demo/supplier-review-1440x900.png) | [320 × 568](../../references/recovery/phase-5b-recovery/owner-demo/supplier-review-320x568.png) |
| Traveller comparison | [1440 × 900](../../references/recovery/phase-5b-recovery/owner-demo/customer-comparison-1440x900.png) | [320 × 568](../../references/recovery/phase-5b-recovery/owner-demo/customer-comparison-320x568.png) |
| Quotation detail | [1440 × 900](../../references/recovery/phase-5b-recovery/owner-demo/customer-quotation-1440x900.png) | [320 × 568](../../references/recovery/phase-5b-recovery/owner-demo/customer-quotation-320x568.png) |
| Flexible offer detail | [1440 × 900](../../references/recovery/phase-5b-recovery/owner-demo/customer-flexible-1440x900.png) | [320 × 568](../../references/recovery/phase-5b-recovery/owner-demo/customer-flexible-320x568.png) |
| Supplier after grant revocation | [1440 × 900](../../references/recovery/phase-5b-recovery/owner-demo/supplier-revoked-1440x900.png) | [320 × 568](../../references/recovery/phase-5b-recovery/owner-demo/supplier-revoked-320x568.png) |

### Release boundary

Production customer disclosure and commercial activation remain closed. Separate approvals remain for public intake, final consent and disclosure policy, retention, verified production email, phishing-resistant administrator MFA and commercial terms. Customer acceptance, booking conversion, negotiations, payment, commissions, taxes and settlement are out of scope. Platform-wide audit browsing and private quotation oversight require an approved permission contract. A traveller workflow for replacing a submitted revision is unimplemented. Integration tests verify safe closure when a persisted revision is replaced. Physical devices and assistive technology remain unverified.

## Functional status matrix

“Manually verified” here means verified through the ordinary interfaces of the owner-accessible demo with Chromium. Browser driving and screenshots were automated. The owner can reproduce these steps using the same sign-in page and data store.

| Status | Functionality |
| --- | --- |
| Implemented and manually verified | Persistent demo setup, sign-in and verification mail, traveller fixed and flexible requests, sharing consent, operations dashboard, matching, supplier discovery, draft and saved review, quotation submission and history, traveller comparison and exact detail, revision, withdrawal, revocation and restart persistence. |
| Automated-test verified only | All-category schema and projection coverage, concurrent and stale quotation updates, forged values, runtime database grants, eligibility and role changes, request cancellation and persisted revision replacement edge cases, retention of immutable versions, and the full supplier application correction and approval workflow in the fixture suite. |
| Not implemented | Traveller UI for replacing a submitted request revision. |
| Blocked for verification here | Physical-device and assistive-technology sessions. |
| Intentionally disabled | Public customer quotation disclosure and production matching, unrestricted private quotation oversight and platform-wide audit reads, offer acceptance, bookings, negotiations, payments, commissions, taxes and settlement. |
