# Phase 5B.2 completion report

## Owner review

Supplier owners and admins can open a live test opportunity, save a private quotation, confirm service and date conditions, review the server-priced offer, submit an immutable version, and inspect, revise or withdraw it. Migration 009 was applied to the existing local development and isolated test databases with restricted runtime privileges. The contract and unit cases cover all fourteen canonical categories, and browser journeys cover Hotels & Stays and Bus Rentals. [Architecture](107_PHASE_5B2_ARCHITECTURE.md) · [Owner testing](112_PHASE_5B2_OWNER_TESTING.md) · [Screenshots](113_PHASE_5B2_UX_AUDIT_AND_SCREENSHOTS.md)

The isolated rules require full requested quantity on one granted service line. Flexible dates remain conditional. Offers use 24-, 48- or 72-hour validity from server review, bounded by the grant, request and consent deadlines. A quotation has one private draft and up to 20 submitted versions. If access closes, the workspace hides the draft and history while the existing records remain stored. Quote expiry remains visible to an authorized supplier while the grant is live. [Pricing and availability](109_PHASE_5B2_PRICING_AND_AVAILABILITY_CONTRACT.md) · [Lifecycle](110_PHASE_5B2_QUOTATION_AUTHORIZATION_AND_LIFECYCLE.md)

## Verification

| Check | Result |
|---|---|
| Next.js route type generation, TypeScript, ESLint and diff validation | Passed |
| Next.js Webpack production build | Passed |
| Unit tests | 81 passed |
| PostgreSQL integration tests | 41 passed |
| Authenticated Chromium cases | 17 passed, including six quotation journeys |
| Public storefront Chromium cases | 146 passed |
| Focused quotation evidence | 52 screenshots and 52 axe scans with no violations at the tested states, plus two baseline pairs |

The persisted tests exercise draft recovery, exact price arithmetic, category and command validation, immutable versions, concurrent and repeated writes, role changes, competing tenants, gate restrictions, expiry, revocation, consent withdrawal, request cancellation and replacement, supplier eligibility changes, audit metadata and runtime privileges. Browser verification includes keyboard and touch paths, validation and review focus, withdrawal, responsive document flow and a private unavailable response. Physical devices and assistive technology remain open.

Initial verification encountered a sandboxed PostgreSQL bind error, a pnpm engine-cache error, a missing rate-limit fixture timestamp, matching fixtures beyond the first candidate page, and two typing issues in the new tests. The existing loopback database was restarted, Webpack ran with access to the installed engine, the fixtures were corrected and type checking was rerun. One initial authenticated run was interrupted while correcting candidate lookup. A later browser command returned a termination signal after its passing summary. The confirmation run passed all 17 cases and exited successfully. The storefront server emitted existing account-session warnings while fixture storefront cases passed.

## Exact files changed for this milestone

| Area | Files |
|---|---|
| Database | `db/migrations/009_supplier_quotations.sql`, `db/runtime-grants.sql` |
| Supplier routes | `src/app/(business)/supplier/[id]/requests/customer/[opportunityId]/page.tsx`, `src/app/(business)/supplier/[id]/requests/customer/[opportunityId]/quotation/page.tsx`, `src/app/(business)/supplier/[id]/requests/customer/[opportunityId]/quotation/not-found.tsx` |
| UI | `src/components/quotations/composer.tsx`, `src/components/quotations/details.tsx`, `src/components/quotations/price.tsx`, `src/components/quotations/review-heading.tsx`, `src/components/opportunities/details.tsx`, `src/components/supplier-onboarding/application-summary.tsx` |
| Contracts and services | `src/features/quotations/contract.ts`, `src/server/quotations/actions.ts`, `src/server/quotations/authorization.ts`, `src/server/quotations/quotations.ts`, `src/server/accounts/operation-limit.ts`, `src/server/auth/return-path.ts`, `src/server/database/audit.ts` |
| Tests | `tests/unit/quotations.test.ts`, `tests/integration/quotations.test.ts`, `tests/integration/opportunities.test.ts`, `tests/foundation-browser/quotations.spec.ts` |
| Project status | `.gitignore`, `docs/ROUTE_MAP.md`, `docs/RECOVERY_PROGRESS.md`, `docs/recovery/88_PHASE_5B_MATCHING_AND_QUOTATIONS_PLAN.md` |
| Recovery deliverables | [107 architecture](107_PHASE_5B2_ARCHITECTURE.md), [108 data and category contract](108_PHASE_5B2_QUOTATION_DATA_AND_CATEGORY_CONTRACT.md), [109 pricing and availability](109_PHASE_5B2_PRICING_AND_AVAILABILITY_CONTRACT.md), [110 authorization and lifecycle](110_PHASE_5B2_QUOTATION_AUTHORIZATION_AND_LIFECYCLE.md), [111 privacy and security](111_PHASE_5B2_PRIVACY_AND_SECURITY_CONTRACT.md), [112 owner testing](112_PHASE_5B2_OWNER_TESTING.md), [113 UX audit](113_PHASE_5B2_UX_AUDIT_AND_SCREENSHOTS.md), `docs/recovery/114_PHASE_5B2_COMPLETION_REPORT.md`, [115 Phase 5B.3 plan](115_PHASE_5B3_READINESS_AND_IMPLEMENTATION_PLAN.md) |
| Local visual evidence | `references/recovery/phase-5b2/quotations/` and `references/recovery/phase-5b2/comparisons/`. Individual files and viewport suffixes are in the screenshot index. |

## Release boundary

The milestone uses the isolated test gate, disposable fixture identities, PostgreSQL and local SMTP. Normal-development and public disclosure, public intake, commercial activation, booking and payments remain closed. Public release depends on production email and administrator MFA, approved legal consent and recipient roles, eligibility and geographic rules, verified capacity practices, content and evidence retention, partial and substitution policy, validity and withdrawal policy, tax, commissions, fees and settlement. Phase 5B.3 has a proposed comparison contract and requires separate authorization. [Privacy and security](111_PHASE_5B2_PRIVACY_AND_SECURITY_CONTRACT.md) · [Phase 5B.3 plan](115_PHASE_5B3_READINESS_AND_IMPLEMENTATION_PLAN.md)
