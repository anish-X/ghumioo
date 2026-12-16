# Checkpoint B · Hosted migration and runtime grants

**Blocked before authorization.** No migration or grant command ran against the hosted database. The verified release candidate is `4a58f562a14ff17fd5aed1d14a42336a44b53be8`. The current target is Neon `jolly-night-27680027` / `br-snowy-bonus-biuosmau` / `ep-aged-grass-bi0yj1zd` / `neondb`. The last read-only ledger had 34 ordered entries and the canary was paused with one retained queued notice.

| Approved-operation input to review | SHA-256 |
| --- | --- |
| `db/migrations/035_local_otp_dispatch.sql` | `f0b0fef8fe53317f23a3c61ff684492ea2c31f94652ab7a343bcd383f6c5da2f` |
| `db/migrations/036_sparrow_mock_otp.sql` | `3bc61d5db603c9dfa53349fb25a2d88a1a41557c45be4aa4ed5b4619d0de2981` |
| `db/migrations/037_hosted_otp_contract.sql` | `def9236b84dc82d210c4646e4a4dc8e0cd9bc3548b2f43d7d23d10762ee20c24` |
| `db/runtime-grants.sql` | `1ac4f3fe190d35f009d51d79eaa2ed6a10176a17923555286e847c463617ef9d` |

After recovery verification and separate owner authorization, reconfirm the live target, TLS hostname verification, `neondb_owner` and `ghumioo_staging_app`, ledger 001–034, absent hosted OTP objects, paused email baseline, file hashes and an exact recovery point still inside the verified window. Compare the staging and production identities. Any mismatch stops the operation. Use a private environment loader for the direct owner's `MIGRATION_DATABASE_URL` and verified libpq connection settings. Credentials stay in the process environment of the authorized command, and audit reports retain sanitized results.

```sh
node scripts/migrate.mjs
psql -X --single-transaction -v ON_ERROR_STOP=1 \
  -v runtime_role=ghumioo_staging_app -f db/runtime-grants.sql
node scripts/migrate.mjs
```

The runner checks order and applies pending SQL in one transaction. Expect 035, 036 and 037 and a repeat reporting zero pending migrations. The grant application has its own transaction. If it fails after the schema commits, stop additional mutations, record the committed state and review the failure and proposed recovery with the owner.

035 and 036 add the durable dispatch tables and fixture safeguards. 037 adds the database-bound policy, scoped job/receipt constraints, index and owner-controlled SQL functions. Hosted policy remains absent at initial migration. The non-fixture grant path restricts direct OTP job, receipt and mock-control privileges. The existing audit INSERT is retained and ledger and audit reads remain denied. The approved file set excludes `db/otp-rehearsal-grants.sql`, worker credentials and pause credentials. [Migration and grant contract](../6.3R3B1C1-hosted-otp-rehearsal/02_MIGRATION_AND_RESTRICTED_GRANTS.md)

After the authorized operation, compare ordered ledger 001–037, ownership, constraints, indexes, function safe search paths and PUBLIC execution ACLs with the candidate. Check no hosted activation, jobs, reservations or worker authorization. Check live pooled denials for ledger, audit, direct OTP and worker functions. Compare aggregate accounts, catalogue, retained email and supplier notification evidence against the preflight. Verify the existing staging deployment after 037 through approved non-dispatching sign-in, session, registration, account, supplier, catalogue and notification checks. Preserve the forward schema if an application rollback is sufficient. Review actual results and obtain separate approval before Checkpoint C.
