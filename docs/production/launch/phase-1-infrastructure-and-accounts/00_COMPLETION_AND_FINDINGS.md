# Launch Phase 1 owner review

16 December 2026, Nepal time. The initial limited release remains **NO-GO**. Neon Launch and the 70 CU-hour project quota configuration are verified. Staging still runs the existing Singapore artifact with migrations 001–034 and the Resend canary paused. Production has a separate, reachable Neon database with zero application tables and no restricted application login. Vercel has zero production-scoped project variables in the inspected inventory. The current deployed production revision exits before initializing Better Auth when `DATABASE_URL` is missing.

At intake, local `main` was clean at `208706dd84dddc4b5305057c660d66d381a1b7e6`, tree `2aac57f792c1f31cbf3ad3df544bb7f7566b592d`, 11 commits ahead of the local `origin/main` ref at `440be0d`. The 1C.2 reports and Phase 6/recovery tracker updates were committed in that HEAD. The disabled staging candidate is still `4a58f562a14ff17fd5aed1d14a42336a44b53be8`, tree `e1c01b17d82521c85b2a9241d8baf5d2a8f7de9e`. The archived 034 application is `c5a34964bec301835804019bff5f8cf3e107da21`. Local launch hardening is a later change for review and future release selection.

## Decisions

| Gate | Decision | Scope and evidence |
| --- | --- | --- |
| Neon Launch verification | GO | Organization API returned `launch`. |
| Compute quota enforcement configuration | GO | Project setting is 252,000 weighted compute seconds per period. Exhaustion behavior is provider-documented. No live exhaustion test. |
| Endpoint compute limits | NO-GO | Both endpoints and project defaults currently allow 8 CU. |
| Neon recovery coverage | UNVERIFIED | Six hours configured. Usable point and isolated access pending. |
| Recovery rehearsal | NO-GO | Recovery target, isolation and creation approval pending. |
| Vercel spending safeguards | NO-GO | Live team budget is $200 with pausing off. Project budget and its proposed $5 threshold remain pending. |
| Public API abuse protection | NO-GO | Durable application controls exist. Edge policy, registration bot protection and hosted thresholds still require verification. |
| Sparrow dynamic-IP security | NO-GO | Provider safeguards and restricted token custody pending. |
| Sparrow provider connectivity | UNVERIFIED | Prior probes were refused. Acceptance of the new declaration remains pending. |
| Staging migration | NO-GO | Recovery and fallback gates plus separate migration and grant approval. |
| Protected staging deployment | NO-GO | Migration, grants, protection and independent deployment approval pending. |
| Production database readiness | NO-GO | Empty application schema and no restricted role. |
| Production authentication configuration | NO-GO | Required production environment and canonical origin decision pending. |
| Production account services | NO-GO | Database, configuration and release gates pending. |
| Email verification and recovery | NO-GO | Local lifecycle and historical staging canary have evidence. Production workflow and finite canary remain gated. |
| Administrator bootstrap readiness | GO | Existing audited provisioning is ready for local use. Production identity, database and execution approval remain pending. |
| Administrator privileged authentication | NO-GO | WebAuthn exists for local use. Hosted operator access is closed in source. |
| Supplier onboarding readiness | NO-GO | Local lifecycle exists. Hosted release, strong operator auth and verified-contact submission gate remain. |
| Tenant isolation | GO | For the locally verified membership and authorization model. Fresh hosted cross-tenant smoke remains pending. |
| Tours & Experiences listing implementation readiness | GO | Ready to scope implementation on the existing model. Supplier listing editor, publication and enquiries are missing. |
| Limited public launch readiness | NO-GO | Production auth, administrator operations, moderated listings and a verified enquiry workflow remain. |

## Owner decision packet

1. Review the independent infrastructure proposals for Neon compute sizing, retention, branch protection, usage alerts and Vercel project budget. Approve each selected change with the availability trade-offs specified in the [cost and security report](01_INFRASTRUCTURE_COST_AND_SECURITY_CONTROLS.md).
2. Name the recovery operator and confirm the available provider restore point and access isolation. Review the temporary branch and compute, cost envelope and cleanup authority, plus the existing deployment fallback. Migration, runtime grants and deployment require later explicit decisions based on actual rehearsal results. [Staging approval sequence](03_STAGING_RECOVERY_MIGRATION_AND_RELEASE.md).
3. Confirm the intended public auth hostname and review the proposed mobile-unverified account capabilities. Production database, secret installation, deployment, email canary, administrator grant and registration are distinct later approvals. [Production preparation](04_PRODUCTION_ACCOUNT_SERVICE_READINESS.md) · [Administrator procedure](05_ADMIN_SUPPLIER_AND_TOUR_LAUNCH_HANDOFF.md).
4. Record Sparrow’s answer to the submitted declaration alongside the provider checklist. A subsequent connectivity request and any charged SMS canary need distinct authorization. [Sparrow checklist](02_SPARROW_DYNAMIC_IP_SECURITY.md).

## Milestone mapping and activity

Launch Phase 1 continues 6.3R.3B.1C.2 recovery and disabled staging work, carries forward the 6.3R.3A controlled email pattern and keeps 6.3B.3B.1A/1B contact and notification controls. Launch Phase 2 first verifies hosted WebAuthn and secure supplier operations, reusing the existing Phase 4 foundation and Phase 6 authorization. The following product milestone adds moderated Tours & Experiences listings and enquiries. Phase 6.3R.3B.1C.3 live SMS remains an independent provider milestone. Payments, automated bookings and fulfilment, bidding activation, B2B RFQs and settlements remain separate.

Hosted changes, deployments, recovery resources, provider messages and email/SMS credits consumed by this checkpoint were all zero. The hosted SQL inspections were read-only and woke existing computes, which use normal metered Neon compute. The usage sample shows project consumption during the new Launch period and does not attribute all usage to this inspection. No new purchase or committed expenditure was authorized. The private Sparrow token file was outside the review.

## Local verification

Node 26 route type generation and TypeScript, scoped ESLint, production Webpack build, two focused PostgreSQL auth integration cases and one Chromium password recovery journey passed. The integration case verified the first three requests rotate the challenge, the fourth preserves the third, and known and unknown recipients receive the same successful response. Chromium verified the normal sign-in, recovery, mail sink, reset and account-entry journey with axe and overflow checks at 768 × 1024. The reset screenshot was reviewed. Desktop and phone presentation remain covered by prior evidence. The new work changes server controls only. The initial sandboxed build and TCP listener failed. The approved local-only retry completed successfully and stopped the disposable PostgreSQL cluster.
