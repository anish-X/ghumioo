# Production deployment readiness

[Current P0 production continuation report](production-continuation.md) records the 17 December 2026 source reconciliation, infrastructure observations and release prerequisites.

## Current disposition on 15 December 2026

Commercial production and permanent operational scheduling remain closed. The existing Vercel Pro project `ghumioo` uses a protected custom `staging` environment at `https://staging.ghumioo.com`. Preserve the existing public alias `ghumioo.vercel.app` and confirm the intended `ghumioo.com` domain assignment before a production release. The selected stack remains Neon, Resend, Zoho Mail, Cloudflare and future Aakash SMS. The implementation has 34 migrations, and requires email and mobile collection with distinct verification states. The controlled Phase 3A email and account evidence is available with the documented closure limits. Hosted WebAuthn, real OTP, permanent scheduling, wider tenant verification and commercial activation remain independently gated. [Phase 3B.0 disposition](phase-6/6.3R3B0-acceptance-and-sms-readiness/00_COMPLETION_AND_FINDINGS.md) · [Current owner checklist](owner-deployment-checklist.md)

## December 8 recovery baseline

The following sections retain the earlier evidence and assumptions from December 8. Use the current checklist and phase evidence for later functionality and configuration.

Ghumioo retains Next.js, Better Auth, the existing PostgreSQL schema and the SMTP outbox. The recovery prepares hosted accounts, controlled supplier intake and restricted platform operations. The live site was observed in its account-unavailable state. Production rollout and private infrastructure verification remain owner decisions. [Authentication recovery report](authentication-recovery-report.md) · [Owner checklist](owner-deployment-checklist.md)

## Infrastructure choices

| Service | Preparation | Hosted verification required |
| --- | --- | --- |
| Vercel Node.js functions | Canonical HTTPS account origin, platform ingress identity, bounded scheduler endpoint and default-closed hosted registration. Local development and persistent demo use their existing launchers. | Runtime values on the deployed revision, canonical host and Secure/HttpOnly session cookie over HTTPS. |
| Neon PostgreSQL or compatible managed PostgreSQL | Direct owner connection for the existing forward migrations and grants. Separate pooled runtime identity, full certificate verification, three application connections per Node instance and role-level session defaults. | Direct and pooled connections, target ledger, grants, backup and restore rehearsal, and real latency at the chosen region. |
| Resend or compatible authenticated SMTPS | Existing Nodemailer transport on implicit TLS, encrypted transactional queue, expiring challenges and repeatable provider submission. | Verified sending domain, actual inbox delivery, bounce visibility and provider quotas. |
| Scheduled invocation | Bearer-protected `GET /api/internal/email`, called every minute. Awaited worker with PostgreSQL claim leases and bounded SMTP timeouts. Local SMTP and the local worker remain available for development and demo. | Authorized and unauthorized production requests, completion time, cadence, recovery after skipped runs and alert ownership. |

## Delivery guarantees and monitoring

Each invocation claims up to four due emails with `SKIP LOCKED` and a 45-second claim lease. Workers can overlap without claiming the same live lease. The outbox retries temporary SMTP failures and interrupted attempts with backoff, and stops at six claims or message expiry. A definitive SMTP rejection clears the encrypted payload. Accepted, failed and cancelled rows keep limited metadata for 30 days. Accounts and invitations can reissue credentials through their normal flows. Resend receives a stable idempotency key for SMTP retries. An SMTP acceptance after the job loses its connection can be ambiguous, and generic SMTP may duplicate a message after lease recovery. Resend’s deduplication window is 24 hours. [Resend SMTP idempotency](https://resend.com/docs/send-with-smtp#idempotency-key) · [Resend idempotency key lifetime](https://resend.com/docs/dashboard/emails/idempotency-keys)

Watch for missing or non-2xx scheduler invocations and terminal dispatch warnings in Vercel, and for bounces and complaints in Resend. Confirm the owner can inspect aggregate queue age and failures using restricted database access. The initial one-minute schedule has a four-message-per-minute baseline. Verify expected traffic, provider rate limits and delivery delay before opening public registration. More frequent external scheduling or a separately evaluated durable queue can raise throughput. The regular poll may keep a Neon compute active. [Neon pooling](https://neon.com/docs/connect/connection-pooling)

```sql
SELECT kind, state, count(*) AS messages, min(available_at) AS oldest_due
FROM transactional_email
WHERE application_origin = 'https://ghumioo.vercel.app'
  AND (state = 'queued' OR updated_at >= now() - interval '1 hour')
GROUP BY kind, state
ORDER BY kind, state;
```

## Marketplace limits

Account verification and resend, password reset, email changes, security notices and supplier invitations use the hosted mail outbox. The existing opportunity email system uses `marketplace_notice_delivery` and is loopback-fixture gated. Quotation and availability updates appear in authorized workspace flows. The repository has no approved production opportunity dispatch or quotation email policy and no quotation email producer. The recovery preserves those behaviors. Production opportunity and quotation email remains a separate release dependency covering eligibility, consent, recipient preferences, privacy, provider delivery and verified live supplier data. [Product requirements](../PRODUCT_REQUIREMENTS.md) · [Route authorization](../ROUTE_MAP.md)

Fixture matching, synthetic geographic data, automatic fixture publication and payment simulation stay local. The owner’s separate approvals still govern public intake, production matching, exact offer acceptance, payment and contact sharing. All 14 public catalogue routes remain part of regression coverage.

## Verification

| Environment | Result |
| --- | --- |
| Current public Vercel deployment | Read-only Chromium and HTTP requests reproduced the unavailable state on `/register` and `/login`. The anonymous session endpoint returned signed out. The project’s private runtime configuration and database were outside this verification. |
| Local production build | Next.js 16.4.6 Webpack build, route type generation, TypeScript and ESLint passed. |
| Disposable local PostgreSQL 18.6 | All 21 forward migrations and runtime grants applied from an empty database. The second run reported no pending migrations. A separate TLS-enabled fresh database verified the runtime role’s account and outbox queries with `sslmode=verify-full`. Actual Neon transaction pooling remains a hosted check. |
| Automated regression | 216 unit and 62 integration tests passed. Integration covered verification, resend, correction, email change, session revocation, rate limits, role and tenant isolation, supplier approval, opportunity matching, quotations and scheduled mail retries, concurrency and bearer protection. |
| Local Chromium regression | 146 storefront tests and 17 foundation tests passed, including category discovery, customer accounts, supplier onboarding and approval, travel requests, consent, opportunities and supplier quotation workflows. |
| Local HTTPS smoke with Vercel settings | Registration closed with sign-in available, missing configuration fallback, unauthorized scheduler and cross-origin rejection, verification delivery through the scheduled worker, password creation, secure HttpOnly SameSite=Lax session cookie, reload, sign-out, unauthorized operations access and password reset passed. A TLS-verified local PostgreSQL instance, local SMTPS receiver, test ingress header and simulated Pwned Passwords response supplied the dependencies. |
| Existing persistent demo | Demo config tests passed. The existing loopback production-mode preview answered HTTP 200 on its sign-in route. The persistent demo database and preview build were kept out of the new end-to-end test. |

Chromium captured the affected account states at **1440 × 900**, **768 × 1024** and **390 × 844** CSS pixels on 8 December 2026, Nepal time. The phone used touch emulation. Keyboard and touch followed the unavailable fallback to the storefront and the closed-registration state to sign-in. The tested states showed no horizontal overflow and seven state captures plus three sign-in checks returned zero axe WCAG 2.1 AA or earlier violations. The original Vercel `/register` and the local unconfigured desktop screenshot had identical image hashes. The new closed-registration state uses the established account layout with a sign-in recovery link. [Live desktop baseline](evidence/live-registration-unavailable-desktop.png) · [Unavailable desktop](evidence/registration-unavailable-desktop.png) · [Unavailable tablet](evidence/registration-unavailable-tablet.png) · [Unavailable phone](evidence/registration-unavailable-phone.png) · [Closed desktop](evidence/registration-closed-desktop.png) · [Closed tablet](evidence/registration-closed-tablet.png) · [Closed phone](evidence/registration-closed-phone.png) · [Open registration phone](evidence/registration-enabled-phone.png)

The exact production configuration failure, hosted PostgreSQL and pooling, Resend delivery, Vercel scheduler behavior and end-to-end hosted accounts remain open. No release, production migration, service purchase or public registration change occurred during recovery.
