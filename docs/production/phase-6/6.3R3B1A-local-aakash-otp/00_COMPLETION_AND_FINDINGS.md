# Phase 6.3R.3B.1A completion and findings

15 December 2026, Nepal time. Source revision `c5a34964bec301835804019bff5f8cf3e107da21`. Local mock Aakash adapter and durable authentication OTP dispatch are implemented. Local verification is complete and the candidate is at owner review. Real SMS credits consumed **0**. Additional expenditure **NPR 0**.

## Baseline reconciliation

The entry checkout was clean. The previous `dfcee66` handoff preceded owner commit `c5a3496`, which already contains the three proposed review groups for native Node launchers, pending-mobile correction, and audit documentation. The original path boundaries remain independently reviewable inside the existing commit. Git history, index and remotes were preserved. [Previous path inventory](../6.3R3B0-acceptance-and-sms-readiness/02_GIT_BASELINE_AND_CHANGE_INVENTORY.md)

The pnpm 11.6.0 to 12.29.0 manifest and engine-lock change entered in `dfcee66`, outside the historical Phase 3A hosted export. An isolated frozen install passed with the existing pin, Node 24.23.0 and pnpm 12.29.0. The before/after lockfile SHA-256 is `1a3ccfd60d98d64fd0fcc65a17d2ce26f2a2da7c8a4ccc0d415b46b849891ccb`. No dependency, toolchain or lockfile edits were necessary.

The geographic fixture imported a partial Gandaki boundary into the shared database. Later Kathmandu relocation failed against that partial polygon. The test now imports a uniquely keyed fixture and removes its own polygon at teardown. The fixed combined focus run passed 20/20 tests. Fresh disposable databases now explicitly use UTF-8 from `template0`, and foundation tests reject a misprovisioned database before starting the application. The touch navigation check scopes Opportunities to the mobile disclosure. Browser status is tracked in the verification ledger.

## Changed-file inventory

| Scope | Paths |
| --- | --- |
| OTP implementation | `src/server/auth/phone-verification.ts`, `src/server/auth/otp-crypto.ts`, `src/server/auth/otp-dispatch/{aakash,local,worker}.ts`, `scripts/otp-dispatch-worker.mjs` |
| Persistence | `db/migrations/035_local_otp_dispatch.sql`, `db/runtime-grants.sql` |
| Account UI | `src/components/accounts/{otp-input,phone-security-controls,phone-verification-flow}.tsx`, `src/app/(auth)/verify-phone/page.tsx`, `src/app/(marketplace)/account/security/page.tsx` |
| Test provisioning and regression | `scripts/setup-local.sh`, `tests/support/{foundation,upgrade-database}.ts`, `tests/integration/{geographic-verification,supplier-notification-management,local-aakash-otp}.test.ts`, `tests/unit/aakash-otp.test.ts`, `tests/demo-browser/phase-5ux-navigation.spec.ts`, `tests/foundation-browser/{contact-verification,package-quotations}.spec.ts` |
| Handoffs and owner evidence | `.gitignore`, `docs/{AI_HANDOFF,PHASE_6_HANDOFF,RECOVERY_PROGRESS}.md`, the four Markdown reports in this directory. The persistent AI handoff and local screenshot artifacts follow the existing ignore policy. |

The migration records one synthetic OTP control window, encrypted queue jobs and fenced receipts with narrowly scoped runtime grants. Supplier opportunity intent and consent, existing registration and authentication rules, contact collection, the marketplace's 14 category routes, bidding scope, geographic rules and commercial gates follow the existing contracts. See [architecture](01_AAKASH_ADAPTER_AND_OTP_ARCHITECTURE.md), [evidence](02_SECURITY_REGRESSION_AND_FAILURE_EVIDENCE.md) and [provider handoff](03_PROVIDER_CONNECTIVITY_AND_CANARY_HANDOFF.md).


## Owner decision gate

| Gate | Decision |
| --- | --- |
| Phase 3B.0 baseline acceptance | **GO for local baseline.** Focused combined acceptance and the clean Node 24 toolchain passed. Hosted private evidence remains separate. |
| Local Aakash adapter | **GO for mock transport.** Provider responses are modeled from public documentation and fixture data. |
| Durable OTP dispatch | **GO for isolated local review.** Atomic issuance, admission and durable outcomes passed the focused integration suite. |
| Security and concurrency verification | **GO for the exercised mock scope.** This includes the environment boundary, account/challenge validation, budget controls, one fenced admission and interruption recovery. |
| Local regression completeness | **GO.** 336 unit, 166 combined PostgreSQL, 146 storefront, 32 final foundation and four copied-demo tests passed. The mock OTP browser and process-interruption smokes also passed. |
| Git checkpoint approval | **NO-GO pending explicit owner approval.** Candidate files are uncommitted. |
| Provider connectivity | **NO-GO.** Aakash source IP requirements, authentication, carrier eligibility, sender, template and reconciliation are unconfirmed. |
| Real hosted SMS canary | **NO-GO.** Requires a separate implementation, private staging evidence and explicit authorization. |
| Hosted WebAuthn | **NO-GO.** Hosted operator access and verified synthetic identities still require separate evidence. |
| Permanent operational scheduling | **NO-GO.** The current CLI runs one finite local pass. |
| Commercial production | **NO-GO.** Existing production activation gates continue to apply. |

Owner review ends Phase 6.3R.3B.1A. Phase 6.3R.3B.1B requires a new decision.
