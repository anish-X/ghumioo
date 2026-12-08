# Phase 5B.1 completion report

## Implementation

The isolated foundation evaluates suppliers for each canonical Travel Bidding service line. It uses the supplier’s approved application revision and per-category catalogue coverage, current verification and commercial status, and an active organization. The operator can review reasons, inspect the allowed projection, create a grant, revoke it and inspect history. Supplier owners and admins see an authorized list, detail or empty state in their organization.

Migration 008 adds consent and grants. It was applied to the existing local development and isolated test databases. Existing request and application revisions remain usable. The wizards use smaller category cards, per-service locations, document-flow actions and separate treatment of current profiles and business-wide declarations.

Each grant binds one supplier, one service line and one exact submitted revision. It discloses category, quantity, canonical locations, the permitted date window and total party size. Contacts, addresses, free text, preferences, budgets, unrelated services and the underlying request ID stay out of the supplier response. Issuance requires versioned owner consent and a permitted operator. Withdrawal, expiry, revision replacement, suspension and loss of scope or access deny subsequent reads. Declared capacity remains separate from availability.

## Verification

| Check | Result |
|---|---|
| Route type generation, TypeScript, ESLint and diff validation | Passed |
| Webpack production build | Passed |
| Unit tests | 65 passed |
| PostgreSQL integration tests | 28 passed |
| Authenticated Chromium | 11 passed, including both focused journeys |
| Public storefront Chromium cases | 146 passed |
| Visual evidence | 41 focused captures at five CSS viewports and two paired baseline crops |

The integration cases verify concurrent and repeated grants, single- and multi-category requests, transport and hotel locations, legacy scope exclusion, closed gates, Origin checks, approval and membership permissions, live verified accounts, tenant-safe direct URLs, expiry, withdrawal, revocation and replacement. They verify the strict projection, HTML exclusions, private response headers, audit payloads and runtime database privileges.

The sandboxed PostgreSQL bind attempt failed and the local cluster was restarted before applying migration 008. Initial test runs exposed an occupied local port, an integration fixture that reached the consent throttle, two browser selectors with an ambiguous link or status text, and a clear closed-sharing message that needed restoring. Port selection and fixtures were corrected, the message was restored and the affected cases passed on rerun. A sequential confirmation run was interrupted. The final parallel authenticated run passed all 11 cases. The standalone storefront server emitted existing account-session warnings. The authenticated suites used the isolated PostgreSQL database and SMTP fixture. The build used the established Webpack path. The optional 21st catalog tool was unavailable offline. Physical-device, assistive-technology and public deployment checks remain open.

The normal-development intake gates and opportunity disclosure are closed. Release decisions include the consent and privacy policy, test expiry defaults, recipient roles, geographic and commercial criteria, legacy supplier remediation, evidence and retention policies, production email and administrator MFA. Phase 5B.2 can use the durable grant as the authorization anchor for an immutable quotation in a separately approved milestone.

[Architecture](99_PHASE_5B1_ARCHITECTURE.md) · [Matching](100_PHASE_5B1_MATCHING_CONTRACT.md) · [Privacy](101_PHASE_5B1_PRIVACY_AND_CONSENT.md) · [Grant lifecycle](102_PHASE_5B1_OPPORTUNITY_AUTHORIZATION.md) · [Owner testing](103_PHASE_5B1_OWNER_TESTING.md) · [Screenshots](104_PHASE_5B1_UX_AND_SCREENSHOTS.md) · [Phase 5B.2 readiness](106_PHASE_5B2_READINESS.md)
