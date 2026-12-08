# Phase 5B operations recovery

## Root causes and fixes

| Problem | Reproduction | Root cause | Affected files | Fix | Verification |
|---|---|---|---|---|---|
| The administrator entry opened a mixed account page | Sign in as the operations role and open Platform operations from the account | Dashboard, supplier management and account status controls shared a single account panel inside the storefront layout | `src/app/(marketplace)/operations/foundation` | Added a dedicated operations route group with the same entry URL, responsive navigation, real counts and focused queues | Persistent demo sign-in and overview at five viewport sizes |
| Submitted requests and opportunities were difficult to find | Open the matching route and inspect the request list | A single matching queue showed UUID and revision, with history available after opening the record | `src/server/opportunities/operations.ts`, `src/app/(operations)/operations/foundation` | Added separate request and opportunity queues, searchable request references and canonical destinations, consent and service context, and a paginated history | Demo matching queue and exact request detail captured at five viewport sizes |
| Operators could not efficiently narrow or compare candidates | Open a submitted request and switch service categories | Candidate list did not have text or eligibility filters, and displayed only a generic existing-grant indicator | `src/server/opportunities/matching.ts`, `src/app/(operations)/operations/foundation/opportunities/[requestId]/page.tsx` | Added candidate search and eligibility filtering before pagination, exact service tabs, exposed approved category/location reasons, and display of current grant status | Demo candidate search and responsive detail checked. PostgreSQL policy cases cover matching and denials |
| Declared room and vehicle limits and authorized recipient availability were absent from eligibility | Review a request with quantity above an approved operating profile, or an organization with no eligible reader | Phase 5B.1 used geographic coverage, approval and business status only | `src/features/opportunities/contract.ts`, `src/server/opportunities/matching.ts` | Check an active, verified owner/admin recipient. Compare requested rooms or vehicles against the same declared unit in the approved category profile | Unit checks and dedicated PostgreSQL integration coverage |
| Revocation had a single-click control | Open grant history and click Revoke opportunity | No review of the consequences before the mutation | `src/components/operations/revoke-opportunity.tsx` | Added a keyboard-operable confirmation and retained the atomic audited revocation service | Foundation browser checks cover Escape, focus return, confirmation, and state change |

## Route inventory

All routes below sit under `/operations/foundation`. The existing local-platform-administrator policy guards every data read and mutation. Operation links use the existing sign-in flow and private response headers.

| Suffix | Workflow |
|---|---|
| None | Counts and direct links to review queues |
| `/travel-requests` | Submitted request queue and revision status with metadata only |
| `/opportunities` and `/opportunities/[requestId]` | Service-line matching, manual issuance, and request-scoped opportunity history |
| `/grants` | Issued opportunities with status filter and request history links |
| `/supplier-applications` and `/supplier-applications/[id]` | Existing application review, corrections, approval, rejection, and history |
| `/supplier-organizations` and `/supplier-organizations/[id]` | Supplier directory, organization setup, approved structured coverage, verification, eligibility, and suspension or reinstatement |
| `/users` | Existing customer suspension and reinstatement by email |
| `/quotations` | Explicitly unavailable. An approved administrator quotation access policy is required |
| `/activity` | Existing application and opportunity lifecycle history. The platform-wide audit viewer is unavailable |

Grant status uses the current request, consent, supplier approval, verification, eligibility, organization, recipient membership and grant lifecycle records. A limit is comparable when the request asks for rooms under Hotels & Stays or vehicles under Bus Rentals, Self-drive Cars, or Bike & Scooter Rentals and the approved category profile declares exactly that unit. Missing or incompatible declarations supply no capacity evidence. This covers transfers that may be sequential and capacity stated as guests or seats. Matching authorization never confirms inventory or dates. Existing role, grant, and consent binding remain enforced. Quotation bodies, drafts, contact details and general audit table rows are outside operations oversight.

## Public design observations

Reviewed on 5 December 2026. These observations support the operations hierarchy and task separation. Responsive spacing, navigation breakpoints and visual density are Ghumioo design decisions.

- **Observed.** Klook’s public July 2021 Taiwan merchant guide separates homepage, activities, inventory, orders, subaccounts and statements. The current authenticated merchant portal was unavailable for inspection. [Public merchant guide](https://res.klook.com/image/upload/%E5%95%86%E6%88%B6%E5%BE%8C%E5%8F%B0%E6%93%8D%E4%BD%9C%E6%95%99%E5%AD%B8_Merchant_Portal_Guidebook_t5pws5.pdf#page=2)
- **Observed.** Booking.com’s public partner entry has separate sign-in, setup and resume-registration actions. [Public partner entry](https://join.booking.com/)
- **Observed.** Airbnb’s public host checklist treats business verification, listing creation and account setup as distinct tasks. [Professional hosting checklist](https://www.airbnb.com/resources/hosting-homes/a/your-professional-hosting-quick-start-checklist-210)
- **Observed.** Atlassian’s public Jira Service Management documentation uses searchable, filterable queues. Its public guide shows a queue sidebar with counts beside a record table. [Queue workflow](https://support.atlassian.com/jira-service-management-cloud/docs/triage-customer-requests-for-your-agents-with-queues/) · [Public interface illustration](https://pages.eml.atlassian.com/rs/594-ATC-127/images/The-Complete-Guide-to-Atlassian-for-ITSM.pdf#page=21)

## Browser evidence

Read-only browser checks used the actual persistent local demo at `http://127.0.0.1:3105`. Direct unauthenticated access to the grants queue redirected to sign-in with the queue preserved. A normal operator login reached that queue. The browser then used overview and matching navigation, opened the compact menu with the keyboard and searched the matching candidate list. The owner-journey record covers issuance and revocation.

The overview, matching list and matching detail passed axe and document-width checks in Chromium at 1440 × 900, 1280 × 800, 768 × 1024, 390 × 844 and 320 × 568 CSS pixels. The supplier directory and supplier review passed the same checks at 1440 × 900 and 320 × 568. The quotation and audit pages displayed their access restrictions in the operator session. Physical devices and assistive technologies remain unverified.

- [Desktop overview](../../references/recovery/phase-5b-recovery/operations/overview-1440x900.png)
- [Tablet matching queue](../../references/recovery/phase-5b-recovery/operations/matching-queue-768x1024.png)
- [320px matching details](../../references/recovery/phase-5b-recovery/operations/matching-detail-320x568.png)
- [Mobile organization directory](../../references/recovery/phase-5b-recovery/operations/supplier-directory-320x568.png)
- [Desktop supplier review](../../references/recovery/phase-5b-recovery/operations/supplier-review-1440x900.png)
