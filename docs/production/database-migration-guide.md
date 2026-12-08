# PostgreSQL migration and runtime grants

Use an isolated Preview database first. Any production change to databases, roles, grants, schema or administrator access requires documented owner approval. Preserve existing production data. The migration runner applies the versioned forward SQL in `db/migrations` in order, records versions in `ghumioo_migrations` and uses one transaction for the pending migrations. Run it with the direct schema owner connection, which supports the runner’s session advisory lock. The app uses the restricted pooled role. [Neon pooling and transaction-mode limits](https://neon.com/docs/connect/connection-pooling)

## Review and establish the database identities

1. Match the target branch, database name, current owner, object owners and migration ledger to the release record. Use the existing owner for already-owned objects unless separately approved. Inspect unexpected pre-existing objects or grants before proceeding.
2. Confirm a recent recoverable backup or point-in-time restore position. For an existing database, rehearse an upgrade and restore on a restricted recovery copy. Give protected Preview an empty database or approved non-production test data. Keep migrations, backups and provisioning separate from fixture and demo launchers.
3. For a new database, select the owner/migration login from the provider’s setup. Connect as that identity using a direct, TLS-verified PostgreSQL session and create the runtime role through SQL. Neon Console-created roles generally receive `neon_superuser` membership, so use SQL for the restricted role. For an existing runtime role, inspect its effective privileges before reuse. [Neon roles and SQL provisioning](https://neon.com/docs/manage/roles)

Run these one-time steps on the correct new database. Replace names consistently. Use `\password` in psql and record the generated password in the owner’s secret manager. On a shared or existing database, review the impact of the database-level `PUBLIC` revoke before applying it.

```sql
CREATE ROLE ghumioo_app LOGIN;
\password ghumioo_app
REVOKE ALL ON DATABASE ghumioo FROM PUBLIC;
GRANT CONNECT ON DATABASE ghumioo TO ghumioo_app;
ALTER ROLE ghumioo_app IN DATABASE ghumioo SET statement_timeout = '10s';
ALTER ROLE ghumioo_app IN DATABASE ghumioo SET idle_in_transaction_session_timeout = '15s';
ALTER ROLE ghumioo_app IN DATABASE ghumioo SET timezone = 'UTC';
```

Use HTTPS for the app and verified PostgreSQL TLS for both connections. Neon’s pooler runs in transaction mode. The hosted app limits each Node instance to three runtime connections and avoids sending unsupported startup timeout options. The role defaults supply the timeouts and UTC time zone. Validate them over the actual pooled endpoint. The application uses explicit transactions, transaction-scoped advisory locks and transaction-local settings. Use the direct endpoint for migrations, provisioning and backup tooling.

## Apply the release

Use Node 24, the repository’s pinned pnpm, and the exact approved revision. Install dependencies with `pnpm install --frozen-lockfile`. Set the psql environment in a private maintenance shell using the direct hostname, owner, target database and password from Neon. Use an OS or provider trust bundle path appropriate for your machine with `PGSSLROOTCERT`, and set `PGSSLMODE=verify-full`. Enter the owner password at psql’s prompt or supply it through an approved credential mechanism.

```bash
export PGHOST=ep-example.example.com PGPORT=5432 PGDATABASE=ghumioo PGUSER=OWNER
export PGSSLMODE=verify-full PGSSLROOTCERT=/path/to/ca-bundle.pem
psql -X -v ON_ERROR_STOP=1 -c "SELECT current_database(), current_user;"
read -r -s -p 'Direct migration URL: ' MIGRATION_DATABASE_URL
echo
export MIGRATION_DATABASE_URL
node scripts/migrate.mjs
psql -X --single-transaction -v ON_ERROR_STOP=1 -v runtime_role=ghumioo_app -f db/runtime-grants.sql
node scripts/migrate.mjs
unset MIGRATION_DATABASE_URL
```

The direct URL supplied to the runner must identify the same owner, host and database as the psql check and use `sslmode=verify-full`. Running the entry script directly uses the private shell variable and avoids reading local development credentials. The grants file is repeatable and applies separately from migrations. If grants fail, fix the cause as the owner and rerun them before directing traffic to the new deployment. Expect the second runner invocation to report no pending migrations.

Verify the current ledger as the owner with `SELECT name FROM ghumioo_migrations ORDER BY id;`. Initial baselines include `001_auth` through `021_service_scheduling_and_offer_acceptance`. Migration 015 uses a portable fallback when PostGIS is absent. No application migration requires installing PostGIS. Several versions update or retire legacy marketplace state according to existing rules, so exercise the upgrade with representative records before an existing production cutover.

Connect as the runtime role via the **pooled** hostname and run the following read-only checks. Expect the readiness query to succeed with zero rows and the permission checks to return true, false, false and false in that order.

```sql
SELECT current_database(), current_user, inet_server_port();
SHOW statement_timeout;
SHOW idle_in_transaction_session_timeout;
SHOW timezone;
SELECT transactional_email.application_origin
FROM "user", "session", account, "rateLimit", auth_challenge, transactional_email
WHERE false;
SELECT has_table_privilege(current_user,'transactional_email','INSERT') AS may_queue_mail,
       has_schema_privilege(current_user,'public','CREATE') AS may_create_objects,
       has_table_privilege(current_user,'platform_administrator','INSERT') AS may_grant_admin,
       has_table_privilege(current_user,'audit_event','SELECT') AS may_read_audit;
```

As the owner, confirm the runtime role owns no application objects, lacks role creation, superuser and bypass-RLS privileges, and has no inherited administrative membership. Review vendor-managed privileges when using a managed provider. Keep private data and raw database error details out of support messages.

## Bootstrap an operator and recover safely

Once the owner has approved the operator, have that person create and verify their own account through the normal email flow in the appropriate environment. With the direct owner URI exported in the maintenance shell and with approval for the grant, run `node scripts/grant-admin.mjs approved-operator@your-domain.com`. It requires an active verified account, inserts the role once and writes an audit event on the first grant. Retest the operator and an ordinary account on `/operations/foundation`. General platform admin grants and fixture-specific quotation capabilities have separate policies.

The release uses forward-only migrations. On failure, pause the rollout, check the migration ledger and grants, and rerun only after identifying the failure. Prefer an application rollback that is compatible with the current database. If data restore is necessary, restore into a separate protected target, validate it, and obtain approval for a planned cutover. Preserve the live database and the incident evidence.
