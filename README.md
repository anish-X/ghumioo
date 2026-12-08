# Ghumioo

Ghumioo is a Nepal-first travel marketplace. The repository contains the engineering foundation and product research.

## Local development

Use Node 24 and the pnpm version pinned in `package.json`.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [localhost:3000](http://localhost:3000) to browse the fixture storefront. Anonymous browsing needs no environment variables.

To enable accounts and private trip planning, install the PostgreSQL client and server binaries and OpenSSL. From the repository root:

```sh
pnpm dev:setup
pnpm dev:mail
```

Start `pnpm dev` in a second terminal and run `pnpm dev:diagnose` in a third. Register at `http://localhost:3000/register` and open the local verification mailbox at `http://127.0.0.1:8025/`. The setup command reuses its user-owned PostgreSQL cluster on port 55432 and migrates separate development and test databases. If your own PostgreSQL roles are already available, use the [manual setup](docs/recovery/67_DATABASE_SCHEMA_AND_MIGRATIONS.md). Runtime settings live in `.env.local`. Migration and test credentials use `.env.database.local`.

For current registration, correction, reset and local reviewer steps, use the [Phase 5A.1 owner guide](docs/recovery/90_PHASE_5A1_OWNER_TESTING.md). Start with the local inbox. New accounts choose their password after opening the verification link.

## Local owner demo

For the existing demo, run `pnpm demo:credentials` in a private terminal, then `pnpm demo:start`. For a new isolated demo, run `pnpm demo:init` once first. The launcher maintains its own persistent database and local mailbox. Check the local services with `pnpm demo:status`. [Open the loopback demo](http://127.0.0.1:3105/login)

For production-mode owner review, leave the existing demo running for its worker and mailbox. Run `pnpm demo:build-preview`, then `pnpm demo:preview`. Sign in again with the same synthetic credentials. [Open the production preview](http://127.0.0.1:3106/login) · [Owner screenshots and routes](docs/recovery/phase-5ux8-evidence/README.md)

The isolated demo starts with service-specific geographic matching, local mail, simulated SMS and automatic anonymous publication for eligible Hotels & Stays, Transport, Bus Rentals and Tours & Experiences offers. The default demo operator has separate permissions for internal quotation reading, exception decisions and suspension. Shortlisting is private and non-binding. The trip review supports service-specific scheduling, supplier availability confirmation and exact-version fixture acceptance. Payment is unavailable. [Owner walkthrough](docs/recovery/158_PHASE_5C3R_OWNER_TESTING.md) · [Four-category scope](docs/recovery/150_CONSUMER_QUOTATION_SCOPE_AND_TOURS.md)

## Hosted accounts

Use the [production owner checklist](docs/production/owner-deployment-checklist.md) to configure a protected Vercel Preview with separate PostgreSQL and Resend credentials. Keep public registration closed through the production readiness checks. [Vercel setup](docs/production/vercel-setup-guide.md) · [Environment variables](docs/production/environment-variables.md)

## Verification

```sh
pnpm typecheck
pnpm lint
pnpm test
pnpm exec playwright install chromium
pnpm test:e2e
pnpm build
```

The browser test builds the app and starts a local production server on port 3100. Install Playwright's Chromium binary once per environment or when Playwright changes versions.

Build with `pnpm build --webpack` and run `pnpm test:integration` and `pnpm test:foundation:browser` for the database-backed account and Travel Bidding suites. They use the dedicated test database and local SMTP listeners. The targeted commands are `pnpm test:bidding:integration` and `pnpm test:bidding:browser`. Development submission is closed by default. See the [authentication recovery](docs/recovery/72_AUTHENTICATION_RECOVERY.md) and [recovery tracker](docs/RECOVERY_PROGRESS.md).


Phase 5A adds private supplier drafts, platform review and approved organization workspaces. The normal environment has supplier submission closed; the isolated supplier suites explicitly enable it. Run `pnpm test:supplier:integration` and `pnpm test:supplier:browser` after building. See [supplier onboarding](docs/recovery/84_SUPPLIER_APPLICATION_IMPLEMENTATION.md).
