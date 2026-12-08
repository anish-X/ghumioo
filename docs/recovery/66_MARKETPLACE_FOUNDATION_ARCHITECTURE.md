# Phase 4A marketplace foundation architecture

**Decision · 4 December 2026, Nepal time.** Keep the Next.js App Router modular monolith. PostgreSQL owns persistent identity, profiles, roles, organizations, invitations and audit history. Public fixture reads retain their existing paths and require no database. Account surfaces check their own session at request time. The public header reads a private, uncached boolean so catalogue routes retain their existing static rendering.

## Technology decision

| Option | Fit |
| --- | --- |
| PostgreSQL with node-postgres and node-pg-migrate | Selected. The existing repository has no ORM. Parameterized queries, checked-in SQL, explicit row locks and access grants support the small model. The same PostgreSQL pool serves the auth adapter and domain services. A separate migration connection owns the schema. |
| Prisma ORM with PostgreSQL | Supports PostgreSQL transactions, versioned workflows and Next.js. Adds a generated client and adapter/configuration for a model that currently needs direct control over partial indexes, locks and privileges. Revisit when query-model complexity warrants it. |
| Better Auth with email/password and SMTP | Selected. The library owns credential hashing, database sessions, verification, recovery, origin checking and auth throttling. Email and database are portable, and can run locally. The operator owns delivery, patching, secrets, uptime and access controls. |
| Auth.js Credentials | Requires application-owned credential persistence and registration/recovery workflows for this use case. |
| Managed identity | Reduces identity operations but requires provider configuration, account lifecycle and a commercial decision. No provider account or credential was supplied. |

[Better Auth Next.js integration](https://better-auth.com/docs/integrations/next) · [PostgreSQL adapter](https://better-auth.com/docs/adapters/postgresql) · [Email and password](https://better-auth.com/docs/authentication/email-password) · [Auth.js Credentials](https://authjs.dev/getting-started/authentication/credentials) · [Prisma PostgreSQL adapter](https://www.prisma.io/docs/orm/core-concepts/supported-databases/postgresql) · [node-postgres transactions](https://node-postgres.com/features/transactions)

## Module dependencies

- App Router pages read account and organization services. Server actions validate form field selection and call the same services. Account forms submit to the restricted Better Auth route handler.
- Authorization resolves a provider session plus an active, verified PostgreSQL identity. Services enforce ownership, platform grants and active scoped membership in the same transactions as protected operations.
- Database setup owns environment validation, pooling, transactions, migrations and grants. Audit writes use the service transaction. Presentation receives limited account and organization records.
- Charter return handling uses the existing catalogue parser and serializer server-side. No client package imports server persistence. Future private traveller requests, direct bookings and agency RFQs have separate service boundaries.

**Implementation checkpoint.** Batch A established the stack and authorization boundary. Batch B added versioned SQL and runtime grants. Migration verification and test evidence are recorded separately as they are run.
