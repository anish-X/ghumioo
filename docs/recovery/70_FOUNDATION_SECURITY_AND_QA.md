# Phase 4A security and verification

**4 December 2026, Nepal time.** Verification uses the Webpack production build, disposable PostgreSQL 18.6 databases with separate application and migration identities, and a loopback SMTP catcher. Browser evidence uses Chromium. These checks exercise the implemented boundaries and leave production operations and independent security review open.

| Check | Result and coverage |
| --- | --- |
| `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build --webpack` | All four commands passed. Lint excludes the pre-existing, gitignored reference archive. All 61 storefront unit cases pass. |
| `pnpm test:integration` | Eight PostgreSQL integration cases cover verified registration, invalid login and account enumeration responses, expiry, sign-out, revocation, session restoration across a process restart, reset tokens and recovery, rate limits, protected routes, ownership, mass assignment, cross-tenant isolation, revoked access, suspension, invitations and audit. The cap holds during competing auth requests. Two simultaneous invitation issuances or redemptions yield one successful mutation. A forced audit failure rolls back its associated domain change. |
| Disposable database recovery | Applied two versioned migrations and runtime grants. A custom-format `pg_dump` restored into a second disposable PostgreSQL database. Thirteen foreign keys validated. A restored verified owner authenticated with the restricted application role and opened the scoped workspace. Re-running migrations made no changes. Administrator bootstrap granted the role once and created one audit event across two invocations. |
| `pnpm exec playwright test --workers=3` | All 146 existing Chromium cases passed with the Wishlist assertion updated for the current unavailable state. Categories, destination discovery, category search, filters and sorts, selection, NPR estimates, example reviews and touch interactions exercised. |
| Full route and metadata sweep | All 14 category landings and results, 11 destinations and 59 product canonicals returned 200. All 59 product pages kept query-free canonical metadata and fixture noindex. All 59 stale slugs redirected permanently to the correct product. The unknown product returned 404. |
| `pnpm test:foundation:browser` | Three Chromium journeys and 14 axe scans passed with zero reported violations and zero horizontal document overflow in the sampled states. Covers email verification, protected profile edits, sign-out, charter return, private invitation join, platform provisioning and password recovery. |

[Verification logs, screenshots and route matrix](../../references/recovery/marketplace-foundation/)

## Visual and accessibility coverage

New account and organization routes use the existing Ghumioo typography, controls, focus styles and marketplace shell. Account forms are single column at phone width. Organization data wraps and its forms stack. Desktop keyboard access and phone touch access use the ordinary menu entries. Captures include 1440 × 900 desktop, 768 × 1024 tablet and 390 × 844 touch emulation. The existing Phase 3E storefront is the shell baseline. Dedicated account and organization screen references were unavailable, so this record asserts local visual and functional checks. Physical devices and assistive-technology sessions remain unverified.

During verification, the first test launch waited on the wrong SMTP event. The corrected harness listens to the underlying network server and receives real local email. The existing Wishlist test previously expected copy that implied sign-in was unavailable and was updated for the unchanged Wishlist capability. A mobile assertion was narrowed to the form alert because Next.js also exposes a route announcer. The recovery browser check revealed a form navigation timing issue. The test waits for the recovery screen before entering the email. Authentication forms declare POST explicitly and keep the submit button disabled until the client handler is ready.

## Production setup and remaining work

- Configure a canonical HTTPS origin, a database with verified TLS and separate runtime/migration roles, and a trusted ingress that overwrites the client IP header and prevents direct access to the application origin. Use a secret store for the Better Auth key and credentials.
- Connect a trusted implicit-TLS SMTP service, verify sender/domain configuration and delivery, and monitor failures. All Phase 4A email evidence uses loopback SMTP. External delivery and public HTTPS cookie behavior remain unverified.
- Redact auth query strings and reset-token path segments, Cookie and Set-Cookie headers, request bodies, and invitation results at proxies, observability systems and support tooling. Sensitive auth traffic is uncached and uses a no-referrer policy on token routes.
- Establish operator grant/revocation, incident response, audit access and retention, restore objectives, email abuse monitoring, and stronger operator authentication before public launch. The local database drill does not establish production recovery readiness. Production deployment was outside the milestone.
- Direct booking, customer requests, quotes, agency RFQs, payments and live supplier inventory remain later milestones. [Phase 4B scope](71_PHASE_4B_CUSTOMER_BIDDING_PLAN.md)
