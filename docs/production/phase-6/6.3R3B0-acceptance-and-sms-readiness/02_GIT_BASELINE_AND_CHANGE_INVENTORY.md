# Git baseline and change inventory

| Item | Verified state |
| --- | --- |
| Starting and current HEAD | `dfcee6616aef94756c6453bf39fc5f58deb84a41`, tree `073eb876eb8c643930217f9d65302dfc0667771b` |
| Accepted Phase 2C.1 parent | `ccfbfadce5dbc43fa65f97ac0510e4b40c5fa6e4`, tree `8fe7ced06153d0534add7fad76e8a563fb9c2684` |
| Branch and observed local remote-tracking reference | `main` was six commits ahead of local `origin/main` at `440be0df55412664a0338dca75071d455389c13d`. No fetch or remote mutation performed. |
| Initial index, worktree and visible untracked files | Clean by porcelain v2. All new changes for this checkpoint are unstaged or untracked. Historical Phase 3A evidence and the AI handoff were present as ignored owner-local material. |
| Migration and dependency changes during audit | Zero. The candidate has migration 034 as tip. Both package files are preserved byte-for-byte from HEAD. |

## Phase 3A attribution

Phase 3A's reported start/end revision reflects the historical execution. Git reflog confirms a later commit, `dfcee66`, directly on `ccfbfad`. The historical staging export reportedly kept the parent package manager and lockfile and used a separate source manifest. Commit `dfcee66` is the recoverable current source anchor. Exact equality between its complete contents and the historical hosted export is unverified.

The 14 paths in the historical source scope are `docs/PHASE_6_HANDOFF.md`, `docs/RECOVERY_PROGRESS.md`, `src/app/api/auth/[...all]/route.ts`, `src/app/api/internal/email/route.ts`, `src/server/auth/availability.ts`, `src/server/auth/lifecycle.ts`, `src/server/database/environment-config.ts`, `src/server/email/outbox.ts`, `src/server/email/staging-canary-config.ts`, `src/server/email/staging-canary.ts`, `src/server/email/worker.ts`, `tests/integration/staging-email-canary.test.ts`, `tests/integration/staging-email-dispatch.test.ts` and `tests/unit/vercel-foundation-config.test.ts`.

The same commit added two historically unrelated paths. `package.json` pins pnpm 12.29.0 in place of 11.6.0. `pnpm-lock.yaml` adds 204 lines in a second YAML document for the package-manager engine, including `pnpm` and `@pnpm/exe` with platform snapshots. The application dependency document is unchanged. Git establishes the commit that introduced both changes and their exclusion from the reported staging export, with no reliable evidence for the process or person that created the earlier local edits. Their inclusion is a confirmed checkpoint attribution discrepancy. Git metadata offers insufficient evidence to attribute it to an AI or infer intent. Keep both changes in history as found and have the owner decide whether to retain the pin or correct it in a later dedicated toolchain commit.

## Phase 3B.0 files and proposed boundaries

| Proposed commit after approval | Exact paths |
| --- | --- |
| `fix: restore native Node local account entry points` | `scripts/dev-diagnose.mjs`, `scripts/local-demo.mjs`, `scripts/local-mail.mjs`, `tests/unit/local-entrypoints.test.ts` |
| `fix: bind registration to the latest pending mobile number` | `src/server/auth/lifecycle.ts`, `tests/integration/contact-verification.test.ts` |
| `docs: reconcile Phase 3A and record Aakash SMS readiness` | `.gitignore`, `docs/PHASE_6_HANDOFF.md`, `docs/PRODUCT_REQUIREMENTS.md`, `docs/RECOVERY_PROGRESS.md`, `docs/production/authentication-recovery-report.md`, `docs/production/database-migration-guide.md`, `docs/production/deployment-readiness.md`, `docs/production/environment-variables.md`, `docs/production/owner-deployment-checklist.md`, `docs/production/vercel-setup-guide.md`, and these twelve Markdown files in the dedicated Phase 3B.0 directory. |
| Local handoff | `docs/AI_HANDOFF.md` updated in place under its existing ignore rule. The tracked portable handoff contains the publishable checkpoint. |

The narrow ignore exception makes the redacted Phase 3B.0 packet reviewable without changing the owner-held status of prior Phase 6 evidence. The filenames match the requested deliverables.

Recover from a fresh checkout of `dfcee66` and apply or review the three proposed groups separately. Archive the owner-held 2C.1/3A evidence privately. The correction requires no database rollback and can be reverted independently after review. A return to `ccfbfad` omits Phase 3A guarded dispatch changes. Keep production and staging pinned to their approved deployments until a separate deploy decision. Confirm any build from a clean toolchain and its source manifest before promotion. Preserve canary ledgers, closed controls, existing data and the original demo.
