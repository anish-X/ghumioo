# Security regression and failure evidence

Commands ran on Node 24.23.0 with disposable UTF-8 PostgreSQL 18.6, separate migration and runtime roles, and loopback provider fixtures. The clean dependency copy used pnpm 12.29.0. The evidence reports only synthetic transactions, aggregate counts and redacted screenshots.

| Check | Result |
| --- | --- |
| `pnpm install --frozen-lockfile` in an empty package directory | Passed. Lockfile hash identical. |
| Focused baseline `vitest run` for contact verification, geographic verification and local entry points | 21/21 unit tests passed. |
| Baseline `next build --webpack` and migrations through 034 | Passed. Disposable database reported UTF8. |
| Combined focused PostgreSQL baseline for contact verification, geographic verification, and real-world matching | 20/20 passed in the same serial invocation. |
| First focused Aakash adapter fixture run | 4/4 passed. |
| Full combined PostgreSQL regression | 166/166 tests passed across 22 files in one serial run. This covered existing authentication, geography, tenant isolation, supplier preferences and simulated notifications as well as OTP and the historical migration path. |
| First durable OTP integration run | 7 passed and 2 failed. The pause fixture used an exclusive table lock and also blocked claim processing. The generation fixture wrote a field managed by an existing trigger, which restored its old value. The subsequent fixture uses a receipt-write-only table lock and changes the email verification state through the generation trigger. |
| Final storefront Chromium regression | 146/146 passed, including all category routes. The earlier run also passed 146/146. |
| First isolated cold development demo run | Failed before sign-in while resolving the instrumentation alias. The isolated copy had omitted the demo-local tsconfig, so Next generated a default without the application alias. The rerun included the original demo tsconfig in the isolated copy. |

| Corrected worker fault suite | 14/14 tests passed. The pause, crash, receipt recovery, stale worker, duplicate claims, invalid identity, resend, expiry and all budget dimensions passed. |
| Actual one-shot worker interruption | The test blocked receipt insertion, waited for durable admission, then sent SIGKILL to the local worker. After aging the lease, a fresh CLI process quarantined one attempt, retained the reserved segment and amount, claimed zero jobs and wrote zero receipts. |
| Migrations and grants | Fresh 001 to 035 passed in separate databases. Repeat reported no migrations to run. Runtime denied control updates, attempt deletion and receipt edits with `42501`. The one-shot CLI also refused blank production configuration. The foundation bootstrap refused a deliberately created SQL_ASCII database before app startup. |
| `next typegen` and `tsc --noEmit` | Passed. The first final-build attempt caught an unsafe array destructuring in the new test. The corrected test and app passed. |
| `eslint .` | Passed. |
| `next build --webpack` on the final candidate | Passed, 127 static outputs and all 14 category routes. |
| Full `vitest run` | 336/336 tests passed across 31 files. |
| Corrected cold development demo navigation smoke | Four tests passed, including mobile Opportunities navigation, keyboard interaction, the cross-account isolation journey and workspace labels. The demo copy retained its private TypeScript configuration. |
| First development OTP browser smoke | Production request correctly returned HTTP 503. The development sign-in was blocked by the fixture's trusted-IP requirement because the browser context lacked the test header. The rerun supplied the header. An immediate tap then arrived before development hydration, so the successful harness waited for the live control and asserted HTTP 200 on the request. |

The first complete foundation run passed 32/32 on the durable OTP code. The countdown-fix run passed 31/32. A package-availability test refreshed the agency page before the customer mutation had reached its persisted confirmation state, then timed out waiting for the service-date inputs. The same test already waited for confirmation on its second availability request. The first request now asserts that same customer-visible state before loading the agency page. The final full rerun passed 32/32 without retries in a new UTF-8 database, including that package journey and the multilingual supplier draft. The earlier failed combined result remains recorded.

The successful mock HTTP journey exercised sign-in, touch issuance, production refusal, the finite CLI worker, an incorrect code and successful keyboard confirmation. Visual review found a pre-existing countdown mismatch when reloading an active challenge. Both OTP screens now hydrate from the same server timestamp. The regression delays browser scripts through a countdown tick. The final mock HTTP and worker journey passed with delayed desktop and tablet hydration, a successful keyboard submission after an invalid code, a touch request, focus visibility and zero axe WCAG 2.1 AA violations or horizontal overflow at 1440×900, 768×1024 and 390×844. The production process returned HTTP 503 with the same opt-in flags and inserted zero jobs.

The account form was visually compared to the saved local mobile verification capture at the same 390×844 CSS viewport. The header, card, fields and controls align with that role. The intentional differences are the wording for the masked number and the focus and countdown state captured during the test. The captures show the existing Ghumioo form with no code entered. [Baseline phone](../6.3B3B1A-mandatory-contact-verification/screenshots/04-mobile-390-verify-phone.png) · [Desktop](evidence/mock-otp-1440.png) · [Tablet](evidence/mock-otp-768.png) · [Phone](evidence/mock-otp-390.png)

## Reproduction commands

- Install with `pnpm install --frozen-lockfile` in an empty copy using Node 24.23.0.
- Apply `MIGRATION_DATABASE_URL=[disposable owner] node scripts/migrate.mjs` and `psql [disposable owner] -X -v ON_ERROR_STOP=1 -v runtime_role=[restricted app] -f db/runtime-grants.sql`. Repeat migration. Use a matching loopback `_test` database and supply `TEST_DATABASE_URL`, `TEST_MIGRATION_DATABASE_URL` and `TEST_PROVISION_DATABASE_URL` where required.
- Run `node node_modules/next/dist/bin/next typegen`, `node node_modules/typescript/bin/tsc --noEmit`, `node node_modules/eslint/bin/eslint.js .`, `node node_modules/next/dist/bin/next build --webpack` and `node node_modules/vitest/vitest.mjs run`.
- Run `node node_modules/vitest/vitest.mjs run --config vitest.integration.config.mts` with the clean disposable PostgreSQL roles. Append `tests/integration/local-aakash-otp.test.ts` for the focused worker suite.
- Run `node node_modules/@playwright/test/cli.js test --workers=4` for storefront and `node node_modules/@playwright/test/cli.js test --config playwright.foundation.config.ts --workers=1` for foundation. In the isolated demo copy, run `node --conditions=react-server --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/local-demo.mjs start`, then `node node_modules/@playwright/test/cli.js test --config playwright.demo.config.ts phase-5ux-navigation.spec.ts`.

Backend integration ran before the final account countdown and browser-test changes. Those later changes did not alter database writes, issuance or worker logic. The final type generation, TypeScript check and ESLint passed. The disposable cluster was stopped after verification. The original persistent demo stayed stopped.
