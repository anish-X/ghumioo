# Phase 4A database schema and migrations

For the current quotation and publication data contract planned after migration 017, see the [automatic anonymous quotation architecture](142_AUTOMATIC_ANONYMOUS_QUOTATION_ARCHITECTURE.md#proposed-database-contract).

```mermaid
erDiagram
    USER ||--o{ SESSION : authenticates
    USER ||--o{ ACCOUNT : credentials
    USER ||--o| CUSTOMER_PROFILE : edits
    USER ||--o| PLATFORM_ADMINISTRATOR : grant
    USER ||--o{ ORGANIZATION_MEMBERSHIP : joins
    ORGANIZATION ||--|{ ORGANIZATION_MEMBERSHIP : owns
    ORGANIZATION ||--o| SUPPLIER_PROFILE : qualifies
    ORGANIZATION ||--o{ ORGANIZATION_INVITATION : issues
    USER ||--o{ ORGANIZATION_INVITATION : issues_or_redeems
    USER o|--o{ AUDIT_EVENT : acts
    ORGANIZATION o|--o{ AUDIT_EVENT : scopes
    USER ||--o{ ACCOUNT_OPERATION_LIMIT : throttles
```

Better Auth also owns its verification-token and database rate-limit tables. Better Auth IDs are opaque text and organization and invitation IDs are UUIDs. Account email is unique and normalized. Each organization has at most one owner by partial unique index and the creation transaction installs the initial owner. The membership key is the organization/user pair. Invitation codes are opaque one-time values with only SHA-256 digests stored. A partial index prevents two pending invitations to the same address in one organization. Expired invitations are retired when a permitted manager reissues. The supplier profile is constrained to a supplier organization and eligibility requires verification. Suspension clears eligibility and reinstatement requires a new review before restoring it.

Event times and provider expiries use `timestamptz`. The application pool uses UTC. Future travel dates and times retain the explicit `Asia/Kathmandu` service intent alongside any derived UTC instants. Future money values use integer minor units with a currency code. This schema contains identity and foundation records only.

## Local database and mail

For a user-owned development cluster, follow [Phase 4A.1 setup](72_AUTHENTICATION_RECOVERY.md). For a manually managed cluster, use PostgreSQL 16 or newer, Node 24, and the repository's pinned pnpm. In a local PostgreSQL instance, create two non-superuser login roles (e.g. `createuser --pwprompt ghumioo_migrator` and `createuser --pwprompt ghumioo_app`). Create an empty database whose owner is the migration role with `createdb --owner=ghumioo_migrator ghumioo_dev`. Use an isolated local SMTP catcher such as Mailpit on port 1025. Copy the runtime settings from `.env.example` into `.env.local`, put migration and test credentials in `.env.database.local`, and generate the auth secret with `openssl rand -hex 32`. Set the canonical local origin to the same hostname and port used in the browser. Keep SMTP traffic on loopback locally.

Run the following from the repository root. Export the migration URL from your secret configuration for `psql`. The Node migration command also reads `.env.database.local`.

```sh
pnpm db:migrate
psql "$MIGRATION_DATABASE_URL" -X -v ON_ERROR_STOP=1 -v runtime_role=ghumioo_app -f db/runtime-grants.sql
pnpm dev
```

For repeatable local demo data, register separate operator, owner and member accounts with `example.test` addresses in the disposable environment. Open each verification email in the local catcher. Run `pnpm db:grant-admin operator@example.test` with the migration credential, then sign in as the operator and create a supplier naming the verified owner. From the owner's account, issue an invitation and redeem it from the verified member's account. These operations create real local records and use normal authentication. They do not load fixture catalogue entries.

Create a separate empty database whose name ends in `_test` with its own restricted runtime and migration roles, apply all migrations and runtime grants as above, and set `TEST_DATABASE_URL` and `TEST_MIGRATION_DATABASE_URL` in the shell. The automated suites refuse a missing or non-test configuration and start local-only SMTP and Next.js processes. They do not substitute a mocked database. [Verification commands and results](70_FOUNDATION_SECURITY_AND_QA.md)

## Operations and recovery

- Keep the schema owner and migration secret out of the web application. Re-apply runtime grants after new schema versions as needed. Keep operator access limited to named people and handle elevated grants through a logged operational change.
- Use a direct or session-capable connection for migrations, with a verified TLS connection for public application traffic. Run reviewed and forward-only migrations before deployment. Existing environments with user data require backups, a restore drill and rehearsal against a restored copy.
- Use encrypted, access-controlled backups and point-in-time recovery where the hosting service provides it. Treat credentials, sessions, email and audit data in dumps as sensitive. Establish and verify restore time and data-loss targets. A test restore into a fresh database should check schema, roles, constraints, row counts, sign-in and a scoped organization operation. Reapply runtime grants as required.
- Following recovery from an older snapshot, revoke restored sessions and invalidate outstanding verification and recovery tokens before reopening traffic. Rotate auth secrets as required by the incident and verify email delivery and active grants.

## Phase 5A migration

Run `pnpm dev:setup` to upgrade the project development and test databases to migration 004 and reapply runtime grants. Manual setups apply the same versioned migrations and grants using separate database credentials. Run the isolated supplier suites with `pnpm test:supplier:integration` and `pnpm test:supplier:browser` after the Webpack build. The test harness sets the supplier submission gate only for those suites. [Supplier schema and review boundary](82_SUPPLIER_ONBOARDING_SCHEMA_AND_SECURITY.md)
