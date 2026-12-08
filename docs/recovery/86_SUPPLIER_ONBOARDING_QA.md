# Phase 5A verification

**5 December 2026, Nepal time.**

## Normal development application

Ran `pnpm dev:setup` and `pnpm dev:diagnose` against the project-owned development cluster and the running `pnpm dev` and `pnpm dev:mail` processes. Configuration and email delivery were verified independently. Browser flows registered disposable users, received actual verification and password reset mail, restored the supplier application entry after sign-in, updated profiles, signed out, and opened the same saved travel and supplier drafts in separate sessions. A verified platform operator reviewed, suspended and reinstated organizations and a disposable customer. Existing supplier owners opened their workspace through the public Partner sign in action.

The normal environment continued to save private drafts with supplier submission closed. Successful submission, correction, approval and organization creation used the explicitly enabled isolated environment.

## PostgreSQL and security

Migration 004 upgraded the existing development and test databases. All four migrations and restricted grants also applied to a fresh database in the project-owned PostgreSQL cluster. The PostgreSQL suite exercises owner and reviewer access boundaries, private correction revisions, suspended applicants, revoked memberships, expired sessions, malformed inputs, mass assignment, concurrent saves and approvals, replay-safe transitions, duplicate business handling, and audit failure rollback. Direct HTTP checks cover private cache headers and denied route responses.

## Regression results

| Command | Result |
| --- | --- |
| `pnpm lint` and `pnpm typecheck` | Passed |
| `pnpm test` | 61 passed |
| `pnpm build --webpack` | Passed |
| `pnpm test:integration` | 17 passed |
| `pnpm test:bidding:integration` | 4 passed |
| `pnpm test:supplier:integration` | 5 passed |
| `pnpm test:foundation:browser` | 9 passed |
| `pnpm test:bidding:browser` | 3 passed |
| `pnpm test:supplier:browser` | 3 passed |
| `pnpm exec playwright test --workers=3` | 146 passed |

The route sweep covered 14 category landings and result pages, 59 canonical listings with query-free canonical metadata and fixture noindex, 59 stale-slug redirects, 11 destinations and the unknown-listing 404.

## Visual and accessibility coverage

The Chromium review used 1440 × 900, 1280 × 800, 768 × 1024, 390 × 844, 360 × 800, 320 × 568, 360 × 450 and 667 × 375 across the landings and application. The browser tests cover keyboard focus on wizard steps, review-dialog focus return, touch controls, long English and Nepali text, public image fallbacks, denied workspaces and suspended organizations. The final combined browser run reported zero targeted axe violations and zero document overflow in 65 sampled states. The dedicated captures also include profile, saved travel plans, application status, business profile, organization switching and team access.

Early checks surfaced an overlong business heading, a label-to-accessible-name mismatch, and drivers interacting with fields from the outgoing route during streamed navigation. Headings wrap, accessible names preserve the visible actions, and the tests wait for the destination screen and page title before checking it.

The screenshot comparison uses the before captures from the normal app. The desktop and phone workspace and the operations queue were also inspected directly. The referenced owner screenshots were unavailable. The narrowest phone layout requires scrolling to reach the complete planner and final action. Physical devices, assistive technology and external email delivery remain unverified.

[Verification evidence and command logs](../../references/recovery/supplier-onboarding/verification/) · [Rendered screens](../../references/recovery/supplier-onboarding/after/) · [Bidding comparison](../../references/recovery/supplier-onboarding/bidding-desktop-comparison.png) · [Supplier comparison](../../references/recovery/supplier-onboarding/supplier-desktop-comparison.png)
