# Administrator authenticator apps

Ghumioo administrators sign in through Better Auth and use a QR-enrolled authenticator app for operator access. The server checks the active personal session, verified email, live administrator grant and TOTP assurance. Current assurance lasts up to 30 minutes. Operations that require recent assurance use a five-minute window. Capability, contact verification, tenant, resource and independent review checks still apply.

Historical WebAuthn credentials, audit records and migration history remain in the database. Administrator verification reads assurance linked to an active TOTP credential and the configured key ring for the current origin. The operator endpoint accepts TOTP commands only. The isolated fixture operator mode remains available for synthetic tests and the existing local demo.

## Enrollment and recovery

- An authorized migration owner verifies the active administrator and uses `node scripts/operator-security.mjs --local enroll-totp <email>` to issue a 15-minute single-use bootstrap authorization. Use `--test` only with a disposable loopback database. Transfer the code privately.
- In **Account security**, the operator signs in, enters the authorization, scans the QR code and confirms a six-digit code within five minutes. Save the ten one-time recovery codes and verify with a fresh code from the app. Setup confirmation alone leaves the session without operator assurance.
- Replacing the app requires recent verification from the current app at both setup and confirmation, plus a code from the replacement app. Replacement revokes the old credential, clears assurance, signs out other sessions and generates new recovery codes. Regenerating recovery codes also requires recent TOTP and invalidates old codes and recovery assurance.
- A recovery code records recovery status in Account security. It cannot open platform operations, authorize a credential change or substitute for recent TOTP. If the operator loses the app, the migration owner independently verifies the operator and runs `node scripts/operator-security.mjs --local recover-totp <email> --confirm-recover=<email>`. This audited reset revokes credentials and sessions, clears pending authorizations and codes, and issues a fresh one-time TOTP authorization. Preserve the audit and transfer the new authorization privately.

## Database and keys

[Migration 043](../../db/migrations/043_operator_totp.sql) stores encrypted TOTP credentials and pending setups, recovery digests and a TOTP reference on the existing operator assurance table. Assurance is bound to the session, administrator grant, identity generation and allowed origin. Transactions enforce one-time use of accepted app codes and recovery codes, and retain per-source and per-account verification limits. [Runtime grants](../../db/runtime-grants.sql) remain scoped to the operations needed by the application.

Use a dedicated random 32-byte key represented as 64 hexadecimal characters. `OPERATOR_TOTP_KEYS` accepts up to four comma-separated keys with the current key first. Retain earlier keys until affected operators replace their apps. Key loss requires audited owner recovery. Disabled TOTP and missing or invalid keys keep administrator operations closed.

## Release and rollback

- Hosted activation requires separate owner authorization. For the verified ledger `001–040`, the production-shaped rehearsal used `node scripts/migrate.mjs --operator-totp-release` to apply `043` and omit fixture migrations `041` and `042`. Apply the corresponding runtime grants only in an authorized release. The normal full-directory runner is for the complete source ledger.
- The historical production migration-owner authentication failure, PostgreSQL `28P01`, remains unresolved. Confirm the exact TLS-verified owner connection, backup and restore coverage, and dedicated key custody before authorizing release. Hosted TOTP uses `GHUMIOO_HOSTED_OPERATOR_TOTP=true` on the canonical production origin, with the approved key ring. The maintenance CLI also supports an explicitly authorized `--production` owner run using its target checks and confirmation arguments.
- Before hosted rollout, retain and verify a compatible TOTP-only application artifact against migration `043` and the retained keys. Rehearse the audited owner reset against an isolated restore. If a verified compatible artifact is unavailable, keep operator operations closed while recovering the TOTP application. A historical WebAuthn-only deployment cannot serve TOTP-only operators. No hosted rollout or rollback was executed in this phase.

## Local verification

The TOTP-only change passed 55 unit tests, 22 focused PostgreSQL tests and five Chromium scenarios. Chromium covered enrollment, customer status step-up, supplier voice, synthetic documents and editorial publication. The masked enrollment and step-up views were checked at 390, 768 and 1440 CSS pixels. Scoped ESLint, frozen-lockfile validation, TypeScript and a production-mode Webpack build passed.

The notification migration test now compares the forward ledger with the source migration directory. Its historical SMS recovery assertions passed alongside the notification operator authorization case. The separate production-shaped migration test still passed with ledger 040 plus explicit 043, omitting fixtures 041 and 042 and retaining a historical WebAuthn credential.
