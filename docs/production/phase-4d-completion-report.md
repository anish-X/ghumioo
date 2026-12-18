# Phase 4D completion report

## Objective and status

Phase 4D added private supplier document evidence to the existing supplier application and operations review. **Implementation and focused local verification are complete for synthetic documents. Owner review is pending.** Real collection, provider integration and hosted release require separate authorization.

| Checkpoint | Record |
| --- | --- |
| Phase 4C baseline | `42ce68a1df4fb6ce669e6f33a18c8055d953951d` |
| Phase 4D implementation | `87a31bcfa5a5212cc3326b4c62c53ccbaa96e496`, `feat: Supplier Verification Documents and Secure Review` |
| Local verification | Recorded on 18 December 2026, Nepal time, against the implementation before it was committed. Build ID `PWCVFa3elB5WY2bP-KPeQ`. |
| Documentation completion | Source, migration, test assertions and recorded results reviewed. Original temporary artifacts are unavailable in the current workspace. |

Document approval updates the document record. Business approval, organization eligibility, category authorization and listing publication continue through their existing workflows. The phase applies to the applicant and operations case pages and the protected reviewer attachment route. [Phase 4A evidence scope](phase-4a-technical-audit.md#6-supplier-verification-documents) · [Route map](../ROUTE_MAP.md) · [Recovery record](../RECOVERY_PROGRESS.md#phase-4d-synthetic-supplier-verification-documents)

## Supplier document lifecycle

| Stage | Implemented behavior |
| --- | --- |
| Attach | The applicant selects a generated business registration certificate, PAN/VAT sample or category operating licence. Attachment requires verified account contacts and the current saved revision. A licence must match a category on that revision. The server generates the bytes and checks the fixture PDF type, markers and 5 MiB limit. It rejects invalid samples before storage and records byte count and SHA-256 for stored files. |
| Quarantine and scan | The manifest starts in `pending`. The applicant runs the simulated scan for the current eligible document. The server validates stored bytes against their size and digest, then records `clean`, `blocked` or `failed`. Pending, blocked and failed scans prevent download and review decisions. Missing or altered bytes also fail the integrity check. |
| Review | The reviewer sees evidence for the latest submitted application revision. Opening or deciding a document requires the application to be under review and the exact current version to be clean and within its lifetime. The server checks byte integrity again. The reviewer can approve the document or request a correction for unreadable, incorrect or outdated evidence. |
| Replace | A replacement gets a new version and starts in quarantine. During submitted or under-review states, replacement is limited to an existing slot that needs correction or has blocked, failed, expired or removed evidence. Saving a new application revision requires evidence on that revision. Earlier versions stay in history. The fixture limits are eight current slots per revision and 48 manifest entries per application. |
| Expire and delete | Operating licence fixtures expire after 30 days. Files become inaccessible at their 60-day retention deadline. The applicant can remove due bytes through the application. Purge clears the object reference and removes the bytes in one transaction. The manifest, lifecycle dates and audit history are retained. The 30- and 60-day values are fixture settings. |

## Authorization, privacy and storage

- **Environment.** `GHUMIOO_SUPPLIER_DOCUMENT_FIXTURES=true` requires an isolated test profile with loopback app, database and SMTP hosts, `AUTH_LOCAL_TEST_MODE=true`, a database name ending in `_test`, and a database URL free of query or fragment overrides. The document gate excludes hosted, staging and demo profiles. The SQL grants independently scope access to `_test` databases. [Fixture gate](../../src/server/supplier-onboarding/document-fixtures.ts) · [Environment profile](../../src/server/database/environment-config.ts) · [Runtime grants](../../db/runtime-grants.sql)
- **Applicant and reviewer.** The server binds applicant operations to the application owner. Organization membership alone gives no access to another applicant’s evidence. Reviewer access uses the existing independent platform-operator guard, requires a submitted case and excludes the applicant and conflicting organization affiliations. Passkey mode requires recent WebAuthn. The integration suite uses the existing fixture operator mode, while Chromium exercised virtual WebAuthn. A dedicated document capability and named assignment policy remain owner decisions. [Application scope](../../src/server/supplier-onboarding/applications.ts) · [Operator authorization](../../src/server/auth/authorization.ts) · [Document service](../../src/server/supplier-onboarding/documents.ts)
- **Private storage and retrieval.** One PostgreSQL table holds generated PDF bytes. The manifest binds each file to the application and exact revision using an opaque UUID object reference. The reviewer attachment route rechecks access and serves a generic filename with private no-store caching, no-referrer, MIME-sniffing and frame protections. It gives a generic unavailable response for denied access. Private evidence stays outside public listing assets, storefront and editorial storage. [Attachment route](../../src/app/%28operations%29/operations/foundation/supplier-applications/%5Bid%5D/documents/%5BdocumentId%5D/route.ts)
- **Audit.** The service records submission, scan outcome, successful open, approval, correction request and purge in the existing audit stream. Events record actor, document ID, organization when applicable, and the application ID, revision, type and document version. Bytes, filenames, object references, digests, contact details and raw feedback are excluded. The document stream records successful opens. Denied-access telemetry remains a separate policy decision. [Audit definitions](../../src/server/database/audit.ts) · [Audit calls](../../src/server/supplier-onboarding/documents.ts)

## Migration 041 and infrastructure

`041_supplier_document_fixtures.sql` adds `supplier_application_document` and `supplier_document_fixture_object`. It follows 040 in the migration ledger and relies on the application revision and category scope relations from the supplier onboarding schema. Constraints enforce exact revision and category references, unique versions, clean scans before decisions and consistent retention state. Public table privileges are revoked. The grants script limits runtime updates to lifecycle fields. The tested runtime role could neither rewrite stored payloads or digests nor delete manifest rows. [Migration 041](../../db/migrations/041_supplier_document_fixtures.sql) · [Supplier onboarding schema](../../db/migrations/004_supplier_onboarding.sql) · [Runtime grants](../../db/runtime-grants.sql)

041 is additive and forward-only. Disabling the fixture flag closes the workflow and preserves schema and history. The local test clusters were disposed of after verification. A later authorized hosted rollout needs a verified recovery point and a compatible application rollback plan. Dropping the document tables would discard history and requires a separate recovery decision.

The phase used the existing disposable PostgreSQL harness, generated fixtures and local verification tools. Migration 041 ran only on disposable local databases. The phase record shows zero hosted migrations, deployments, provider provisioning or paid services and no dependency additions. Ongoing external storage, scan and transfer cost for the fixture workflow is **$0**.

For capacity planning, 100 applicants × 4 documents × 2 MiB is about **0.8 GiB** for one retained version or **1.6 GiB** for two, before quarantine copies, backups and transfer. That is about **400 initial scans**, plus replacements. Actual provider costs depend on the selected region, retention, request volume, scanning, egress and recovery terms. [Phase 4A cost assumptions](phase-4a-technical-audit.md#11-migration-infrastructure-and-cost-implications)

## Recorded verification

| Check | Result |
| --- | --- |
| Scoped checks | ESLint, `next typegen`, `tsc --noEmit`, shell syntax and `git diff --check` passed. |
| Production build | The disposable Webpack build passed, generated 129 static pages and included the private request-time attachment route. |
| PostgreSQL integration | **5 passed.** Three document cases covered validation, category and revision binding, incomplete and failed scans, access denials, exact review, approval independence, expiry, purge, grant restrictions and audit metadata. Two migration cases covered fresh 001–041 and the historical 039→040→041 sequence, ordered ledger checks and preservation of historical data. |
| Chromium and accessibility | **1 passed.** The applicant attached, scanned and replaced a document. An independent reviewer enrolled and verified a virtual authenticator, opened review and downloaded the clean version. The browser test denied superseded evidence and access after recent assurance elapsed. Keyboard, touch, scoped axe and overflow checks passed at 390, 768 and 1440 CSS pixels. The browser used a seeded submitted business snapshot. The PostgreSQL suite exercised real application submission and approval transitions. |

The recovery tracker retains the original commands, results, build ID and artifact references. The original `/tmp` logs and screenshots are unavailable in the current workspace. The checked-in test sources preserve the assertions. [Recorded verification](../RECOVERY_PROGRESS.md#phase-4d-verification) · [Document integration](../../tests/integration/supplier-documents.test.ts) · [Migration integration](../../tests/integration/release-migrations.test.ts) · [Chromium scenario](../../tests/foundation-browser/supplier-documents.spec.ts)

## Exact files in the Phase 4D implementation commit

| Scope | Paths and purpose |
| --- | --- |
| Database | `db/migrations/041_supplier_document_fixtures.sql` and `db/runtime-grants.sql` add fixture storage, manifest constraints and scoped privileges. |
| Domain and fixture adapter | `src/features/supplier-onboarding/documents.ts`, `src/server/supplier-onboarding/document-fixtures.ts` and `src/server/supplier-onboarding/documents.ts` define types, generate and scan examples, and manage the lifecycle. |
| Existing scope and audit | `src/server/supplier-onboarding/applications.ts` and `src/server/database/audit.ts` expose application revision scope and define document audit events. |
| Actions and presentation | `src/server/supplier-onboarding/document-actions.ts` and `src/components/supplier-onboarding/document-panel.tsx` wire the applicant and reviewer controls. |
| Entry points | `src/app/(marketplace)/partners/application/[id]/page.tsx`, `src/app/(operations)/operations/foundation/supplier-applications/[id]/page.tsx` and `src/app/(operations)/operations/foundation/supplier-applications/[id]/documents/[documentId]/route.ts` add the panels and authorized download. |
| Tests and harness | `tests/integration/supplier-documents.test.ts`, `tests/integration/release-migrations.test.ts`, `tests/foundation-browser/supplier-documents.spec.ts` and `scripts/verify-phase4b.sh` cover the lifecycle, migration and browser journey. |
| Configuration and records | `.env.example`, `docs/RECOVERY_PROGRESS.md`, `docs/ROUTE_MAP.md` and `docs/production/phase-4b-release-readiness.md` record the fixture switch, evidence, route and migration boundary. |

## Owner decisions before real collection

The implemented workflow generates PDFs, simulates verdicts and supports manual removal of due synthetic bytes. Real uploads, private provider storage, production malware detection, automated retention, legal holds and restore remain outside the verified scope.

| Decision | Required approval |
| --- | --- |
| Collection and privacy | Approve purpose, minimum fields, privacy notice and evidence requirements by legal form and category, including PAN/VAT applicability. Approve representative evidence separately. Citizenship and other personal identity evidence are outside the current scope. |
| Reviewer authority | Approve the named roster, case assignment, document-specific capabilities, separation of duties, revocation and access to audit or denied-access records. |
| Hosting and access | Approve the provider and data region, encryption and key custody, upload and retrieval authorization, service permissions, backup access and restore isolation. |
| Validation and scanning | Approve formats, size limits, safe file parsing, the scan provider, timeouts and authenticated verdicts bound to exact stored versions and digests. Define how quarantine and orphan files are cleared. |
| Retention and business policy | Approve expiry, renewal, deletion, legal holds, backup handling and restoration of purge records. Decide separately whether document status affects business approval or category eligibility. |
| Cost and release | Approve limits for storage, scanning, requests, egress and recovery. Authorize any provider rehearsal, hosted migration and rollout separately. |

## Phase 4E handoff

Phase 4E requires separate owner authorization, editorial ownership and agreement on media rights. The proposed first scope is homepage slots and one announcement, using the existing operations shell and catalogue rendering. Apply the Phase 4B release gates. [Site manager specification](phase-4a-technical-audit.md#7-site-manager-specification) · [Phase 4B release readiness](phase-4b-release-readiness.md)

- Keep editorial roles, previews, publishing and public media separate from supplier evidence, its metadata and audit records. Keep the document fixture gate confined to isolated local tests.
- Use synthetic editorial entries and rights-cleared media. Preserve existing canonical routes, publication gates and fallback content. Verify draft and preview isolation, publisher authorization, scheduled visibility, cache invalidation and rollback before any separately approved release.
- Close each implementation phase with its own completion report and recovery tracker update. Add technical documentation when the scope warrants it and link to the original verification evidence.
