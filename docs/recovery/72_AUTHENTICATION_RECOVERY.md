# Phase 4A.1 authentication recovery

## Reproduction and root cause

On 5 December 2026 in Nepal, Chromium reached the owner's running `http://localhost:3000` development app. Both `/login` and `/register` rendered “Account services are currently unavailable.” The environment had no local configuration file, and the running process had no inherited database or mail settings. `foundationConfig()` returns null when `DATABASE_URL` is absent. The Phase 4A integration harness supplied its own credentials, SMTP listener and canonical origin.

Host PostgreSQL was listening on port 5432. The local login had no superuser, database creation or role creation privileges and there was no Ghumioo database. The recovery uses the installed PostgreSQL binaries to start a separate user-owned cluster. It leaves the system cluster alone and listens on port 55432. Development and test databases each have a restricted runtime role and a separate migration owner. The generated files are mode 0600. The local SMTP catcher listens only on loopback and keeps up to 50 messages in memory.

## Start the development environment

Use Node 24 or another supported project version, the pinned pnpm version, local PostgreSQL binaries and OpenSSL. From the repository root:

```sh
pnpm install --frozen-lockfile
pnpm dev:setup
pnpm dev:mail
```

In a second terminal:

```sh
pnpm dev
```

In a third terminal, run `pnpm dev:diagnose`. Open `http://localhost:3000/register` and check `http://127.0.0.1:8025/` for verification or reset mail. The application origin and browser origin must agree, including port and hostname. Mailpit can also be used on the configured SMTP port. The included catcher is suitable for disposable development mail.

Run `pnpm dev:setup` after a reboot or when migrations change. It keeps existing databases and credentials and applies new migrations and grants. If `.env.local` already contains independently managed settings, provision that database using the alternative commands in [database setup](67_DATABASE_SCHEMA_AND_MIGRATIONS.md). Runtime settings belong in `.env.local`. Migration and test credentials belong in `.env.database.local` or the invoking maintenance environment.

The readiness command uses Next.js development environment precedence, validates the canonical origin, checks PostgreSQL connection, roles and foundation table access, verifies SMTP connectivity, and requests the live sign-in page. It prints field names and check results without credentials. When configuration or the database is unavailable, the auth screens offer a recovery link. Loopback aliases that do not match the configured origin offer a link to the configured site. Provider origin checks, email verification and live session checks remain enforced. Next development request logging excludes auth token routes. An initial setup command passed a database URI as a database name. PostgreSQL included a disposable credential in its error output. The setup now passes the connection details separately and the generated local database credentials were rotated before verification.

In the sandbox, pnpm's package-manager download lock was read-only. With dependencies already present, verification used `npm_config_manage_package_manager_versions=false` for the installed command and approved loopback subprocess access.

[Normal-development browser log and screenshots](../../references/recovery/account-recovery/)
