# Phase 4B release readiness

18 December 2026, Nepal time. This runbook governs release checks for the Phase 4B changes. Use the linked Phase 4A evidence for historical settings and the environment reference for variable definitions. [Phase 4A technical audit](phase-4a-technical-audit.md) · [Environment reference](environment-variables.md)

## Source and environments

| Target | Identity and limits | Evidence |
| --- | --- | --- |
| Local Phase 4B | Local `main`, local `origin/main` and GitHub `main` matched `4237687ae6416ad8f1b0f3ecf7801f129b5772c0` at intake. Phase 4B is a working-tree change. The recovery tracker had 14 existing inserted lines and the Phase 4A report was already untracked. | `git status --short --branch`, `git diff --cached --stat`, `git ls-remote origin refs/heads/main`. No project secrets needed. |
| Disposable verification | Node 26.8.2, pnpm 12.29.0, Next 16.4.6 Webpack and local PostgreSQL. Closed catalogue build, isolated runtime opt-in for publication, loopback email capture and simulated account OTP. Real WebAuthn logic uses a Chromium virtual authenticator in the voice pilot case. | Build and test evidence below. |
| Persistent demo | Dedicated loopback origin, database, mail and cookie profile run by the demo launcher. Use it for walkthroughs. Use the disposable harness for migration or release testing. | Existing demo profile and separate database. |
| Protected staging | `https://staging.ghumioo.com`, matching Vercel target, SSO, separate Neon role/branch and separate keys. Historical ledger through 034 and historical isolated rehearsal through 037. | Current deployment SHA, ledger, authenticated access and restore are **unverified**. Staging is outside production supplier admission and publication modes. |
| Production | `https://ghumioo.com`. The audit tied the active Vercel deployment `dpl_HGf9FWYGYcARh1nmSR8V5YX99DuJ` to the audited commit. Its recorded previous baseline is `dpl_Gv2kdta153JooBxyG63tyHJuqkbC` at `e684fde`. Git deployment is disabled in the tracked Vercel config. | Historical metadata from 4A. Current deployment/flags and rollback eligibility are **unverified** in Phase 4B. Confirm the deployment ID, full commit SHA, build command, runtime configuration and schema compatibility before any separately authorized promotion or rollback. [Vercel config](../../vercel.json) |

## Database and recovery

- The Phase 4B baseline expects one ledger row for each migration 001–040 in order, ending with `040_supplier_voice_verification`. Phase 4D adds 041 to the local development ledger for the synthetic document workflow. Use the migration owner on a direct verified connection and a distinct app role on the verified pooler. Keep maintenance, test provisioner and runtime credentials out of each other’s environments. The audit recorded production's 40-row ledger. Current hosted grants and restore remain **unverified**. [Migration runner](../../scripts/migrate.mjs) · [Runtime grants](../../db/runtime-grants.sql) · [Phase 4D recovery record](../RECOVERY_PROGRESS.md#phase-4d-synthetic-supplier-verification-documents)
- Apply grants as the migration owner. Compare expected table and column grants and check denials for ledger reads, DDL, approval grants, deletion and immutable publication/voice fields. Treat the shared runtime role as privileged across application tables. Tenant isolation relies on server predicates and authorization.
- Before an approved release, record the exact branch, database, ledger, restore point, retention window, direct owner access, sufficient restore budget and previous compatible app build. Prove restore into a separately authorized isolated target. Verify row preservation, contacts, grants, user and supplier isolation, and compatibility with the candidate and previous builds. Migration 040 is forward-only. Roll back the app or use a reviewed forward correction while preserving new writes, audit history and privacy. Use point-in-time restore for an approved recovery following reconciliation of writes since the restore point. [Production activation history](phase-3b2-supplier-activation.md) · [Phase 4A restore and cost evidence](phase-4a-technical-audit.md)

## Account and operator access

- Match canonical origin, trusted ingress and bare `BETTER_AUTH_URL`. Use HTTPS and the restricted, TLS-verified database connection in hosted environments. Confirm secure cookies, active verified email, account recovery, and trusted ingress IP handling on the canonical target under separate approval. Local SMTP and test fixtures provide local evidence. Hosted sign-in, email delivery, ingress handling and recovery are **unverified** in Phase 4B.
- Use the configured verified sender, email encryption key, production pilot recipient policy, scheduler credential and database pause controls before email activation. Repository policy defaults to caps of 80 per UTC day and 2,000 per month and allows up to two production pilot inboxes. Actual provider caps, inbox delivery and runtime state are **unverified**. Use approved recovery procedures when the breach lookup is unavailable. Password creation continues to fail closed if the lookup cannot complete.
- Permanent passwords retain the 15-character minimum, existing normalization, upper bounds, scrypt and compromised-password screening. Sensitive supplier/operator decisions require a current session, server-side grant, recent WebAuthn and independence from the application or supplier relationship. Confirm the authorized operator roster and secure enrollment recovery before hosted use. The eight-digit voice code expires after five minutes, is single-use, and is bound to the nominated application, account, contact and generations.

## Admission and public listings

| Hosted production policy | Effect |
| --- | --- |
| `closed`, absent or unrecognized | Submission denied, including with the legacy flag enabled. Authorized draft actions use the existing draft policy. |
| `nominated-pilot` | Requires `SUPPLIER_APPLICATION_SUBMISSION_ENABLED=true`, one valid nominated UUID, production operator WebAuthn, exact application ownership and live verified contacts. An unverified nominated mobile can use the operator callback. The callback verifies the saved account contact. Business approval remains a separate, independently authorized decision. |
| `general-intake` | Requires the separate explicit policy, the submission switch and an unset nomination. This policy needs a separate future approval. |

Local admission compatibility applies to a verified loopback app and database. Hosted staging and preview are closed. Keep the nomination private. Turn off submission to stop new transitions during an approved incident response. Close the policy or remove the nomination to close the production voice callback.

Publication uses `GHUMIOO_SUPPLIER_LISTINGS_ENABLED=true` at runtime for all approved categories or `GHUMIOO_SUPPLIER_TOURS_ENABLED=true` for the narrower Tours programme. Category landings and supplier detail lookups evaluate the runtime policy after the request begins. A closed build can serve an approved enabled runtime, and a disabled runtime returns before any supplier catalogue query. Keep both flags false for release builds and environments unless the release specifically authorizes publication. Verify category authorization, supplier/contact eligibility, independent approval, canonical listing URL and visibility across landing, category search and global search. Withdrawal or suspension must immediately remove eligibility on a fresh request. Sample labels, unavailable booking and rights-cleared media still apply. [Publication query](../../src/server/listings/public-supplier-listings.ts) · [Listing policy](../../src/server/listings/supplier-drafts.ts)

## Owner checklist for GitHub

1. After the separately approved commit and push, observe a clean PR run and require both **Secret scan** and **Build and regression tests** on `main`, sourced from GitHub Actions. Require branches to be current with `main` and checks to finish successfully on the latest reviewable commit.
2. Require a pull request and one independent approval. Dismiss stale approvals after changes. Block direct pushes, force pushes and deletions. Apply the restrictions to administrators and keep the routine bypass list empty.
3. Treat failure, cancellation, skipped or missing checks as a release stop. Review the failure, correct it in a PR, rerun checks and obtain renewed review as needed.
4. When CI itself prevents recovery, the owner can approve a time-limited emergency ruleset adjustment for one independently reviewed revert or repair. Record the identity, reason, exact SHA, verification and incident window. Restore protection immediately and require a clean post-repair run before resuming releases.

Hosted branch protection and status registration are **pending owner action**. Confirm entitlement and Actions minutes before enabling. [Workflow](../../.github/workflows/phase4b-ci.yml) · [GitHub ruleset options](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets)

## Reproduce local verification

```bash
pnpm install --frozen-lockfile
pnpm audit
pnpm lint
pnpm typecheck
pnpm test tests/unit/auth-return-path.test.ts tests/unit/supplier-admission.test.ts \
  tests/unit/supplier-listings.test.ts tests/unit/operator-environment.test.ts \
  tests/unit/vercel-foundation-config.test.ts tests/unit/password-readiness.test.ts \
  tests/unit/categories.test.ts
bash scripts/verify-phase4b.sh all
```

Install Node 26.8.2, pnpm 12.29.0, PostgreSQL server/client tools, OpenSSL and rsync on Linux. Install Chromium and its OS dependencies via the locked Playwright version for `browser` and `all`. CI runs `integration`; local verification can run `browser` or `all`. Set `PHASE4B_PG_BIN` for an alternate PostgreSQL binary directory and `PHASE4B_APP_PORT_OFFSET` if local application ports are occupied. The harness builds a clean source snapshot before starting the servers, ignores inherited provider configuration and dotenv files, and uses separate UTF-8 integration and browser databases. The application runs with a restricted runtime role. The test owner handles schema and synthetic fixtures. A third, non-superuser role provisions the historical child database. The runner prints its evidence location and shuts down its disposable services on exit. Logs/screenshots stay local. The CI secret check uses the tracked snapshot and incoming commit range and keeps detector output out of the workflow log.

## Cost and incident controls

- Vercel $5 project and $10 team pause and Neon $10 notification-only were historically recorded. Current settings, limits, recipients, actual spend and alert delivery are **unverified**. Verify project/organization scope, pause consequences, Neon compute min/max, autosuspend, retention, quota and headroom before hosted work. Check Vercel regional execution and Neon egress as traffic expands. [Historical cost controls](launch/phase-1-infrastructure-and-accounts/01_INFRASTRUCTURE_COST_AND_SECURITY_CONTROLS.md)
- The tracked schedule specifies transactional email every 20 minutes. Verify remote schedule state and confirm delivery caps and sender restrictions in an approved window. Preserve bounded outbox lease, retry and dispatch limits and avoid high-frequency probes or unbounded retries. Public listing reads are gated, but enabled category and global discovery can read all matching published revisions. Scope rollout and measure volume before broadening it. [Schedules](../../vercel.json) · [Audit risk register](phase-4a-technical-audit.md)
- For an incident, preserve the affected deployment SHA, ledger and sanitized audit history. Follow the release-owner decision for closing admission/publication, pausing email, or reverting a compatible build. Restrict credential handling to authorized owners and confirm recovery through the original entry points before reopening.

## Phase 4B verification and handoff

| Finding | Previous issue and correction | Local evidence and residual risk |
| --- | --- | --- |
| S-01 · High | GitHub `main` lacked CI and enforced branch protection. Added pinned, read-only Actions jobs and documented the rule settings. | **Locally verified.** Frozen pnpm 12.29.0 install, audit, actionlint and redacted Gitleaks passed. **Hosted execution and protection unverified.** Owner must register observed checks and apply the rules. |
| S-02 · High | A missing nomination could expose general intake when the legacy switch was enabled. Hosted policy now fails closed and requires explicit local or production eligibility. | **Locally verified.** Production configuration unit matrix, direct PostgreSQL-backed calls and genuine WebAuthn logic in Chromium with a virtual authenticator. No production admission values or nominations were applied. |
| D-01 | A build with publication disabled could prerender category pages that stayed stale after runtime enabled publication. The public catalogue waits for request time before checking flags. | **Locally verified.** The closed build served runtime-enabled hotel and attraction fixtures across the landing, both search surfaces and canonical detail. Returned drafts, withdrawal, suspension and disabled runtime had the expected privacy or visibility behavior. The existing unbounded published-revision read when enabled remains a scale risk. Hosted rollout is unverified. |
| D-02 | The audited source already accepted ordinary offer UUID/version links. The actual gap was package comparison and its review state. The allowlist now covers them, validates offer identifiers/versions and rejects ambiguous paths. | **Locally verified.** Exact offer signed-out redirect and ownership through HTTP, real package sign-in return through Chromium, and unit URL-validation cases. Hosted authenticated behavior is unverified. |
| D-07 | Shared state, encoding, compiler/entry-point and readiness issues impeded consistent tests. The harness creates isolated UTF-8 databases, builds first and waits for its own server. | **Locally verified.** PostgreSQL 18.6 fresh and 039→040 migration, once-only ordered ledger, preserved Nepali fixture data, runtime allow/deny checks and isolated suite cleanup. GitHub’s PostgreSQL 16 runner setup remains unverified until a hosted run. |
| D-08 | Historical guides contained different deployment and schema checkpoints. This runbook records source, build, profiles, recovery and owner actions. | **Delivered.** See the environment matrix and owner checklist for the remaining hosted verification. |

The independent source review confirmed request ownership, supplier tenant isolation, basic-member exclusions, operator grant and recent assurance requirements, self-review denial, publication eligibility and the bound voice proof rules. It found an uppercase UUID return-path regression during implementation. The matcher was corrected and the uppercase request UUID is covered in the unit suite. The reviewer identified no other confirmed access-control regression. Live contact delivery, ingress and physical authenticator behavior remain unverified. The breach lookup timeout and failure were verified with mocks for S-07 and the generic retry guidance was reviewed in source. S-05 hosted ingress, mail and restore checks remain unverified.

### Files changed

| Path | Purpose |
| --- | --- |
| `.github/workflows/phase4b-ci.yml` | Pinned dependency, build, test and secret-scan jobs. |
| `.env.example`, `docs/production/environment-variables.md` | Admission and runtime publication configuration reference. |
| `src/server/supplier-onboarding/config.ts` | Explicit hosted admission modes and exact nomination checks. |
| `src/server/listings/public-supplier-listings.ts` | Request-time evaluation of the public catalogue policy. |
| `src/server/auth/return-path.ts`, `src/app/(marketplace)/account/travel-requests/[id]/package-quotations/page.tsx` | Strict quotation return paths and package review continuation. |
| `scripts/verify-phase4b.sh`, `tests/support/foundation.ts` | Disposable UTF-8 test setup, build prerequisite, readiness and cleanup. |
| `tests/unit/supplier-admission.test.ts`, `tests/unit/auth-return-path.test.ts`, `tests/unit/password-readiness.test.ts` | Policy matrix, return-path validation and mocked password screening regression coverage. |
| `tests/integration/supplier-onboarding.test.ts`, `tests/integration/customer-comparison.test.ts`, `tests/integration/release-migrations.test.ts` | Direct calls, authenticated and cross-owner HTTP behavior, upgrade and role verification. |
| `tests/foundation-browser/package-quotations.spec.ts`, `tests/foundation-browser/supplier-listing-publication.spec.ts` | Signed-out package continuity, booking-closed publication journey, runtime gates and withdrawal. |
| `docs/RECOVERY_PROGRESS.md`, `docs/production/phase-4b-release-readiness.md`, `docs/production/phase-4c-profile-prompt.md` | Recovery evidence, owner approval checkpoint and next-phase brief. |

No migration or application dependency was added. Verification used public registry and scanner downloads and a read-only GitHub ref comparison. Phase 4B incurred no new expected provider costs. Standard GitHub Actions usage would count toward the repository’s existing plan after activation. Source changes remain local and uncommitted.

See the [recovery tracker](../RECOVERY_PROGRESS.md) for command results and browser evidence and the [Phase 4C implementation prompt](phase-4c-profile-prompt.md) for the next owner checkpoint.
