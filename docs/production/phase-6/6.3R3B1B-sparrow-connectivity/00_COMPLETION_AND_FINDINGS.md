# Phase 6.3R.3B.1B completion and findings

15 December 2026, Nepal time. Source revision `c5a34964bec301835804019bff5f8cf3e107da21`. The local Sparrow mock adapter is integrated with durable OTP dispatch. The genuine balance-only probe reached Sparrow and was rejected for source IP. Vercel read-only metadata access was restored. The staging database and restricted runtime role were verified over TLS 1.3.

**Sparrow SMS credits consumed 0. Aakash SMS credits consumed 0. Additional expenditure NPR 0.** Two separately authorized Sparrow balance requests ran. Both returned HTTP 403. The original response contained Sparrow code 1001. The whitelisted replacement returned no parseable provider code. Neither supplied available or consumed balance fields. No API balance discrepancy was measurable. Staging connectivity and wildcard semantics remain unverified. [Connectivity evidence](02_PROVIDER_CONNECTIVITY_AND_STAGING_EVIDENCE.md)

## Baseline and changed files

Phase 3B.1A was present as unstaged and untracked work. Its tracked patch and untracked archive are in the private scratch directory named by `/tmp/ghumioo-3b1b-current`. The tracked and untracked snapshots were applied to an isolated copy, and the copy reached migration 035 in UTF-8 PostgreSQL with the restricted runtime grants and 14 passing focused tests. Review considered the previous phase's actual test logs and scanned the candidate for credentials. A connection-template hit in the setup script used variable substitution for generated test credentials. No fixed private credential was found. The revision and index were preserved. The established Node 24.23.0 and pnpm 12.29.0 frozen install was reused with the exact lockfile. No dependency changes.

| Scope | Phase 3B.1B files |
| --- | --- |
| OTP runtime | `src/server/auth/otp-dispatch/{aakash,local,sparrow,template,worker}.ts`, `src/server/auth/{otp-crypto,phone-verification}.ts` |
| Forward schema and grants | `db/migrations/036_sparrow_mock_otp.sql`, `db/runtime-grants.sql` |
| Tests | `tests/unit/sparrow-otp.test.ts`, `tests/integration/{local-aakash-otp,supplier-notification-management}.test.ts` |
| Evidence and handoffs | `.gitignore`, `docs/{AI_HANDOFF,PHASE_6_HANDOFF,RECOVERY_PROGRESS}.md`, and the four Markdown files in this directory |

The local diagnostic and Vercel/Neon check scripts are in private scratch storage. The application adds no live send route or secret reader. The copied demo was upgraded separately from its original database.

## Verification

- `node scripts/migrate.mjs` with a disposable migration URL and `psql -X -v ON_ERROR_STOP=1 -v runtime_role=phase_app -f db/runtime-grants.sql` verified migration 001–036, repeated migration and restricted grants. A 035-to-036 upgrade preserved a seeded accepted Aakash receipt and reservation.
- `node node_modules/vitest/vitest.mjs run` passed 339 unit tests. The 15 focused durable OTP tests passed, including binding across provider selections, concurrent admission, reservation/reconciliation and old Aakash behavior.
- Type generation and `tsc --noEmit`, `eslint .` and `next build --webpack` passed on the dispatch candidate. A first build caught a FormData string/File narrowing issue in the mock adapter and the corrected build passed.
- `node node_modules/@playwright/test/cli.js test --config playwright.foundation.config.ts --workers=1` passed 32/32. The explicit Sparrow mock browser journey passed, including touch issuance, actual one-shot worker settlement, invalid and valid code submission, and HTTP 503 for the mock flags in the production process. The original demo stayed stopped and four navigation cases passed in a copy. Storefront routes were unaffected in this phase. The previous 146-storefront result remains baseline evidence.
- The complete `node node_modules/vitest/vitest.mjs run --config vitest.integration.config.mts` run passed **167/167** across 22 files in one disposable UTF-8 database. The final balance-classifier-only change passed its focused fixtures, all 339 unit tests, TypeScript, ESLint and the production Webpack build. Integration and browser runs used the same dispatch, account and database code before the final balance response classifier hardening. The disposable PostgreSQL cluster is stopped.

## Gates

| Gate | Decision |
| --- | --- |
| Phase 3B.1A acceptance | **GO for local acceptance.** Checkpoint reproduced and preserved. |
| Sparrow local adapter | **GO for mock use.** |
| Dynamic-IP authentication | **NO-GO.** The current source was rejected. Dashboard semantics and demo eligibility need provider confirmation. |
| Provider credit-balance connectivity | **NO-GO.** No balance retrieved. |
| Credential security | **GO for the observed phase.** Password rotation was owner-confirmed. Token custody, transport and redaction were verified. Provider-side token scopes and privileges remain unverified. |
| Durable OTP compatibility | **GO for the verified mock scope.** |
| Local regression | **GO.** 339 unit, 167 combined integration, 32 foundation and four copied-demo tests. Focused Sparrow browser and final build passed. |
| Git checkpoint approval | **NO-GO until explicit owner approval.** Both working checkpoints remain uncommitted. |
| Protected staging readiness | **NO-GO for execution.** Project, alias, protection and restricted TLS database access verified. The runtime role cannot read the migration ledger, and current private registration and canary closure evidence remains incomplete. |
| Real hosted SMS canary | **NO-GO.** |
| Hosted WebAuthn | **NO-GO.** |
| Permanent operational scheduling | **NO-GO.** |
| Commercial production | **NO-GO.** |

Review ends within Phase 6.3R.3B.1B. Obtain the scoped Neon ledger evidence and resolve the supported Sparrow Allowed IP configuration before requesting any further protected connectivity authorization. [OTP architecture](01_SPARROW_ADAPTER_AND_SECURITY_CONTRACT.md) · [Canary readiness](03_REAL_SMS_CANARY_READINESS.md)
