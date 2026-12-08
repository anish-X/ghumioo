# Vercel setup for Ghumioo accounts

## 1. Prepare Neon

1. In Neon, create an isolated project or empty database branch for the protected Preview. Use an independent production project or branch with no preview access. For an existing production database, identify its endpoint and schema owner before planning any changes.
2. Choose PostgreSQL 16 or newer and a region close to the Vercel functions. In Neon **Connect**, turn pooling **off**, select the owner and the target database, and copy the direct URI to the owner’s secret manager. Keep this value for `MIGRATION_DATABASE_URL`.
3. Create the restricted application login with SQL and apply the schema and grants using the [migration guide](database-migration-guide.md). Rehearse against Preview before obtaining approval for any production mutation.
4. In **Connect**, turn pooling **on**. Use the pooled endpoint, database, and SQL-created runtime role password to construct the Vercel `DATABASE_URL`. Replace the copied connection’s `sslmode` with `verify-full`. Check the pooled connection as the runtime role. [Neon pooling](https://neon.com/docs/connect/connection-pooling) · [Neon role management](https://neon.com/docs/manage/roles)

## 2. Verify sending in Resend

1. In **Resend → Domains**, add a subdomain on a domain you own, such as `mail.your-domain.com`. Add the DNS records shown by Resend to your DNS provider and wait for **Verified**. Use a separate sender domain or scoped sending key for Preview.
2. In **Resend → API Keys**, create a sending-only key scoped to the verified domain. Copy it privately. Paste it in Vercel as part of `SMTP_URL`, using `smtps://resend:YOUR_KEY@smtp.resend.com:465`. Put your chosen verified address, such as `accounts@mail.your-domain.com`, in `AUTH_FROM_EMAIL`.
3. Keep click tracking off for account links. Use inboxes owned by the test team for Preview. Review provider delivery, bounce and complaint events in Resend. An app outbox row marked `accepted` means the provider accepted the SMTP submission. [Resend domains](https://resend.com/docs/dashboard/domains/introduction) · [Resend SMTP](https://resend.com/docs/send-with-smtp) · [Vercel SMTP egress](https://vercel.com/kb/guide/serverless-functions-and-smtp)

## 3. Set up the Vercel project

1. Import the repo as **Next.js** with the repository root and Node.js **24.x**. Use the repository lockfile. Build with `pnpm build --webpack`, the production build path used for recovery verification. Leave migrations and seeding out of the build and deploy commands.
2. In **Settings → Environment Variables**, enable **Automatically expose System Environment Variables**. Add the values in the [environment inventory](environment-variables.md), selecting **Preview** or **Production** deliberately. Generate `BETTER_AUTH_SECRET`, `AUTH_MAIL_KEY` and `CRON_SECRET` separately with `openssl rand -hex 32` and mark them sensitive where available.
3. Select a non-production branch for the Preview release and enable Vercel Authentication under **Settings → Deployment Protection**. Assign a stable protected branch URL and use that exact HTTPS origin for `BETTER_AUTH_URL`. Use the same canonical URL for all browser tests and mail links. For Production, use `https://ghumioo.vercel.app` or the owner-approved primary domain. Route other domains to the canonical URL before users begin an account flow. Keep `AUTH_REGISTRATION_ENABLED=false` for the initial production release.
4. Leave both marketplace submission switches closed unless the owner has separately authorized intake. Preview test settings can be scoped to the protected branch. Redeploy the relevant target after saving variables. [Vercel system variables](https://vercel.com/docs/environment-variables/system-environment-variables)

## 4. Schedule email delivery

Configure a scheduler to send **GET** to the canonical `/api/internal/email` URL **every minute** with the header `Authorization: Bearer <CRON_SECRET>`. Use secret storage for the header. Use the Preview URL and Preview secret for Preview, with the Vercel automation bypass header when deployment protection requires it. Monitor failed invocations and pauses. Configure one scheduler per environment and confirm the canonical URL receives successful calls. [Vercel automation bypass](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/protection-bypass-automation)

For Vercel Cron on an eligible Production project, add the following to the owner-approved deployment configuration. Vercel attaches the Production `CRON_SECRET` automatically. Verify the actual invocation uses the canonical host. Vercel Cron runs on Production deployments. Hobby’s once-per-day schedule is too slow for account mail, so use an approved external scheduler capable of sending the bearer header every minute when Vercel Cron is unavailable. This repository leaves the scheduler choice to the owner. [Vercel Cron scheduling limits](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing) · [Vercel Cron authentication](https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs#securing-cron-jobs)

```json
{
  "crons": [{ "path": "/api/internal/email", "schedule": "* * * * *" }]
}
```

On the canonical deployment, an authorized run returns HTTP 200 with `ok`, `claimed` and `closed` counts. A request missing the bearer returns 401 when the route is configured. A wrong hostname or missing scheduler setup returns 404. Investigate 503 in Vercel Runtime Logs. A 200 with zero claims is normal when the queue is idle. Measure latency with actual verification and reset emails before sign-off.

## 5. Verify in order

1. Complete the [protected Preview checks](owner-deployment-checklist.md) using owned accounts. Confirm the scheduled job and the recipient inbox both observe a test message. Password creation and reset require HTTPS egress from the function to `api.pwnedpasswords.com`. The existing password policy sends a five-character hash prefix and rejects password changes when the range check fails. This dependency requires no API key. [Pwned Passwords API](https://haveibeenpwned.com/API/v3#PwnedPasswords)
2. Obtain the owner’s separate approvals for production database mutations, deployment and registration exposure. Rehearse the approved production operations behind an access restriction for the account smoke test when needed. Confirm the restriction covers the canonical domain and direct deployment aliases.
3. Grant platform operations access only to an approved active, verified account via the maintenance procedure. Confirm an ordinary signed-in customer and suppliers cannot enter platform operations.
