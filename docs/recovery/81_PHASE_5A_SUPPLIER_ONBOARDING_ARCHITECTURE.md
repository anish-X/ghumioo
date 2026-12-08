# Phase 5A supplier onboarding architecture

Phase 5A extends the existing Better Auth, PostgreSQL, organization and audit boundaries. A verified customer may have one active application while retaining their personal account. The application stores immutable form revisions, canonical service and destination selections, and decisions. An approved application links one supplier organization and installs the verified applicant as its owner in the approval transaction. Verification, eligibility and commercial activity retain their own lifecycle.

The default environment accepts private drafts. Submission requires an explicit server flag. Actual evidence upload depends on approved category policies, protected storage, scanning, access and retention controls. The evidence step describes the relevant review topics. No statutory document requirements are assumed.

| Batch | Checkpoint |
| --- | --- |
| A · Foundation | Normal development passed registration, real SMTP verification, sign-in, profile updates, sign-out, administrator actions, independent sessions and gated travel draft recovery. Desktop and phone before captures saved. |
| B · Public presentation | Refined the two landings and focused account entry using existing media and controls. Compilation, renderer comparison and accessibility verification follow in batch G. [Visual record](83_PARTNER_AND_BIDDING_VISUAL_REFINEMENT.md) |
| C · Application domain | Created migration 004, owner isolation, immutable revisions and resumable drafts. Migration applied to fresh and existing databases. [Schema](82_SUPPLIER_ONBOARDING_SCHEMA_AND_SECURITY.md) |
| D · Application UI | Connected all five steps, review, status and correction feedback. [Application](84_SUPPLIER_APPLICATION_IMPLEMENTATION.md) |
| E · Operations | Connected protected queue, search and confirmation dialogs to the new application service and transactional approval. |
| F · Workspace | Connected the separate supplier shell, organization switcher, scope, eligibility and shared team module. [Workspace](85_SUPPLIER_WORKSPACE_IMPLEMENTATION.md) |
| G · Verification | Normal and isolated journeys exercised. Lint, typecheck, Webpack, PostgreSQL and Chromium results recorded. [QA](86_SUPPLIER_ONBOARDING_QA.md) |


## Resumption map

- A covers the normal setup and mail scripts and the baseline captures. Its next dependency was a working verified account for B and D.
- B touches `/custom-trips`, `/partners`, the shared trip planner and focused auth forms. The reference gap is recorded in the visual report.
- C covers `db/migrations/004_supplier_onboarding.sql`, runtime grants and `src/server/supplier-onboarding`. D exposes the wizard and application records under `/partners`.
- E exposes the review module under `/operations/foundation/supplier-applications`. F adds `/supplier` and reuses organization team controls.
- G adds the PostgreSQL and Playwright supplier suites and evidence under `references/recovery/supplier-onboarding`. Public intake needs the evidence and commercial policies in the completion report. The next separately authorized workflow is Phase 5B.
