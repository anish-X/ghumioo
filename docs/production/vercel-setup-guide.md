# Vercel setup for Ghumioo accounts

## Current project and protected staging

Use the existing Next.js project `ghumioo` on Vercel Pro and its protected custom pre-production target `staging`. The canonical staging hostname is `https://staging.ghumioo.com`. Use Vercel Authentication and review generated aliases under the same protection. Cloudflare remains responsible for domain DNS. The intended production domain is `https://ghumioo.com`. The previously evidenced public deployment alias is `https://ghumioo.vercel.app`. Verify the owner-approved production domain assignment and canonical auth origin in the dashboard before a future rollout.

Keep the existing Git deployment guard in `vercel.json`. Use the reviewed source manifest, approved Node version and package-manager/lockfile pair, and `pnpm build --webpack`. Historical setup advice to import a new project, set up ordinary Preview as staging or assume Node 24 is superseded. Earlier project inspection recorded Node 26.x. The reviewed Phase 3A hosted export used the Phase 2C.1 package manager and lockfile. The current committed package-manager discrepancy needs owner disposition before the next clean deployment. [Git inventory](phase-6/6.3R3B0-acceptance-and-sms-readiness/02_GIT_BASELINE_AND_CHANGE_INVENTORY.md)

## Data and email

Verify the exact authorized Neon branch and pooled runtime identity before configuring or deploying. Keep the direct maintenance connection off Vercel and run migrations separately. Use the names and boundaries in the [database guide](database-migration-guide.md) and [environment inventory](environment-variables.md).

Resend remains the transactional provider and Zoho Mail receives approved replies. Maintain domain-scoped sending credentials and DNS verification, record the approved sending identity and Reply-To, and confirm click tracking is off for account links. The one-time staging-only Resend setup is closed. Use the phase audit for the current verification limits and preserve deployment protection. [Phase 3A evidence review](phase-6/6.3R3B0-acceptance-and-sms-readiness/01_PHASE_3A_INDEPENDENT_ACCEPTANCE_AUDIT.md) · [Resend SMTP](https://resend.com/docs/send-with-smtp)

## Scheduling and release procedure

The previously suggested Cron setup is superseded for protected staging. Repo and reviewed staging procedures use a closed guarded route and finite authorized runs. The retained ordinary Vercel email GET has a separate Cron secret and canonical host check. Any permanent schedule needs a separate target, authentication and operational approval after simulated load, pause, recovery and missed-run verification. [Scheduling and operator review](phase-6/6.3R3B0-acceptance-and-sms-readiness/09_HOSTED_SCHEDULING_AND_WEBAUTHN_READINESS.md)

Prior to an authorized deployment, run typegen/TypeScript, ESLint, the production Webpack build, the full simulated integration and browser suites against disposable databases, then compare the reviewed files and deployed manifest. On staging, verify protection across canonical and generated URLs, canonical account links and all closed switches. Use approved test identities only through normal protected access. [Owner deployment checklist](owner-deployment-checklist.md)
