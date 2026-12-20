#!/usr/bin/env bash
set -euo pipefail
umask 077

mode=${1:-integration}
if (( $# )); then shift; fi
case "$mode" in
  integration|browser|all) ;;
  *) echo "Usage: bash scripts/verify-phase4b.sh [integration|browser|all] [spec filters]" >&2; exit 2 ;;
esac
for pattern in "$@"; do
  if [[ "$pattern" == -* ]]; then
    echo "Pass spec names or patterns without CLI options." >&2
    exit 2
  fi
done

root=$(git rev-parse --show-toplevel)
pg_bin=${PHASE4B_PG_BIN:-$(pg_config --bindir)}
[[ -x "$pg_bin/initdb" && -x "$pg_bin/pg_ctl" && -d "$root/node_modules" ]] || {
  echo "Install PostgreSQL server tools and the frozen Node dependencies first." >&2
  exit 1
}

evidence=$(mktemp -d /tmp/ghumioo-phase4b-evidence.XXXXXX)
work=$(mktemp -d /tmp/ghumioo-phase4b.XXXXXX)
clean_env=(env -i "PATH=$PATH" "HOME=$HOME" LANG=C.UTF-8 CI=true NEXT_TELEMETRY_DISABLED=1)
cleanup() {
  if [[ -f "$work/postgres/postmaster.pid" ]]; then
    "${clean_env[@]}" "$pg_bin/pg_ctl" -D "$work/postgres" -m immediate -w -t 15 stop || {
      echo "Disposable cluster needs manual cleanup at $work" >&2
      return 1
    }
  fi
  rm -rf -- "$work"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
echo "Verification evidence: $evidence"

mkdir "$work/source"
cd "$root"
rsync -a --exclude='.env*' --exclude='*.pem' src db public scripts tests \
  package.json next.config.ts tsconfig.json eslint.config.mjs postcss.config.mjs \
  vitest.config.mts vitest.integration.config.mts playwright.foundation.config.ts "$work/source/"
ln -s "$root/node_modules" "$work/source/node_modules"
cd "$work/source"

# A clean, closed build exercises the formerly stale category routes when the browser test
# explicitly opens publication on its loopback server. Never load a workspace dotenv file.
editorial_fixture="${PHASE4B_WEBSITE_CONTENT_FIXTURES:-false}"
"${clean_env[@]}" GHUMIOO_SUPPLIER_LISTINGS_ENABLED=false GHUMIOO_SUPPLIER_TOURS_ENABLED=false \
  "GHUMIOO_WEBSITE_CONTENT_FIXTURES=$editorial_fixture" \
  node node_modules/next/dist/bin/next build --webpack 2>&1 | tee "$evidence/build.log"
test -s .next/BUILD_ID
cp .next/BUILD_ID "$evidence/build-id"

port=$("${clean_env[@]}" node -e '
  const server = require("node:net").createServer();
  server.listen(0, "127.0.0.1", () => { console.log(server.address().port); server.close(); });
')
"${clean_env[@]}" "$pg_bin/initdb" -D "$work/postgres" -U bootstrap --no-locale --encoding=UTF8 \
  --auth-local=trust --auth-host=scram-sha-256 > "$evidence/initdb.log"
"${clean_env[@]}" "$pg_bin/pg_ctl" -D "$work/postgres" -l "$work/postgres.log" \
  -o "-h 127.0.0.1 -p $port -k $work" -w -t 15 start

runtime_pass=$(openssl rand -hex 24)
migration_pass=$(openssl rand -hex 24)
provision_pass=$(openssl rand -hex 24)
"${clean_env[@]}" "$pg_bin/psql" -Xq -v ON_ERROR_STOP=1 -h "$work" -p "$port" -U bootstrap postgres <<SQL
CREATE ROLE fixture_runtime LOGIN PASSWORD '$runtime_pass';
CREATE ROLE fixture_migrator LOGIN PASSWORD '$migration_pass';
CREATE ROLE fixture_provisioner LOGIN CREATEDB PASSWORD '$provision_pass';
GRANT fixture_migrator TO fixture_provisioner;
SQL
prepare_database() {
  local name=$1
  "${clean_env[@]}" "$pg_bin/psql" -Xq -v ON_ERROR_STOP=1 -h "$work" -p "$port" -U bootstrap postgres <<SQL
CREATE DATABASE $name OWNER fixture_migrator TEMPLATE template0 ENCODING 'UTF8';
REVOKE ALL ON DATABASE $name FROM PUBLIC;
GRANT CONNECT ON DATABASE $name TO fixture_runtime, fixture_provisioner;
SQL
  local runtime_url="postgresql://fixture_runtime:$runtime_pass@127.0.0.1:$port/$name"
  local migration_url="postgresql://fixture_migrator:$migration_pass@127.0.0.1:$port/$name"
  local provision_url="postgresql://fixture_provisioner:$provision_pass@127.0.0.1:$port/$name"
  "${clean_env[@]}" MIGRATION_DATABASE_URL="$migration_url" node scripts/migrate.mjs > "$evidence/migrate-$name.log"
  "${clean_env[@]}" PGPASSWORD="$migration_pass" "$pg_bin/psql" -Xq -v ON_ERROR_STOP=1 \
    -h 127.0.0.1 -p "$port" -U fixture_migrator -d "$name" -v runtime_role=fixture_runtime -f db/runtime-grants.sql
  test_env=("${clean_env[@]}" "PATH=$pg_bin:$PATH" "TEST_DATABASE_URL=$runtime_url"
    "TEST_MIGRATION_DATABASE_URL=$migration_url" "TEST_PROVISION_DATABASE_URL=$provision_url"
    "TEST_APP_PORT_OFFSET=${PHASE4B_APP_PORT_OFFSET:-0}" "GHUMIOO_WEBSITE_CONTENT_FIXTURES=$editorial_fixture"
    "GHUMIOO_WEBSITE_CONTENT_BUILD_ENABLED=$editorial_fixture" "GHUMIOO_QA_EVIDENCE=$evidence")
}

result=0
if [[ "$mode" == integration || "$mode" == all ]]; then
  integration_specs=(tests/integration/release-migrations.test.ts tests/integration/marketplace-foundation.test.ts
    tests/integration/supplier-onboarding.test.ts tests/integration/customer-comparison.test.ts
    tests/integration/supplier-documents.test.ts tests/integration/operator-security.test.ts)
  if [[ "$mode" == integration ]] && (( $# )); then integration_specs=("$@"); fi
  prepare_database phase4b_integration_test
  "${test_env[@]}" node node_modules/vitest/vitest.mjs run --config vitest.integration.config.mts \
    "${integration_specs[@]}" \
    2>&1 | tee "$evidence/integration.log" || result=1
fi
if [[ "$mode" == browser || "$mode" == all ]]; then
  if (( $# == 0 )); then
    set -- supplier-listing-publication.spec.ts supplier-voice-verification.spec.ts package-quotations.spec.ts
  fi
  prepare_database phase4b_browser_test
  "${test_env[@]}" node node_modules/@playwright/test/cli.js test --config playwright.foundation.config.ts \
    --workers=1 --reporter=list --output "$evidence/browser" "$@" 2>&1 | tee "$evidence/playwright.log" || result=1
fi
exit "$result"
