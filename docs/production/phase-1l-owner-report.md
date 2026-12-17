# Ghumioo Phase 1L owner checkpoint

**18 December 2026 · CONDITIONAL GO for a non-sending production foundation. NO-GO for public account activation.** The owner’s December 14 deployment record, `DATABASE_URL is unset` logs, empty production `neondb`, and absent Production variables are the hosted baseline for this phase. The last recorded production deployment is `dpl_BP2aXW9AsCt6rEFx95ZmZjpMavNj`. Confirm the current production deployment ID and the database target in the dashboards before running the owner procedure. No fresh hosted access was needed.

## A. Completed locally

- [Foundation configuration](../../src/server/database/environment-config.ts) now accepts a non-sending Vercel Production profile without SMTP. It requires `https://ghumioo.com`, the Production target, the explicitly verified Neon pooler hostname, `neondb`, `ghumioo_prod_app` and full TLS verification. The existing bounded mail gate still controls registration and recovery. [.env.example](../../.env.example) and the [environment inventory](environment-variables.md) describe the new profile.
- Fresh disposable PostgreSQL 18.6 applied `001`–`038` through the existing transactional forward runner. A repeat found zero pending migrations. The existing `db/runtime-grants.sql` applied twice. The restricted login could read the account and supplier readiness queries. PostgreSQL denied schema and temporary table creation, migration ledger reads, and mock dispatch and rehearsal access.
- `035` and `036` create fixture structures. `037` adds the restricted rehearsal contract needed before the forward runner can reach `038`. The clean production-shaped database had zero OTP controls, hosted OTP policies and dispatch jobs. Fixture mode requires an isolated local runtime, and rehearsal requires loopback plus a separate role and activation policy. Production receives neither. The Sparrow and Aakash adapters have no live production account dispatch path. Keep the migration files in order and leave all OTP provider and rehearsal settings absent. [OTP execution gate](../../src/server/auth/otp-dispatch/execution.ts) · [Migration 037](../../db/migrations/037_hosted_otp_contract.sql)
- The [configuration](../../tests/unit/vercel-foundation-config.test.ts) and [operator](../../tests/unit/operator-environment.test.ts) suites passed **53 tests**. Scoped ESLint, type generation, TypeScript, and a clean-source Webpack production build passed. The build used Node `26.8.2` and pnpm `12.29.0` and generated 127 static pages, including all 14 category landings.
- Production-mode HTTP smoke passed for wrong and correct passwords, secure-cookie attributes, repeated session reads, account access, the supplier sign-in link and signed-in application entry, sign-out, closed registration and email dispatch, disabled OTP, and recovery returning its generic response while queuing zero mail. It used a synthetic identity and a local Unix socket in place of Neon transport. Live Neon TLS/pooling and Vercel ingress still require owner checks. The [recovery tracker](../RECOVERY_PROGRESS.md#launch-phase-1l-production-foundation) links this evidence.

## B. Production blockers

| Gate | State |
| --- | --- |
| Neon | Provision the SQL-created runtime role and schema on the verified production branch. Use existing `neondb_owner` as the maintenance-only migration owner. Staging stays on its accepted `001`–`034` schema. |
| Vercel | Apply the Production-only environment below and build the reviewed source. The existing deployment still needs its canonical account and runtime checks. |
| Auth and mail | Login, logout, session persistence and account/profile access use an active email-verified identity. Empty production has none. Registration and password recovery need an approved mail path. The current path supports a finite allowlisted canary. General registration and ongoing recovery need a separately reviewed production mail path with durable abuse and spending limits. |
| Mobile and suppliers | A valid mobile number is mandatory at signup. Email verification and password setup can complete before OTP. Signed-in users can access basic account features and nonbinding supplier drafts. A verified mobile still gates supplier submission and other binding actions, and supplier submission has its own closed switch. Live Sparrow OTP needs a separate controlled activation milestone. |

## C. Owner procedure after approval

### 1. Freeze the source

The local base is `837dddb507b524d986919f3a3bb964bc5b5f48dc`, tree `ef38f7e15d2417028f3e2b91327942c19fa538b7`, on `launch/p0-reconciliation`. The locally recorded GitHub main `440be0df55412664a0338dca75071d455389c13d` is 20 commits behind. Preserve the accepted staging commit `38b170c35ff5535a0876638a5b5fa6ea27ab4957`, tree `a4379f842ef213b72b0854b01a62ea873d6bd0fa`, and deployment `dpl_461hjrYx6KhGE95DSitDdRjgZJu3`.

The reviewed candidate is that local base plus the five tracked edits in the command below. The owner report and tracker entry are outside the patch digest. After owner approval, freeze those contents in a local commit descended from the base and record its commit and tree. Use its clean `git archive` for the build and the database commands. This release path requires no GitHub publication. Keep Git auto-deploy disabled.

```bash
git diff --binary 837dddb507b524d986919f3a3bb964bc5b5f48dc -- \
  .env.example docs/production/environment-variables.md \
  src/server/database/environment-config.ts tests/unit/operator-environment.test.ts \
  tests/unit/vercel-foundation-config.test.ts | sha256sum
# fde552dff44ac95eeb4e6f52bc18f7b46cbd9814aa713e04c07c7a9a8bf3912d

git rev-parse "$PHASE1L_COMMIT" "$PHASE1L_COMMIT^{tree}"
git merge-base --is-ancestor 837dddb507b524d986919f3a3bb964bc5b5f48dc "$PHASE1L_COMMIT"
phase1l_dir=$(mktemp -d)
git archive "$PHASE1L_COMMIT" | tar -x -C "$phase1l_dir"
cd "$phase1l_dir"
pnpm install --frozen-lockfile
pnpm build --webpack
```

### 2. Initialize the production database

1. In Neon, select the protected **production** branch and `neondb`. Record the branch ID and both endpoint hostnames from Connect. Use the direct endpoint as `neondb_owner` and `sslmode=verify-full` for maintenance. In the private shell, set `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGSSLMODE` and a mode-0600 `PGPASSFILE` for PostgreSQL tools. Load the same direct owner connection separately as `MIGRATION_DATABASE_URL` from the secret store. Confirm the database, owner, empty app schema and absent migration ledger. [Neon pooling](https://neon.com/docs/connect/connection-pooling)
2. Record the UTC recovery point and WAL LSN before changes, confirm the actual retention window under **Backup & Restore**, and set `PHASE1L_BACKUP` to a new file path in private encrypted storage. Save baseline database/schema ACLs and role membership separately. `pg_dump` covers one database and omits cluster roles. Confirm the recovery point can be selected before proceeding. [Neon instant restore](https://neon.com/docs/postgres/backup-restore/branch-restore)

```bash
umask 077
psql -X -v ON_ERROR_STOP=1 -c "SELECT current_database(), current_user, clock_timestamp() AT TIME ZONE 'UTC' AS utc, pg_current_wal_lsn(), to_regclass('public.ghumioo_migrations'), to_regclass('public.user');"
pg_dump --format=custom --file="$PHASE1L_BACKUP"
pg_restore --list "$PHASE1L_BACKUP" > "$PHASE1L_BACKUP.toc"
```

3. In the direct `psql` session, create the restricted role by SQL with `NOLOGIN`, `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`, `NOREPLICATION`, `NOBYPASSRLS`, and `NOINHERIT`. For the required first password, use Neon's documented throwaway-and-reset procedure. Select **Roles → ghumioo_prod_app → Reset password** on the production branch and put the generated password in the secret store. SQL role creation avoids the `neon_superuser` membership assigned to console-created roles. If the role already exists, inspect its grants and membership before reuse. [Neon restricted roles](https://neon.com/docs/manage/roles#create-a-restricted-role-without-exposing-its-password)

```sql
CREATE ROLE ghumioo_prod_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
  NOREPLICATION NOBYPASSRLS NOINHERIT PASSWORD '<one-time throwaway>';
REVOKE CONNECT, TEMPORARY ON DATABASE neondb FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT CONNECT ON DATABASE neondb TO ghumioo_prod_app;
ALTER ROLE ghumioo_prod_app SET statement_timeout = '10s';
ALTER ROLE ghumioo_prod_app SET lock_timeout = '5s';
ALTER ROLE ghumioo_prod_app SET idle_in_transaction_session_timeout = '15s';
ALTER ROLE ghumioo_prod_app SET timezone = 'UTC';
```

4. Run the forward migration and repeat check. Expect exactly 38 ledger entries from `001_auth` through `038_supplier_listing_drafts`, then zero pending. Apply grants atomically, using the same direct owner connection. Check that the runtime role has no elevated memberships, database `CREATE`/`TEMP`, schema `CREATE`, ledger writes, OTP control or queue access, or `phone_otp_rehearsal_*` execution. Verify zero OTP policies, mock controls and dispatch jobs before allowing login. No OTP worker role, activation row or fixture data is needed.

```bash
node --input-type=module <<'JS' || exit 1
const { MIGRATION_DATABASE_URL, PGHOST } = process.env;
if (!URL.canParse(MIGRATION_DATABASE_URL)) throw new Error('Invalid migration connection');
const url = new URL(MIGRATION_DATABASE_URL);
if (url.hostname !== PGHOST || !url.hostname.startsWith('ep-') ||
    !url.hostname.endsWith('.neon.tech') || url.hostname.split('.')[0].endsWith('-pooler') ||
    url.username !== 'neondb_owner' || url.pathname !== '/neondb' ||
    (url.port && url.port !== '5432') || url.hash || url.search !== '?sslmode=verify-full' ||
    !url.password || !['postgres:', 'postgresql:'].includes(url.protocol)) {
  throw new Error('Migration connection does not match the verified direct production target');
}
JS

node scripts/migrate.mjs
node scripts/migrate.mjs
psql -X -v ON_ERROR_STOP=1 -c 'SELECT count(*), min(name), max(name) FROM ghumioo_migrations;'
psql -X --single-transaction -v ON_ERROR_STOP=1 \
  -v runtime_role=ghumioo_prod_app -f db/runtime-grants.sql
```

5. Once those checks pass, execute `ALTER ROLE ghumioo_prod_app LOGIN;` as owner. Verify the restricted login over the production **pooled** endpoint with `sslmode=verify-full`. Run the readiness query below and check the TLS connection and actual role. Clear the migration URL from the shell when finished.

```sql
SELECT current_database(), current_user;
SELECT transactional_email.application_origin
FROM "user", "session", account, "rateLimit", auth_challenge, transactional_email
WHERE false;
```

### 3. Configure Vercel and release the non-sending build

In the existing Ghumioo project's **Settings → Environment Variables**, add the required values to **Production** only. Mark the connection and secrets as **Secret**. Enable automatic system variables and check the staged Vercel build logs for the Node.js version, pnpm `12.29.0`, and the repository's Webpack build. Preserve the existing staging bindings. [Vercel environment variables](https://vercel.com/docs/environment-variables) · [System variables](https://vercel.com/docs/environment-variables/system-environment-variables) · [Node.js versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions)

| Classification | Variables and values |
| --- | --- |
| Required now | `DATABASE_URL` is the production branch pooled URL for `ghumioo_prod_app` on `neondb`, with `sslmode=verify-full` and no other query parameters. `GHUMIOO_PRODUCTION_DATABASE_HOST` is that exact pooler hostname. `BETTER_AUTH_URL=https://ghumioo.com`. `BETTER_AUTH_SECRET` and `AUTH_MAIL_KEY` are independently generated 64-character hex secrets. `AUTH_FROM_EMAIL=accounts@notify.ghumioo.com` configures the intended sender string. `VERCEL=1`, `VERCEL_TARGET_ENV=production`, and `NODE_ENV=production` come from the platform/framework. |
| Conditional | `AUTH_VERIFICATION_MINUTES` defaults to 60. Leave `AUTH_TRUSTED_IP_HEADER` unset for the automatic `x-vercel-forwarded-for`. `SMTP_URL`, `GHUMIOO_PRODUCTION_EMAIL_DISPATCH_HASH`, and the `GHUMIOO_PRODUCTION_AUTH_EMAIL_*` inputs belong to a separately approved canary. `AUTH_REGISTRATION_ENABLED` stays false or unset for the foundation. |
| Prohibited on this profile | `GHUMIOO_DEPLOYMENT_STAGE` is staging-only. Leave staging/rehearsal keys, `CRON_SECRET`, migration/owner URLs, test and fixture variables, `RESEND_API_KEY`, Sparrow/Aakash credentials, OTP secrets, and live OTP/notification/worker flags absent. Keep operator WebAuthn, travel request submission and supplier submission closed. |

From the archive, link to the existing team and project. Decline environment pulls and project creation. Record the currently aliased production deployment as the rollback target. Stage the Production build without assigning domains, then verify its project, target, artifact and public storefront behind the existing protection settings. Generated deployment hostnames cannot exercise account login under the canonical host policy. After separate promotion approval, smoke the canonical routes below and confirm login shows the account form, registration shows closure, and runtime logs have no configuration, TLS, database login, grant or schema errors. [Staged production deployments](https://vercel.com/docs/deployments/promoting-a-deployment)

```bash
vercel link
vercel deploy --prod --skip-domain
vercel inspect "$PHASE1L_DEPLOYMENT_ID"
vercel promote "$PHASE1L_DEPLOYMENT_ID"
curl -fsS -o /dev/null https://ghumioo.com/
[[ $(curl -fsS https://ghumioo.com/login) == *'Open your Ghumioo account'* ]]
[[ $(curl -fsS https://ghumioo.com/register) == *'Account registration is currently closed'* ]]
curl -sS -o /dev/null -w '%{http_code}\n' https://ghumioo.com/api/internal/email
# Expected email endpoint status: 404
```

**Later email approval.** Verify Resend status, current sender/domain SPF, DKIM and DMARC policy, Zoho Reply-To, domain-scoped sending credential and remaining quota. Confirm the email function executes in `sin1`. The historical production record lists `iad1`. The bounded canary supports up to three approved inboxes, 60 minutes, at most 12 attempts and 24 unique invocations, and requires a production database enable row for the exact start time. Start with an approved test identity through the ordinary allowlisted registration flow, then verify inbox receipt, password setup, hosted cookies, logout, profile, supplier privacy, password reset and old-session revocation. Password setup and reset also require the breached-password range API to be reachable. Pause the canary and verify closed registration after reconciliation. [Resend verified domains](https://resend.com/docs/dashboard/domains/introduction) · [Vercel function regions](https://vercel.com/docs/functions/configuring-functions/region)

**Rollback.** Before promotion, leave the current production alias in place. After promotion, use `vercel rollback "$PRIOR_PRODUCTION_DEPLOYMENT_ID"` and verify the canonical storefront. If a future canary is active, first pause `production-email-canary:v1:enabled` in the production database and reconcile in-flight reservations. Removing dashboard variables takes effect on a new deployment, and rollback restores the old deployment's environment snapshot. A failed forward migration batch rolls back transactionally. A failed grants batch can be rerun after correction while the app login is closed. If committed schema changes need reversal, halt account writes and use the recorded recovery point or the private backup with reviewed ACL restoration. Preserve and reconcile any later account data before a point-in-time restore. [Vercel Instant Rollback](https://vercel.com/docs/instant-rollback) · [Neon recovery](https://neon.com/docs/postgres/backup-restore/branch-restore)

## D. Financial impact

Vercel Pro lists **$20/month** with one deploying seat and $20 of usage credit. Neon Launch is usage-based, with published rates of **$0.106/CU-hour** and **$0.35/GB-month** for storage. Use the actual invoices for any credits, taxes, extra seats, add-ons and contracted rates. No new subscription or schedule is needed. The build and migrations add one-time usage. Account traffic adds Vercel invocations and active Neon compute, storage and transfer. Frequent requests can keep compute awake. At the previously recorded minimum of 0.25 CU, one extra active compute hour is about $0.027 before storage and other charges. [Vercel Pro pricing](https://vercel.com/docs/plans/pro-plan) · [Neon pricing](https://neon.com/pricing)

Verify the owner's **$5 project pause**, **$10 team pause**, **$10 Neon notification**, and **scale-to-zero** before release. The Neon notification is an alert. Vercel pause can interrupt the storefront. Build usage, previews, billing lag, restore history and provider usage can add cost. This phase adds no polling, supplier notification fan-out, paid SMS or live delivery. [Vercel Spend Management](https://vercel.com/docs/spend-management) · [Neon Scale to Zero](https://neon.com/docs/introduction/scale-to-zero)

## E. Release decision

**CONDITIONAL GO** for the owner-authorized, non-sending foundation after source freeze, target and recovery verification, database initialization and grant checks, Production variables, staged build and promotion approval. **NO-GO for public account activation** until the real sender and bounded mail path are validated and an ongoing registration/recovery policy is approved. Verified-mobile workflows remain closed pending live OTP validation and their own release approval. The workspace changes are uncommitted. This phase performed no hosted writes, deployment or publication, provider delivery or spending changes.
