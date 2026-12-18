# Migration, release, cost and owner handoff

## Migration and rollback

`042_website_content_fixtures.sql` follows 041 in the existing ordered ledger. It adds one table and one partial index. A target and sequence identify each event, with a self-reference on target and selected revision for publish and restore. Check constraints bound payload size and event shape. Server validation additionally enforces supported targets, valid payloads and eligible revision kinds. The migration creates zero initial editorial rows and requires no content backfill. Its runtime grants require the table to exist and a `_test` database. Audit events use the existing audit table. [Migration 042](../../../db/migrations/042_website_content_fixtures.sql) · [Runtime grants](../../../db/runtime-grants.sql) · [Migration runner](../../../scripts/migrate.mjs)

For local recovery, restore the previous publication from history when appropriate. To close the entire fixture workflow, turn off its runtime flag and start the server again. A closed build also removes the editorial lookup from public rendering. The feature then uses its built-in copy. Keep the additive migration and its history in place. The migration is forward-only. A destructive cleanup would lose draft and publication history and requires a separate data decision.

For any separately approved hosted release, establish an exact build and migration checkpoint, verify a recovery point and rehearse with isolated synthetic data. An approved release needs an explicit production authorization policy, restricted runtime grants and a host-capable enablement design. The current fixture flag and test grants cannot enable hosted editing. Once those prerequisites are implemented, verify migration order, public fallback, private preview responses, revocation, publish and rollback on the intended runtime. Confirm the previous application can run against the additive schema before cutover. Keep Phase 4B's protected rollout and rollback gates in force. [Release readiness](../phase-4b-release-readiness.md)

## Infrastructure and cost

The phase used the existing local production build, PostgreSQL, Chromium and fixture accounts, with generated data and already-shipped media. No hosted project, Neon database, storage, third-party CMS, scheduled job, paid service or dependency was added. Incremental fixed infrastructure cost for this checkpoint is **$0**.

A future hosted design would use the existing application and database plan. Metered changes would depend on request-time database reads, revision and audit retention, build and image processing, bandwidth, backups and any protected staging rehearsal. Measure those against an owner-approved budget before activation. The local fixture does not provide a hosted bill estimate or a load test. [Phase 4A cost assumptions](../phase-4a-technical-audit.md#11-migration-infrastructure-and-cost-implications)

## Owner decisions

| Decision | Before a hosted editorial release |
| --- | --- |
| Authority | Name editorial owners and approve who can edit, preview, publish and restore. Decide whether to separate editor and publisher grants and require a second approver. Approve affiliation, revocation and emergency rollback rules. |
| Content and rights | Confirm owners for the homepage, category copy and Help. Approve permitted claims, privacy rules, photo usage and attribution. Additional pages, category image selection, translations and uploads require explicit scope. |
| Lifecycle | Decide whether to support scheduling, unpublish, return to built-in content per page, longer history, archive or retention limits. Approve audits for read and denied actions and who may inspect them. |
| Release | Approve staging, schema and capability changes, backup and restore rehearsal, caching strategy, telemetry, metered limits and any rollout. |

## Phase 4F

Phase 4F remains a separate owner decision. The Phase 4A audit proposes catalogue acceptance across all 14 categories, bounded published inventory queries, consistent destination and category inventory, expired-listing policy, supplier and operator coverage, and isolated rollback and restore practice. Keep supplier listing approvals independent of website content and preserve the Phase 4D collection boundary. A genuine-supplier pilot and any reservation, payment, agency procurement or commercial launch need their own authorization. Include a dedicated completion report, recovery tracker update and phase-specific technical records when warranted. [Phase 4A catalogue integration plan](../phase-4a-technical-audit.md#10-phases-4b4f) · [Recovery tracker](../../RECOVERY_PROGRESS.md)
