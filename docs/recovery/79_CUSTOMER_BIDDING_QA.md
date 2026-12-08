# Phase 4A.1 and 4B verification

**5 December 2026, Nepal time.** Verification used the normal development application for account recovery and a real gated draft. The isolated integration and browser suites used the Webpack build, a dedicated PostgreSQL database and loopback SMTP. Submission was explicitly enabled only in the isolated bidding suites.

| Check | Final result |
| --- | --- |
| `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build --webpack` | Passed. The unit suite ran 61 tests. |
| `pnpm test:integration` | 12 passed. Includes owner and non-owner reads and mutations, valid and revoked sessions, invalid data, persisted recovery after restart, concurrent edits, retry-safe submission, cancellation, abuse controls and audit rollback. |
| `pnpm test:bidding:integration` | 4 passed. |
| `pnpm test:foundation:browser` | 6 passed. Registration, verification, sign-in, profile updates, password reset, organizations, platform operations, both public landings, authenticated handoff, the full wizard, draft refresh, submission and cancellation. |
| `pnpm test:bidding:browser` | 3 passed. Covers the landings, end-to-end bidding and the large charter touch handoff. |
| `pnpm exec playwright test --workers=3` | All 146 storefront cases passed. |
| Storefront route sweep | 14 category landings and results, 59 canonical listings with query-free canonical metadata and fixture noindex, 59 stable stale-slug redirects, 11 destinations and one unknown-listing 404. |

Normal development browser checks covered disposable registration, actual SMTP delivery, verification, sign-in and sign-out, persisted profile edits, alternate canonical origin guidance, verified administrator provisioning, organization review and eligibility, invitation redemption, role management, customer and organization suspension and reinstatement, membership revocation, and revoking another live session. A separate Next development process retained its session and profile across a controlled restart on the same development database. The normal development app saved a private trip through all five steps and restored its review on refresh with submission closed.

The first passes identified outdated assertions for the pre-recovery holding pages, a missing charter-region status line, and an overly specific locator for a labelled native select. The status line was restored to the charter summary. Tests now exercise the intended new destinations and generated names. The initial sandboxed build returned an invalid TypeScript worker response. The local Webpack build with normal subprocess permissions passed.

## Responsive and accessibility evidence

Chromium checked 1440 × 900, 1280 × 800, 768 × 1024, 390 × 844, 360 × 800, 320 × 568, 360 × 450 and 667 × 375. The 14 account scans and 29 landing and bidding scans reported zero targeted axe violations and zero horizontal document overflow. Visual inspection covered the desktop and phone opening screens, desktop planner and phone review. Keyboard input changed the budget slider and focus followed wizard steps. Touch emulation covered supplier application status, account navigation and the charter flow.

[Account recovery screenshots and logs](../../references/recovery/account-recovery/) · [Landing captures](../../references/recovery/bidding-supplier-design/) · [Bidding captures, command logs and route sweep](../../references/recovery/customer-bidding/)

The dedicated owner screenshots were unavailable. The designs are reviewed against the owner's written brief and prototype. Physical devices, assistive technology sessions, external mail delivery and public deployment remain unverified. Supplier application submission and matching are outside this milestone. Real submission remains closed pending operational approval and retention decisions.
