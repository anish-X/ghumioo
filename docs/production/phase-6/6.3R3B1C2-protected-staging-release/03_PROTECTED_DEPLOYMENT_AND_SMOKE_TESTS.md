# Checkpoint C · Protected deployment and smoke tests

**Blocked before authorization.** Current Vercel information and perimeter checks apply to the existing deployment. A candidate deployment and its application smoke tests are pending.

| Item | Current observation |
| --- | --- |
| Vercel team and project | Ghumioo `team_eGMXjD6RB6cQ9U4DQvTwqRWD`, project `ghumioo` `prj_dqznzDyew3zKTwnZpEAh6aMO2nq4`. |
| Staging environment | `staging` `env_Yr7mcobwCGP0imL49J83VWH2hIfd`, verified custom domain `staging.ghumioo.com`. |
| Current staging | `dpl_AMepqdV7rSJdjkGWwvF2r2CjaUeq`, READY in `sin1`. |
| Current production | `ghumioo.vercel.app` resolves in Vercel to READY deployment `dpl_BP2aXW9AsCt6rEFx95ZmZjpMavNj`, matching the recorded baseline. |
| Protection | Without an authenticated browser, GETs to `/login`, `/register`, `/partners/apply`, `/account`, `/account/security`, `/supplier`, `/api/account/session` and `/categories/hotels-stays` returned 302 to Vercel. Redirects were left unfollowed. This verifies the perimeter on the canonical alias. |
| Scoped settings | Decryption-disabled metadata lists seven variables scoped exclusively to the custom environment. The keys are `AUTH_FROM_EMAIL`, `AUTH_MAIL_KEY`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `DATABASE_URL`, `GHUMIOO_DEPLOYMENT_STAGE` and `GHUMIOO_STAGING_DATABASE_HOST`. Staging-scoped registration, live providers, rehearsal, dispatch and cron keys were absent from that list. |
| Cron and automation bypass | Current project connector metadata omits both inventories. The saved CLI token got HTTP 403 from the authenticated project API. Prior closeout recorded zero bypass entries and zero crons. Committed configuration contains no cron definitions. Authoritative current counts need an owner-permitted read in Vercel. |
| Git trigger | Vercel is linked to `anish-X/ghumioo`. Candidate `vercel.json` disables Git auto-deployments and there are no committed Actions workflows at this revision. Effective remote trigger overrides and branch rules were not fully surfaced. The proposed release uses a manual staging target, with no Git push. |

The exact candidate passed the local production build, TypeScript, scoped ESLint and 36 focused checks. Its built prerender manifest lists all 14 category landings. The prior owner observed registration closure on the same staging deployment. The current session verified the Vercel perimeter and scoped names. Fresh protected app and signed-in journeys remain pending. No production secret values were requested.

## Prepared release method

After successful Checkpoint B and separate owner authorization, create a new clean export of the exact candidate and record its artifact digest. Use existing Ghumioo Vercel project linkage and explicitly select `staging` with the pinned CLI invocation `vercel deploy --target=staging`. Record the verified source revision and archive digest as deployment metadata. Verify the linked team, project, custom environment, region, configuration scopes, deployment protection and fallback before upload. Preserve the existing canonical alias and Singapore runtime. Use the platform build from the source archive and frozen lockfile. Confirm the resulting build status, ID, artifact provenance, region, protection, alias and unchanged production identity. This plan uses the custom-target release command. [Vercel custom targets](https://vercel.com/docs/cli/target) · [Git configuration](https://vercel.com/docs/project-configuration/git-configuration)

## Pending hosted smoke tests

1. Obtain access using an existing approved Vercel-authenticated session. Use sanctioned synthetic customer and supplier accounts and avoid new registrations or email-triggering actions. Exercise sign-in, session persistence, sign-out or expiry, account security, closed registration, applicant authorization, account and supplier denial and cross-tenant isolation. Require owner participation for any account or browser session that is unavailable.
2. Confirm policy and queue counts, credential and schedule absence, fixture and rehearsal refusal and closed default execution. Any approved disabled-path request must leave zero real messages and unauthorized durable jobs.
3. Exercise all 14 canonical catalogue landings from normal navigation. Check representative product and destination links and account and supplier routes. Record actual URLs and focused desktop, tablet and phone evidence for the affected journeys.
4. Compare canary pause, seven admissions, seven acceptances, zero open, one retained queued `password_changed` notice and supplier dispatch state with the preflight aggregates. Preserve receipts and financial records.
5. Record exact deployment and production alias identities and sanitized results. A failed check stops further mutations. Use a separately approved compatible fallback with the admission boundary closed and forward data preserved.
