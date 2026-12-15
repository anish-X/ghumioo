# Authentication recovery report

> Historical record for 8 December 2026. The diagnosis below describes that deployment. The hosted registration, recovery and current staging status are recorded in the [Phase 3A acceptance audit](phase-6/6.3R3B0-acceptance-and-sms-readiness/01_PHASE_3A_INDEPENDENT_ACCEPTANCE_AUDIT.md). Use the [current setup guide](vercel-setup-guide.md) and [environment inventory](environment-variables.md) for deployment work.

**8 December 2026, Nepal time.** Read-only HTTP and Chromium checks of the current public deployment returned HTTP 200 from both `/register` and `/login`, with “Account services are currently unavailable.” Neither response showed the canonical sign-in link. The anonymous `/api/account/session` request returned HTTP 200 with `{"signedIn":false}`. [Live registration evidence](evidence/live-registration-unavailable-desktop.png)

## Confirmed failure path

[The shared account entry](../../src/server/auth/account-page.tsx) emits that message when [account readiness](../../src/server/auth/availability.ts) is false. At the deployed behavior’s code path, the causes were a missing `DATABASE_URL`, rejected foundation settings, a loopback host mismatch, or a failed PostgreSQL schema/permission probe. The loopback mismatch branch supplies a canonical link, which was absent from both live responses. The remaining candidates are missing or invalid settings and a database connection, schema or grant failure. The deployed HTML and anonymous session result expose the same outcome for these causes. The exact failing variable or SQL error requires access to the Vercel project’s environment and logs and is still unconfirmed.

Better Auth’s `disableSignUp: true` intentionally closes its built-in registration endpoint. Ghumioo already supplies its own email-first registration and completion handlers in [the auth route](../../src/app/api/auth/%5B...all%5D/route.ts). The previous repository code permitted correctly configured remote HTTPS accounts. Its explicit production restriction applied to ordinary loopback account configuration. Existing flags close supplier and travel-request submission independently of account sign-in. The previous five-second mail worker was an additional hosted delivery risk after readiness passed. The page readiness probe never contacts SMTP.

## Recovery behavior

- The readiness message still reveals no infrastructure details. Vercel runtime logs can now distinguish unset database configuration, rejected configuration fields, missing schema, insufficient grants and database login errors without including connection strings or provider payloads.
- Hosted account URLs use a single HTTPS origin. The Vercel client-IP header comes from the platform. The auth mutations still verify request origin, enforce JSON and rate limits, and rely on the existing session and role checks.
- Hosted registration, verification resend and registration completion require `AUTH_REGISTRATION_ENABLED=true`. Existing account login, logout, reset and email change have independent entry points. Local development and the persistent demo still allow email-first registration. The server rejects a closed registration action even when called directly.
- Better Auth still creates database sessions only for active verified identities. Session lifetime remains seven days with refresh and cookie cache disabled. HTTPS configuration uses secure cookies. Completion keeps single-use and expiring challenge verification, password policy, address correction, session revocation on credential changes and platform-admin email change restrictions.
- Hosted password creation and reset still fail closed if the Pwned Passwords HTTPS range service is unavailable. The readiness probe covers its database dependencies. A successful hosted completion is needed to verify that egress and the existing policy in Vercel. [Pwned Passwords API](https://haveibeenpwned.com/API/v3#PwnedPasswords)
- Transactional email keeps encrypted PostgreSQL payloads and SMTP. When hosted on Vercel, a bearer-protected, bounded invocation drains the outbox, then runs existing retention cleanup. Long-lived workers remain on ordinary local Node servers.

## Owner diagnosis proposed on 8 December

1. In **Vercel → Deployments**, identify the deployment assigned to `ghumioo.vercel.app` and its source revision. Check **Project Settings → Environment Variables** for the original required PostgreSQL, Better Auth and SMTP settings, selected for Production on that deployment. Check presence, target and format privately. Keep values out of chat and screenshots.
2. If settings are present, use the pooled runtime identity to run the read-only SQL in the [database migration guide](database-migration-guide.md). Resolve authentication, TLS, schema or grant errors according to the reported category. Review Vercel Runtime Logs for the matching request window.
3. After the approved recovery deployment, request the canonical login page again and use the runtime diagnostic category to identify any remaining readiness failure. Recheck email separately through the scheduler and provider dashboard.
