# Phase 5UX implementation and verification

Verification ran on 7–8 December 2026, Nepal time. The reconstruction covers private portal entry, supplier work, platform operations, travel requests, anonymous comparison and exact-terms review. The public catalogue received targeted mobile navigation changes. The existing persistent demo and applied migrations were preserved. Phase 5C.4 remains pending owner review.

[Navigation diagnosis and design specification](160_PHASE_5UX_NAVIGATION_AND_DESIGN.md) · [Route audit](159_PHASE_5UX_ROUTE_AUDIT.md) · [Evidence](phase-5ux-evidence/README.md) · [Owner walkthrough](162_PHASE_5UX_OWNER_TESTING.md)

## Implementation decisions

- Native document navigation crosses from personal account to supplier or platform operations and into a chosen supplier organization. It uses the same canonical URL with or without client hydration. Private in-shell links can keep App Router transitions and their own pending state.
- Sharing the Better Auth token lookup within a render avoids repeated provider resolution. The database still revalidates each protected operation's actor, live session and authorization. The public session endpoint remains private and uncached.
- The supplier and operations shell uses shared layout and navigation with each role's own identity, actions, groups and width. Queue links resolve through their existing authorized routes.
- The supplier activity queue reuses the live grant and exact service projection. The composer adds service context and marks the draft total. The reviewed price and validity still come from server validation.
- The operations overview reuses the quotation queue's conflict predicate and capability for its exception counts. Its matching counts require geographic access. Offer selection oversight still has a separate grant. No commercial authority follows from the dashboard.
- The traveller request moves consent ahead of the matching journey and explains schedule inheritance. Anonymous offer cards, selected totals and status styles use the existing safe projections and exact prices.

## Browser performance

The baseline portal trace recorded 38–40 ms to the first request under the recorded conditions and an unannounced wait of 2,510 ms for operations and 4,014 ms for supplier workspaces. A 2,200 ms intentional route delay applies to both timings. The later browser test asserts first activation pending feedback while the destination response is held, the exact destination, a single document request and no alternate portal traffic. It also checks Back, Forward and reload. [Navigation diagnosis](160_PHASE_5UX_NAVIGATION_AND_DESIGN.md)

The initial after capture run sampled the warm and cold development application at 1440 × 900.

| Surface | TTFB | FCP | LCP at capture | Observed CLS | Next script transfer |
|---|---:|---:|---:|---:|---:|
| Supplier overview | 395 ms | 456 ms | 456 ms | 0.027 | 4.68 MB |
| Platform operations | 1,293 ms | 1,348 ms | 1,348 ms | 0.000 | 4.71 MB |
| Anonymous comparison | 1,438 ms | 1,524 ms | 1,524 ms | 0.003 | 7.72 MB |
| Trip review | 219 ms | 280 ms | 280 ms | 0.003 | 7.72 MB |

Some cold development queues exceeded 8 seconds for the first byte while Next compiled the route. These single samples include development scripts, cold compilation, and other traffic. Production field Core Web Vitals, production JavaScript transfer and INP were unmeasured.

The post-change browser run checked 46 rendered states at representative sizes. The four primary surfaces were sampled at 1920 × 1080, 1440 × 900, 1280 × 800, 1024 × 768, 768 × 1024, 390 × 844 and 320 × 568. All recorded pages fit the CSS viewport and had one main region. Twenty-one targeted axe scans completed with zero findings. A later desktop request-dashboard rerun also passed with one main, no overflow and no axe findings, bringing the dedicated scan count to 22. The persisted workflow tests separately checked their captured states. [Browser screenshots](phase-5ux-evidence/README.md)

## Security and accessibility

The navigation test checks that a traveller cannot open the supplier's deep link and observes private no-store headers. It exercises isolated browser profiles and the effect of signing out of a shared browser cookie jar. The existing integration and foundation suites cover session expiry, revocation, consent, supplier role and grant boundaries, pricing and immutable submissions, and staff authorization. The demo submission and review suites add service-schedule, anonymous disclosure, price agreement and concurrency coverage when their acceptance tests are enabled.

Keyboard verification includes the native compact supplier menu, link activation, focus on wizard steps and confirmations in the relevant browser suites. Touch was emulated with Chromium. The keyboard paths and axe checks give partial WCAG 2.2 AA evidence. Real-device testing, full assistive technology testing and a complete WCAG conformance evaluation remain open.

## Regression results

| Check | Result |
|---|---|
| `pnpm typecheck`, `pnpm lint`, `git diff --check` | Passed. |
| `pnpm test` | 201 passed across 18 unit files. |
| `pnpm test:integration` | 60 passed across eight files. An earlier attempt after the workspace restarted could not reach the dedicated PostgreSQL test cluster. The successful run used the restored cluster and the completed build. |
| `pnpm build --webpack` | Production compilation, TypeScript and route generation passed. |
| Storefront Chromium | 146 passed. |
| Foundation Chromium | 16 passed in the full run. The organization onboarding and membership touch case initially scanned before the streamed page title arrived. It passed on a focused rerun with the title readiness assertion. All 17 cases passed across the two runs. |
| Persistent demo navigation | Three passed. Includes controlled latency, one destination GET, compact keyboard and touch navigation, history, reload, and authentication isolation. |
| Persistent demo multi-service acceptance | Passed on the same persisted request across the initial run and resumed run. The browser created a four-service draft, saved independent schedules, submitted, consented, matched, and obtained supplier quotations. The resume passed the choice race, concurrent acceptance, anonymous responses and two-of-four exact total. The first run lost access to a Playwright response body after navigation. The test now captures the reply before releasing it and retains the independent response and UI assertions. |
| Persistent demo conditional tour | Passed on a fresh request. The supplier submitted a per-person quotation, then used the phone inbox to confirm proposed dates and exact terms. The traveller accepted NPR 5,100.00. The operator inspected the accepted version by reference. Another traveller was denied the private review, supplier quotation and oversight routes. |

## Exact files changed

The worktree contained prior Phase 5A–5C.3R changes at the start. The paths below describe the 5UX work, including files that were already untracked when the phase began.

| Area | Files |
|---|---|
| Supplier routes | `src/app/(business)/layout.tsx`, `src/app/(business)/supplier/page.tsx`, `src/app/(business)/supplier/[id]/layout.tsx`, `src/app/(business)/supplier/[id]/page.tsx`, `src/app/(business)/supplier/[id]/notifications/page.tsx`, `src/app/(business)/supplier/[id]/requests/customer/[opportunityId]/quotation/page.tsx` |
| Operations routes | `src/app/(operations)/operations/foundation/layout.tsx`, `src/app/(operations)/operations/foundation/page.tsx`, `src/app/(operations)/operations/foundation/acceptance/page.tsx` |
| Customer routes | `src/app/(marketplace)/account/page.tsx`, `src/app/(marketplace)/account/travel-requests/[id]/page.tsx`, `src/app/(marketplace)/account/travel-requests/[id]/quotations/page.tsx` |
| Authenticated layout and links | `src/components/authenticated/navigation.tsx`, `src/components/authenticated/private-link.tsx`, `src/components/authenticated/workspace-shell.tsx`, `src/components/authenticated/workspace-metrics.tsx`, `src/components/accounts/auth-requests.ts`, `src/components/accounts/session-controls.tsx` |
| Private workflow components | `src/components/operations/navigation.tsx`, `src/components/operations/quotation-oversight.tsx`, `src/components/supplier-onboarding/activity-queue.tsx`, `src/components/supplier-onboarding/workspace-nav.tsx`, `src/components/quotations/composer.tsx`, `src/components/quotations/customer-comparison.tsx`, `src/components/quotations/trip-review.tsx`, `src/components/travel-requests/request-editor.tsx`, `src/components/travel-requests/service-schedule.tsx` |
| Styles and storefront | `src/styles/globals.css`, `src/styles/tokens.css`, `src/components/marketplace/shell/category-navigation.tsx` |
| Server read contracts | `src/server/auth/authorization.ts`, `src/server/operations/overview.ts`, `src/server/opportunities/supplier.ts`, `src/server/quotations/oversight.ts`, `src/server/quotations/quotations.ts` |
| Browser tests | `tests/demo-browser/phase-5ux-navigation.spec.ts`, `tests/demo-browser/phase-5b.spec.ts`, `tests/foundation-browser/foundation.spec.ts` |
| Documentation and captures | `.gitignore`, `docs/COMPONENT_INVENTORY.md`, `docs/DESIGN_SYSTEM.md`, `docs/ROUTE_MAP.md`, `docs/RECOVERY_PROGRESS.md`, `docs/recovery/159_PHASE_5UX_ROUTE_AUDIT.md`, `docs/recovery/160_PHASE_5UX_NAVIGATION_AND_DESIGN.md`, `docs/recovery/161_PHASE_5UX_VERIFICATION.md`, `docs/recovery/162_PHASE_5UX_OWNER_TESTING.md`, and the index and named captures under `docs/recovery/phase-5ux-evidence/` |

## Remaining product scope

The marketplace inventory, bidding and acceptance work remain fixture-backed. My Trips and Wishlist are holding pages. Agency RFQs, payment and booking journeys are planned separately. The design pass preserved the dedicated layouts for all 14 categories. The census sampled available records and current routes. It did not exhaust every fixture, empty/error combination, archived category composer, independent restricted staff setup, or operating system and browser pairing. Workspaces distinguish historical and current data within the existing authorized queues. Aggregate supplier acceptance and staff selection counts were not added to the overview.
