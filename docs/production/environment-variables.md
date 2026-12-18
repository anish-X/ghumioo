# Ghumioo environment variables

## Current protected staging

Use the existing `ghumioo` project and the exact custom target `staging`. Standard Preview guidance below applies to ordinary non-staging environments only.

| Scope | Variable names and behavior |
| --- | --- |
| Base | `GHUMIOO_DEPLOYMENT_STAGE=staging`, Vercel-provided `VERCEL` and `VERCEL_TARGET_ENV`, `BETTER_AUTH_URL=https://staging.ghumioo.com`, `DATABASE_URL`, `GHUMIOO_STAGING_DATABASE_HOST`, `BETTER_AUTH_SECRET`, independent `AUTH_MAIL_KEY`, `AUTH_FROM_EMAIL`. Use the pinned TLS pooler and restricted runtime role. Confirm region `sin1`. |
| Closed registration and transports | Generic `SMTP_URL`, `RESEND_API_KEY`, `CRON_SECRET`, `AUTH_OTP_SECRET`, archived Sparrow variable names, migration and test connections are forbidden on this profile. The generic `AUTH_REGISTRATION_ENABLED`, commercial intake, live OTP, hosted/live notifications, geographic verification and fixture flags must stay closed. Existing sign-in uses the active verified-email identity and does not require SMS. |
| Historical Phase 3A canary | The scoped variables are `GHUMIOO_STAGING_AUTH_EMAIL_` with suffixes `CANARY`, `DOMAIN`, `FROM`, `REPLY_TO`, `RECIPIENTS`, `START_MS`, `END_MS`, `MAX_ATTEMPTS`, `CHANGE_WARNING`, `CHANGED_NOTICE`, plus `GHUMIOO_STAGING_RESEND_KEY` and `GHUMIOO_STAGING_EMAIL_DISPATCH_HASH`. These 12 names belong to the removed temporary canary. All are guarded by the staging profile, window, database pause and allowlist. The exact Zoho Reply-To is required by the current staging validator. |
| Historical hosted worker rehearsal | `GHUMIOO_STAGING_REHEARSAL_DATABASE`, `GHUMIOO_STAGING_REHEARSAL_EXPIRES_MS` and `GHUMIOO_STAGING_REHEARSAL_BEARER_SHA256` scope the historical protected route to its dedicated simulated test database and short authorization window. Keep the rehearsal closed during any email canary. |
| Local OTP and supplier workers | Existing `GHUMIOO_OTP_LOCAL_SIMULATION`, `GHUMIOO_OTP_PROVIDER=simulated`, independent `AUTH_OTP_SECRET` and `GHUMIOO_NOTIFICATION_WORKER_LOCAL_SIMULATION` support isolated tests and simulated workers. Aakash SMS is the intended future live provider. No Aakash environment variable is implemented or authorized. |
| Production | Use the Production-only Neon and canonical account settings in the [Phase 1L owner report](phase-1l-owner-report.md). Production email starts closed. See the activation procedure below for the ongoing worker. |

[Current setup](vercel-setup-guide.md) · [Closure evidence](phase-6/6.3R3B0-acceptance-and-sms-readiness/01_PHASE_3A_INDEPENDENT_ACCEPTANCE_AUDIT.md) · [SMS readiness](phase-6/6.3R3B0-acceptance-and-sms-readiness/05_AAKASH_SMS_PROVIDER_ASSESSMENT.md)

## Production registration and email

1. After owner approval, confirm the Resend plan and remaining quotas, including use from other senders on the same account. Verify `notify.ghumioo.com` in Resend. Add a domain-scoped sending key to Production `SMTP_URL` as shown in [.env.example](../../.env.example), set a separate random `CRON_SECRET`, and set `GHUMIOO_PRODUCTION_EMAIL_ENABLED=true`, `AUTH_REGISTRATION_ENABLED=true`, and `GHUMIOO_PRODUCTION_EMAIL_PILOT_RECIPIENTS` to one or two approved inboxes. Keep the optional daily and monthly limits at or below the lower of the available Resend quota and 80/day or 2,000/month. Limits count dispatch attempts, including retries, on UTC calendar periods.
2. With commit, push, deploy, promotion and schedule approval, publish the reviewed commit to GitHub `main`. Stage it with `vercel deploy --prod --skip-domain` from that exact clean checkout and confirm its deployment ID before running `vercel promote <deployment-id>`. Promotion activates the static `transactional-email` Vercel Schedule every 20 minutes. Before the pilot, confirm it runs successfully and `/register` still shows the closed state.
3. With approval for real sends, set the database email mode to `1` using the SQL below. Test signup with a required mobile number, verification and password setup, login, profile, sign-out and recovery on `https://ghumioo.com`. Complete the reset and confirm the password-change notice from the scheduled worker. The pilot permits six total provider attempts. After explicit approval to open public signup, use mode `2`. To pause signup and stop new email reservations, use mode `0`. These mode changes take effect without a deployment.

```sql
BEGIN;
SELECT pg_advisory_xact_lock(hashtextextended('production-email:v1:', 0));
INSERT INTO "rateLimit" (id, key, count, "lastRequest")
VALUES ('production-email:v1:mode', 'production-email:v1:mode', 1, 0)
ON CONFLICT (id) DO UPDATE SET count = EXCLUDED.count;
COMMIT;
```

## General account configuration

Set each hosted value in Vercel under **Project Settings → Environment Variables**, scoped to the intended target. The Preview column refers to a protected account-enabled preview. A storefront-only preview can omit the foundation configuration. Generate separate secrets and use separate infrastructure for each account-enabled environment. New Vercel values take effect on a new deployment. [Vercel environment settings](https://vercel.com/docs/environment-variables)

| Name | Purpose | Example | Where to obtain it | Production | Preview | Local development | Sensitive |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `DATABASE_URL` | Restricted PostgreSQL runtime connection | Pooled PostgreSQL connection with `sslmode=verify-full` | Neon Connect with pooling on, plus the SQL-created app role password | Required for `ghumioo_prod_app` on `neondb` | Required, separate DB and role | Generated by `pnpm dev:setup` for accounts | Yes |
| `GHUMIOO_PRODUCTION_DATABASE_HOST` | Exact pooler hostname for the verified production branch | `ep-example-pooler.ap-southeast-1.aws.neon.tech` | Neon Connect for the production branch | Required for accounts | Unset | Unset | No |
| `BETTER_AUTH_URL` | Bare canonical origin for auth requests, cookies and email links | `https://ghumioo.vercel.app` | Vercel Domains, or the stable protected preview URL | Required | Required, use the exact preview hostname | Generated as `http://localhost:3000` | No |
| `BETTER_AUTH_SECRET` | Better Auth and application signing and key derivation | Output of `openssl rand -hex 32` | Generate independently and store in the owner’s secret manager | Required | Required | Generated by setup | Yes |
| `AUTH_MAIL_KEY` | Encrypts the contents of the transactional email queue | Different output of `openssl rand -hex 32` | Generate independently | Required for hosted HTTPS | Required | Optional for ordinary development, demo generates its own | Yes |
| `SMTP_URL` | Transactional mail connection using implicit TLS when hosted | `smtps://resend:re_REPLACE_ME@smtp.resend.com:465` | Resend sending API key as the SMTP password | Required when production email is approved | Required, separate sending key | `smtp://127.0.0.1:1025` | Yes when credentialed |
| `AUTH_FROM_EMAIL` | Envelope sender and visible From address | `accounts@mail.example.com` | Choose an address on the Resend-verified sending domain | Required | Required | `accounts@example.test` | No |
| `CRON_SECRET` | Bearer credential for `GET /api/internal/email` | Different output of `openssl rand -hex 32` | Generate independently, use the same value in the scheduler for this environment | Required for ongoing production email | Required | Unset | Yes |
| `AUTH_REGISTRATION_ENABLED` | Allows hosted registration initiation, resend and completion | `false` | Owner release decision | Requires both opt-in and an approved database email mode for ongoing delivery | Enable only for protected account smoke tests | Ignored for loopback accounts | No |
| `AUTH_VERIFICATION_MINUTES` | Verification and new-email confirmation expiry in minutes | `60` | Keep the existing policy unless separately approved. Accepts 5–1440 | Optional, defaults to 60 | Optional | Optional | No |
| `AUTH_TRUSTED_IP_HEADER` | Deduplicates rate limits by ingress-verified client address | `x-vercel-forwarded-for` | Automatic on Vercel. On other HTTPS hosting, use the header your trusted ingress overwrites | Leave unset on Vercel | Leave unset on Vercel | Usually unset, synthetic IP tests supply a header | No |
| `TRAVEL_REQUEST_SUBMISSION_ENABLED` | Opens existing signed-in bidding submission | `false` | Separate marketplace release decision | Defaults to closed | Enable only in an authorized test | Defaults to closed | No |
| `SUPPLIER_APPLICATION_SUBMISSION_ENABLED` | Submission switch for supplier applications | `false` | Separate supplier intake decision | Also requires an explicit admission policy | Closed | May be enabled on verified loopback profiles | No |
| `GHUMIOO_SUPPLIER_ADMISSION_POLICY` | Hosted production admission policy | `closed` | See the release-readiness runbook | Closed by default | Unset | Use loopback controls | No |
| `GHUMIOO_SUPPLIER_VOICE_PILOT_APPLICATION_ID` | Exact application nominated for hosted voice pilot or isolated test | Approved application UUID | Restricted operator configuration | Required with `nominated-pilot` | Unset | Optional for voice verification tests | Keep the live nomination private |
| `GHUMIOO_SUPPLIER_LISTINGS_ENABLED`, `GHUMIOO_SUPPLIER_TOURS_ENABLED` | Public catalogue and operator publication switches | `false` | Separate listing release decision | Server evaluates runtime flags | Closed | Available to isolated fixtures | No |
| `VERCEL`, `NODE_ENV` | Platform detection and Next.js execution mode | `1`, `production` | Vercel system values and the framework. Enable **Automatically expose System Environment Variables** | Automatic | Automatic | Next.js supplies its mode. Leave `VERCEL` unset | No |

The Neon URL must use `sslmode=verify-full`. If the copied URI contains a different `sslmode`, replace that parameter rather than appending a second one. Keep the connection URL and SMTP key on the server. Paste bare environment values without wrapper quotes. Percent-encode URI password components when constructing connection URLs from raw passwords. [Vercel system environment variables](https://vercel.com/docs/environment-variables/system-environment-variables) · [Neon connection pooling](https://neon.com/docs/connect/connection-pooling) · [Resend SMTP configuration](https://resend.com/docs/send-with-smtp)

## Maintenance and local-only values

| Name | Purpose | Example | Where to obtain it | Scope | Sensitive |
| --- | --- | --- | --- | --- | --- |
| `MIGRATION_DATABASE_URL` | Direct database connection as the schema owner for migrations and operator bootstrap | `postgresql://owner:PASSWORD@ep-example.example.com/ghumioo?sslmode=verify-full` | Neon Connect with pooling off, selecting the database owner | Owner maintenance terminal for each environment, or `.env.database.local` locally | Yes |
| `TEST_DATABASE_URL` | Restricted runtime URL for integration and browser test data | `postgresql://ghumioo_test_app:PASSWORD@127.0.0.1:55432/ghumioo_test` | Local setup or disposable test cluster | Local test runner | Yes |
| `TEST_MIGRATION_DATABASE_URL` | Schema owner URL for the same isolated test database | `postgresql://ghumioo_test_migrator:PASSWORD@127.0.0.1:55432/ghumioo_test` | Local setup or disposable test cluster | Local test runner | Yes |
| `GHUMIOO_LOCAL_DEMO`, `GHUMIOO_DEMO_PRODUCTION_PREVIEW` | Persistent synthetic demo and its loopback production build | `true` | Demo launcher | Local demo only | No |
| `GHUMIOO_GEO_FIXTURES`, `GHUMIOO_GEO_BATCH_SIZE`, `GHUMIOO_AUTO_QUOTATION_FIXTURES`, `GHUMIOO_HOTEL_QUOTATION_FIXTURES`, `GHUMIOO_FAKE_SMS_RESULT` | Synthetic matching, publication and notice settings | `automatic`, `12`, `true`, `true`, unset | Demo launcher or test harness | Local fixtures only | No |
| `AUTH_LOCAL_TEST_MODE`, `OPPORTUNITY_ISOLATED_TEST_ENABLED`, `GHUMIOO_ANONYMOUS_OFFER_FIXTURES` | Isolated testing capabilities | `true` in the test harness as needed | Local test harness | Isolated loopback tests only | No |

Keep maintenance, test and demo values out of both hosted targets. The December 8 automation-bypass and preview-project instructions are superseded for the existing project. Keep scheduler and provider credentials absent from protected staging pending a separate operational review. [Scheduling readiness](phase-6/6.3R3B0-acceptance-and-sms-readiness/09_HOSTED_SCHEDULING_AND_WEBAUTHN_READINESS.md)

## Phase 6.3R.1 local verification

Use the [Phase 4B release-readiness runbook](phase-4b-release-readiness.md) for the current environment boundaries, publication contract, disposable CI workflow and owner-controlled release decisions. This environment reference retains variable names and the earlier walkthrough context.

Development uses its generated loopback runtime configuration. Disposable integration tests require distinct runtime and migration URLs on one loopback database ending in `_test`. The migration rehearsal also uses `TEST_PROVISION_DATABASE_URL` for a dedicated non-superuser database creator with membership in the test migration role. Supply it only to the test runner. Re-running `pnpm dev:setup` provisions the role for the generated development test configuration. The persistent local demo has its own database, ports and opt-in launcher. The owner walkthrough uses its own test database, mailbox, OTP secret and genuine localhost WebAuthn.

The simulation default for routine SMS is 07:00 inclusive to 22:00 exclusive Nepal time. OTP and eligible email operate independently. Production registration, travel request submission, supplier submission, hosted matching, provider delivery and scheduled workers stay closed. Staging and commercial production each require separate authentication, mail and OTP secrets, TLS roles and explicit activation decisions. The current protected staging configuration is listed at the top of this inventory.
