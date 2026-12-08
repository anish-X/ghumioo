# Phase 5B.1 privacy and consent

The isolated policy version `travel-opportunity-test-v1` identifies the consent notice, field allowlist and access rule. A verified owner explicitly agrees on the submitted request page. Agreement binds the policy version and exact revision. Submission itself grants no consent. Consent expires at the request deadline and the owner can withdraw it immediately while the request is open. Withdrawal persists for that revision. Old records carry no implicit consent.

| Projection field | Source |
|---|---|
| Category and requested quantity | The exact authorized service line. The interface uses the category’s unit. |
| General service destinations | Canonical catalogue IDs resolved for that line and shown as catalogue labels. |
| Travel window | Exact trip dates without time of day, or flexible duration in days. |
| Trip party | The summed traveller count. |

The server reads an explicit subset of revision columns and constructs the projection field by field. A strict schema validates the allowlist during issuance and each supplier read. Names, contacts, account and request identifiers, exact addresses, times, private notes, free text, custom places, service preferences, other service lines and all budgets are excluded from supplier records sent by the application. The opaque opportunity ID identifies the grant. Platform review shows the projection only when the window and consent are current.

Real disclosure has no activation switch in this phase. Test behavior requires both `OPPORTUNITY_ISOLATED_TEST_ENABLED=true` and `AUTH_LOCAL_TEST_MODE=true`, a loopback app origin, loopback SMTP and a loopback PostgreSQL database with an isolated `_test` name. The harness binds the test app to loopback. Keep real customer records out of this database. The regular intake gates and public operator MFA requirement are independent.

Production decisions include the legal basis and final notice, privacy and retention terms, recipient role policy, structured preferences, budget visibility and any approved way for a traveller to share more detail. Once a recipient has viewed a projection, withdrawal and revocation prevent subsequent server disclosures. The information already seen cannot be recalled.
