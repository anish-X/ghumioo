# Staging recovery, migration and release

## Read-only preflight

Neon Launch is live. Project retention remains 21,600 seconds, both branches report `protected: false`, the project lists zero snapshots and the staging snapshot schedule is empty. The connector did not report an oldest available timestamp or restorable LSN. The read-only staging observation at `2026-12-16T05:33:48.248Z` is a timestamp for the inspected state. A fresh point from the provider restore picker is required for the approved rehearsal. Time Travel Assist can allocate temporary resources and requires authorization. The project connection reports ADMIN, and 1C.2 established direct TLS-verified owner and restricted pooled stage access. The recovery operator’s identity and target access are pending. [1C.2 recovery evidence](../../phase-6/6.3R3B1C2-protected-staging-release/01_HOSTED_RECOVERY_AND_FALLBACK_EVIDENCE.md) · [Neon Instant Restore](https://neon.com/docs/postgres/backup-restore/branch-restore)

The catalog-only and aggregate SQL check on staging `br-snowy-bonus-biuosmau` / `ep-aged-grass-bi0yj1zd` / `neondb` found 34 ordered migrations, zero durable OTP dispatch tables, ledger and audit SELECT denied by the runtime grants, zero enabled email controls, seven accepted reservations, zero open and one queued password-change notice. Supplier notification jobs counted zero. Historical direct denial tests returned SQLSTATE 42501. The current inspection used privilege predicates and did not dispatch or read restored row contents.

Vercel staging custom environment `env_Yr7mcobwCGP0imL49J83VWH2hIfd` maps `staging.ghumioo.com` to READY `dpl_AMepqdV7rSJdjkGWwvF2r2CjaUeq` in `sin1`. Anonymous login returned Vercel Authentication. The production deployment remained `dpl_BP2aXW9AsCt6rEFx95ZmZjpMavNj`. Canonical staging app authentication and supplier smoke remain pending behind the perimeter.

## Approval 1 · Isolated recovery rehearsal

Approve one point-in-time child branch named `staging-recovery-63r3b1c2` from staging, with no compute at creation, and one ephemeral 0.25-CU compute only after verifying isolation. Use the exact UTC point or LSN surfaced by Neon immediately before creation. Neon documents freshly generated role passwords for children of protected branches. Confirm this applies to the proposed historical branch and its exact roles, and approve parent protection separately if required. While the target has zero computes, provision exclusive access for the named recovery operator and verify new target-local owner/runtime credentials or revocations for every inherited login. If an endpoint would expose the restored database before this can be done, require a supported per-target network isolation mechanism before attaching compute, or keep the rehearsal blocked. Mark the target protected if supported and keep it unlinked from Vercel. Avoid broad project allowlist changes that affect existing environments. [Neon branch operations](https://neon.com/docs/manage/branches)

Limit the exercise to one hour of active 0.25-CU compute, up to 0.25 CU-hour or about USD 0.0265 at listed rates, plus applicable retained changes, storage or branch charges. Confirm current quota headroom, branch allowance and the owner’s cleanup approval. The compute shares the production/staging quota. Use approved synthetic identities and a private harness with delivery, registration and workers closed, no live provider credentials, exact database name and verified TLS. Compare ordered ledger, owner and runtime ACLs, application/schema compatibility, representative aggregate account and catalogue integrity, seven accepted reservations and the retained notice. Exercise sign-in, sessions and route denials. Record counts and permission outcomes privately. The restoration succeeds only when the isolated target can actually serve the disabled application.

Rollback and cleanup use the isolated IDs only. Shut down the private harness, remove ephemeral access, lift protection on the exact temporary target if needed, and delete the temporary compute and branch under the same cleanup authorization. Confirm their disappearance and the original branch and alias identities. Keep the existing staging database in place throughout. An approved provider restore point, operator and isolation plan remain the blockers to submitting the resource creation request.

## Fallback

Retain the current exact deployment ID as the proposed immediate application fallback and verify an authorized alias reassignment procedure that keeps Vercel Authentication. Its uploaded file inventory has six differences against archived `c5a34964bec301835804019bff5f8cf3e107da21` and has no attributed Git SHA. A targeted Vercel API read verified the SHA-1 file IDs before comparing the six complete files to the archive in memory. [Vercel deployment files API](https://vercel.com/docs/rest-api/deployments/get-deployment-file-contents)

| File | Targeted comparison |
| --- | --- |
| `package.json` | Manifest differs. Direct dependencies, development dependencies, engines and scripts compare equal. |
| `pnpm-lock.yaml` | One differing block totaling 204 fewer lines in the hosted file. Verify a frozen archived build as its own artifact. |
| `src/server/auth/lifecycle.ts` | Registration proof/transaction ordering differs, as does email-change notice generation and a later account-lifecycle expression. |
| `src/server/email/outbox.ts` | Canary eligible job selection and dispatch arguments differ, particularly changed-address notices. |
| `src/server/email/staging-canary-config.ts` | Window, sender/reply-to and post-change policy configuration differ. |
| `src/server/email/staging-canary.ts` | Job eligibility, template path, proof and prior accepted-notice checks differ for email changes. |

Keep the canary paused on either artifact. Confirm archived registration closure, sign-in, sessions, private supplier access, queued notice preservation and absent dispatch in the private recovery harness before accepting it as the secondary fallback. Historical 034/037 browser checks provide local compatibility evidence. [Local archived fallback rehearsal](../../phase-6/6.3R3B1C1-hosted-otp-rehearsal/03_BACKUP_RECOVERY_AND_ROLLBACK_REHEARSAL.md)

## Approval 2 · Forward migration and runtime grants

After recovery and fallback acceptance, approve migration and restricted grant changes for staging only. Use a clean export of `4a58f562a14ff17fd5aed1d14a42336a44b53be8` and verify tree `e1c01b17d82521c85b2a9241d8baf5d2a8f7de9e`. Capture a fresh verified pre-migration point and ledger, roles, canary and quota state. The existing direct-owner migration runner and the restricted grant script have independent transaction boundaries. Planned hashes match the prior checkpoint:

| File | SHA-256 |
| --- | --- |
| `035_local_otp_dispatch.sql` | `f0b0fef8fe53317f23a3c61ff684492ea2c31f94652ab7a343bcd383f6c5da2f` |
| `036_sparrow_mock_otp.sql` | `3bc61d5db603c9dfa53349fb25a2d88a1a41557c45be4aa4ed5b4619d0de2981` |
| `037_hosted_otp_contract.sql` | `def9236b84dc82d210c4646e4a4dc8e0cd9bc3548b2f43d7d23d10762ee20c24` |
| `db/runtime-grants.sql` | `1ac4f3fe190d35f009d51d79eaa2ed6a10176a17923555286e847c463617ef9d` |

Run `node scripts/migrate.mjs` with the approved direct TLS-verified staging owner connection, apply `db/runtime-grants.sql` in a single transaction for `ghumioo_staging_app`, then rerun to require no pending work. Verify ordered ledger 001–037, exact object owners and safe function ACLs, live pooled SQLSTATE 42501 for ledger, audit and direct OTP access, no rehearsal grants or live worker credentials, and zero hosted policy, jobs and reservations. Verify the seven accepted email reservations, one retained notice and pause remain before and after. Migration consumes ordinary compute and may require DDL locks. On migration failure rely on its transaction rollback. If grants fail after migration commits, stop and review the committed state. For application failure preserve forward schema when fallback is compatible. Any data restore requires a separate decision, especially after later writes. [Migration runbook](../../phase-6/6.3R3B1C2-protected-staging-release/02_HOSTED_MIGRATION_AND_RUNTIME_GRANTS.md)

## Approval 3 · Disabled staging deployment

After successful migration and grants, approve a deployment to the existing custom staging environment only. Build the verified archive with the frozen lockfile via the explicit `--target=staging` route. Record archive digest, Git source/tree, deployment ID, protection, scoped variables and `sin1`. A normal staging build and smoke consume existing metered platform resources. Preserve the production deployment and Git ref. Keep all provider and scheduler gates closed.

Use approved synthetic customer and supplier sessions to test sign-in, browser persistence and sign-out, account security, registration closure, signed-out denial, cross-tenant workspace isolation and all 14 category entry points. Verify disabled SMS and absence of jobs, notification dispatch and new reservations. Capture representative desktop, tablet and phone behavior and record actual deployment identity with production rechecked. If compatibility or protection fails, use the separately authorized current-artifact fallback after closing admissions and validating schema compatibility. [Existing smoke plan](../../phase-6/6.3R3B1C2-protected-staging-release/03_PROTECTED_DEPLOYMENT_AND_SMOKE_TESTS.md)
