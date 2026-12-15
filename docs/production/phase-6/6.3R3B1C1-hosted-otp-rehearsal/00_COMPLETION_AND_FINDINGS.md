# Phase 6.3R.3B.1C.1 completion and findings

15 December 2026, Nepal time. The checkout began clean at `d5da9724e59be60403254c66dcb511fd5401186e`, nine commits ahead of the existing local `origin/main` reference. The owner had committed the closeout in `d5da972`, directly after `62836081b81004d72b1a927065824e7392fda821`. The original 035 and 036 migrations and the frozen lockfile are byte-identical to intake. The 034 application archive is `c5a34964bec301835804019bff5f8cf3e107da21`. No commit, push, merge or deployment was performed.

Migration 037 reuses durable jobs, reservations and receipts. It adds an explicit policy with a default state of no activation, immutable provider and budget terms, a separately authorized pause, and worker functions bound to the original claim and execution scope. Protected-staging policy is required to remain paused. The app and one-shot worker exercised the contract only with synthetic data on disposable PostgreSQL. The final regression passed 341 unit, 174 PostgreSQL, 32 foundation browser, 146 storefront browser and four copied-demo tests. TypeScript, ESLint and the production Webpack build passed. [Architecture](01_HOSTED_OTP_ARCHITECTURE_AND_AUTHORIZATION.md) · [Migration and grants](02_MIGRATION_AND_RESTRICTED_GRANTS.md) · [Backup and fallback](03_BACKUP_RECOVERY_AND_ROLLBACK_REHEARSAL.md) · [Verification](04_SECURITY_REGRESSION_AND_FAILURE_EVIDENCE.md) · [Protected staging prerequisites](05_PROTECTED_STAGING_DEPLOYMENT_READINESS.md)

## Changed files

| Scope | Paths |
| --- | --- |
| Schema and ACLs | `db/migrations/037_hosted_otp_contract.sql`, `db/runtime-grants.sql`, `db/otp-rehearsal-grants.sql` |
| App and OTP worker | `src/app/api/auth/[...all]/route.ts`, `src/server/auth/phone-verification.ts`, `src/server/auth/otp-crypto.ts`, `src/server/auth/otp-dispatch/{execution,local,rehearsal}.ts`, `src/server/database/environment-config.ts`, `scripts/otp-rehearsal-worker.mjs` |
| Regression coverage | `tests/integration/hosted-otp-rehearsal.test.ts`, `tests/integration/supplier-notification-management.test.ts`, `tests/unit/otp-execution.test.ts` |
| Owner records | `.gitignore`, `docs/{AI_HANDOFF,PHASE_6_HANDOFF,RECOVERY_PROGRESS}.md`, this directory’s six Markdown reports and nine local responsive captures under `evidence/`. The AI handoff and captures follow the local-only ignore policy. |

## Owner decision gate

| Gate | Decision |
| --- | --- |
| Baseline integrity | **GO** |
| Disposable 034 reconstruction | **GO** |
| Forward migration correctness | **GO** for disposable PostgreSQL |
| Existing local fixture compatibility | **GO** |
| Hosted OTP authorization contract | **GO** for the disabled contract and isolated rehearsal |
| Runtime and worker privilege boundaries | **GO** for exercised local ACLs |
| Default-disabled hosted behavior | **GO** for the migration and code contract |
| Durable budget protection | **GO** for the single rehearsed budget and immutable provider scope |
| Concurrency and failure recovery | **GO** for the bounded burst and fault cases |
| Local backup and restore | **GO** |
| Previous-release compatibility | **GO** for the tested archived 034 release. Actual Vercel source attribution remains unverified. |
| Local regression | **GO**. Full suites and focused browser checks passed. |
| Local implementation acceptance | **GO** for owner review of the disposable candidate. |
| Actual hosted backup readiness | **UNVERIFIED** |
| Hosted migration readiness | **NO-GO** pending verified hosted recovery evidence and owner approval |
| Protected staging deployment readiness | **NO-GO** pending approved migration, attributable fallback and protected deployment authorization |
| Sparrow provider connectivity | **NO-GO** pending provider confirmation |
| Real hosted SMS canary | **NO-GO** |
| Hosted WebAuthn | **UNVERIFIED** |
| Permanent operational scheduling | **NO-GO** |
| Commercial production | **NO-GO** |

Sparrow requests made **0**. Real SMS sent **0**. Sparrow credits consumed **0**. Aakash credits consumed **0**. Real emails triggered **0**. Additional expenditure **NPR 0**. Hosted migrations applied **0**. Hosted infrastructure modifications **none**. Vercel deployments performed **0**. Production credential non-reuse, live provider delivery and the current hosted backup and recovery point remain unverified.

The disposable PostgreSQL cluster and test applications were stopped. Phase 6.3R.3B.1C.1 ends at owner review. The next phase requires separate authorization.
