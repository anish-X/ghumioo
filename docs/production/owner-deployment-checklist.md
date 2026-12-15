# Owner deployment checklist

## Current checkpoint

- [ ] Review Phase 3A historical acceptance evidence and the Phase 3B.0 changes and decision ledger. Confirm toolchain disposition before future deploy. [Completion](phase-6/6.3R3B0-acceptance-and-sms-readiness/00_COMPLETION_AND_FINDINGS.md)
- [ ] When authorized private access is available, confirm the closed deployment on `staging.ghumioo.com`, Vercel Authentication and all staging aliases in the existing `ghumioo` project. Confirm no automation bypass credentials, no canary variables or dispatch authorization, no permanent scheduling and no SMS provider credentials.
- [ ] Confirm authenticated staging registration is closed, the Neon email pause is active and canary history is retained. Check the test accounts remain mobile-unverified. Confirm the existing public production alias and its deployment assignment privately. [Current verification limits](phase-6/6.3R3B0-acceptance-and-sms-readiness/01_PHASE_3A_INDEPENDENT_ACCEPTANCE_AUDIT.md)
- [ ] Confirm approval boundaries for mandatory email and mobile collection, distinct verification states, existing catalogue, four consumer bidding categories, agency RFQ and supplier workflow. [Policy matrix](phase-6/6.3R3B0-acceptance-and-sms-readiness/07_MOBILE_VERIFICATION_POLICY_FOR_OWNER_APPROVAL.md)
- [ ] Review Aakash SMS transactional API routing and written terms before purchase, while preserving Resend and Zoho roles. [Procurement gate](phase-6/6.3R3B0-acceptance-and-sms-readiness/08_SMS_COST_AND_PURCHASE_RECOMMENDATION.md)

## Before a future authorized rollout

- [ ] Use the protected custom target and known Neon branch. Verify backup/restore, restricted pooled role, migration ledger and repeat, and operator separation. Approve schema and app cutover independently. [Database guide](database-migration-guide.md)
- [ ] Keep provider credentials, notification allowlists, exact sender/from/reply, queue pause, budgets and operator credentials scoped and approved. Review synthetic and hosted coverage, failures and rollback.
- [ ] Separately authorize each of real SMS, scheduled workers, hosted WebAuthn and production. Maintain closed commercial switches until their independent reviews.
- [ ] Validate inventory, pricing, payment, reconciliation/refunds, fulfilment and exact contact-disclosure checks before a commercial release. Capture test evidence privately and keep dormant supplier and traveller submission closed until approval.
