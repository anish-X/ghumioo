#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."

state="$PWD/.local-development"
port=55432
if [[ ( -e .env.local || -e .env.database.local ) && ! -e "$state/environment" ]]; then
  echo "Found existing local configuration. Use the manual database setup for those credentials." >&2
  exit 1
fi
mkdir -p "$state"
chmod 700 "$state"
if [[ ! -f "$state/postgres/PG_VERSION" ]]; then
  initdb --no-locale --encoding=UTF8 -U ghumioo_local_admin \
    --auth-local=trust --auth-host=scram-sha-256 -D "$state/postgres" > "$state/init.log"
fi
if ! pg_ctl -D "$state/postgres" status >/dev/null; then
  pg_ctl -D "$state/postgres" -l "$state/postgres.log" \
    -o "-h 127.0.0.1 -p $port -k \"$state\"" -w start
fi

if [[ ! -e "$state/environment" ]]; then
  dev_app="$(openssl rand -hex 24)"
  dev_migration="$(openssl rand -hex 24)"
  test_app="$(openssl rand -hex 24)"
  test_migration="$(openssl rand -hex 24)"
  cat > "$state/environment.tmp" <<ENV
DATABASE_URL=postgresql://ghumioo_app:${dev_app}@127.0.0.1:${port}/ghumioo_dev
MIGRATION_DATABASE_URL=postgresql://ghumioo_migrator:${dev_migration}@127.0.0.1:${port}/ghumioo_dev
BETTER_AUTH_URL=http://localhost:3000
BETTER_AUTH_SECRET=$(openssl rand -hex 32)
SMTP_URL=smtp://127.0.0.1:1025
AUTH_FROM_EMAIL=accounts@example.test
TEST_DATABASE_URL=postgresql://ghumioo_test_app:${test_app}@127.0.0.1:${port}/ghumioo_test
TEST_MIGRATION_DATABASE_URL=postgresql://ghumioo_test_migrator:${test_migration}@127.0.0.1:${port}/ghumioo_test
ENV
  mv "$state/environment.tmp" "$state/environment"
fi
if [[ ! -e "$state/provisioned" ]]; then
  source "$state/environment"
  dev_app=${DATABASE_URL#*://ghumioo_app:}; dev_app=${dev_app%@*}
  dev_migration=${MIGRATION_DATABASE_URL#*://ghumioo_migrator:}; dev_migration=${dev_migration%@*}
  test_app=${TEST_DATABASE_URL#*://ghumioo_test_app:}; test_app=${test_app%@*}
  test_migration=${TEST_MIGRATION_DATABASE_URL#*://ghumioo_test_migrator:}; test_migration=${test_migration%@*}
  psql -X -q -v ON_ERROR_STOP=1 -h "$state" -p "$port" -U ghumioo_local_admin -d postgres <<SQL
SELECT 'CREATE ROLE ghumioo_app LOGIN' WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname='ghumioo_app') \gexec
SELECT 'CREATE ROLE ghumioo_migrator LOGIN' WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname='ghumioo_migrator') \gexec
SELECT 'CREATE ROLE ghumioo_test_app LOGIN' WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname='ghumioo_test_app') \gexec
SELECT 'CREATE ROLE ghumioo_test_migrator LOGIN' WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname='ghumioo_test_migrator') \gexec
ALTER ROLE ghumioo_app PASSWORD '${dev_app}';
ALTER ROLE ghumioo_migrator PASSWORD '${dev_migration}';
ALTER ROLE ghumioo_test_app PASSWORD '${test_app}';
ALTER ROLE ghumioo_test_migrator PASSWORD '${test_migration}';
SELECT 'CREATE DATABASE ghumioo_dev OWNER ghumioo_migrator' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname='ghumioo_dev') \gexec
SELECT 'CREATE DATABASE ghumioo_test OWNER ghumioo_test_migrator TEMPLATE template0 ENCODING ''UTF8'' LC_COLLATE ''C'' LC_CTYPE ''C''' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname='ghumioo_test') \gexec
REVOKE ALL ON DATABASE ghumioo_dev, ghumioo_test FROM PUBLIC;
GRANT CONNECT ON DATABASE ghumioo_dev TO ghumioo_app;
GRANT CONNECT ON DATABASE ghumioo_test TO ghumioo_test_app;
SQL
  touch "$state/provisioned"
fi
# Only a byte-for-byte setup-generated legacy web file may be split automatically.
legacy_web_env=false
if cmp -s .env.local "$state/environment"; then legacy_web_env=true; fi
unset TEST_PROVISION_DATABASE_URL
source "$state/environment"
# Keep database creation out of both the application and migration roles.
# Upgrade existing generated configurations without changing custom URLs.
if [[ -z ${TEST_PROVISION_DATABASE_URL:-} ]]; then
  provision_pass="$(openssl rand -hex 24)"
  psql -Xq -v ON_ERROR_STOP=1 -h "$state" -p "$port" -U ghumioo_local_admin postgres <<SQL
SELECT 'CREATE ROLE ghumioo_test_provisioner LOGIN CREATEDB' WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname='ghumioo_test_provisioner') \gexec
ALTER ROLE ghumioo_test_provisioner PASSWORD '${provision_pass}';
GRANT ghumioo_test_migrator TO ghumioo_test_provisioner;
GRANT CONNECT ON DATABASE ghumioo_test TO ghumioo_test_provisioner;
SQL
  TEST_PROVISION_DATABASE_URL="postgresql://ghumioo_test_provisioner:${provision_pass}@127.0.0.1:${port}/ghumioo_test"
  printf 'TEST_PROVISION_DATABASE_URL=%s\n' "$TEST_PROVISION_DATABASE_URL" >> "$state/environment"
fi
for target in development test; do
  if [[ "$target" = development ]]; then
    migration_url="$MIGRATION_DATABASE_URL"
    role=ghumioo_app
    owner=ghumioo_migrator
    database=ghumioo_dev
  else
    migration_url="$TEST_MIGRATION_DATABASE_URL"
    role=ghumioo_test_app
    owner=ghumioo_test_migrator
    database=ghumioo_test
  fi
  MIGRATION_DATABASE_URL="$migration_url" node scripts/migrate.mjs
  # Supply connection credentials through the environment rather than argv.
  password=${migration_url#*://"$owner":}
  PGPASSWORD="${password%@*}" psql -X -q -h 127.0.0.1 -p "$port" -U "$owner" -d "$database" \
    -v ON_ERROR_STOP=1 -v runtime_role="$role" -f db/runtime-grants.sql
done
if [[ ! -e .env.database.local ]]; then
  (set -o noclobber; awk '/^(MIGRATION_DATABASE_URL|TEST_DATABASE_URL|TEST_MIGRATION_DATABASE_URL|TEST_PROVISION_DATABASE_URL)=/' "$state/environment" > .env.database.local)
fi
if ! grep -q '^TEST_PROVISION_DATABASE_URL=' .env.database.local &&
   cmp -s <(awk '/^(TEST_DATABASE_URL|TEST_MIGRATION_DATABASE_URL)=/' "$state/environment") \
          <(awk '/^(TEST_DATABASE_URL|TEST_MIGRATION_DATABASE_URL)=/' .env.database.local); then
  printf 'TEST_PROVISION_DATABASE_URL=%s\n' "$TEST_PROVISION_DATABASE_URL" >> .env.database.local
fi
if [[ ! -e .env.local ]]; then
  (set -o noclobber; awk '!/^(MIGRATION_DATABASE_URL|TEST_DATABASE_URL|TEST_MIGRATION_DATABASE_URL|TEST_PROVISION_DATABASE_URL)=/' "$state/environment" > .env.local)
elif [[ $legacy_web_env = true ]]; then
  # Move credentials out of an unchanged file created by the original setup script.
  awk '!/^(MIGRATION_DATABASE_URL|TEST_DATABASE_URL|TEST_MIGRATION_DATABASE_URL|TEST_PROVISION_DATABASE_URL)=/' "$state/environment" > "$state/web-environment"
  mv "$state/web-environment" .env.local
fi
echo 'Databases ready. Run pnpm dev:mail and pnpm dev in separate terminals.'
echo 'Register at http://localhost:3000/register and read verification at http://127.0.0.1:8025/.'
echo 'Run pnpm dev:diagnose after starting both services.'
