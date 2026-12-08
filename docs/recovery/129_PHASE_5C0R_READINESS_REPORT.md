# Phase 5C.0R business model correction and architecture readiness

Historical architecture. The owner’s current publication and post-payment coordination directions are in the [automatic anonymous quotation architecture](142_AUTOMATIC_ANONYMOUS_QUOTATION_ARCHITECTURE.md).

**Status** · Architecture checkpoint complete for owner review · 6 December 2026, Nepal time. Implementation requires separate authorization.

## Executive summary

Ghumioo's customer bidding business follows **Customer ↔ Ghumioo ↔ Supplier**. A verified customer submits a trip with service lines and consent. Ghumioo automatically matches eligible, approved suppliers within 50 km of the initial travel location by default. Suppliers bid privately against anonymized opportunities. The customer compares anonymous, versioned offers and directs questions, negotiation requests and selections for finalization to Ghumioo. Ghumioo privately coordinates terms and availability with suppliers. Only after the supplier reconfirms the exact final terms, the customer agrees and the required payment is verified for that deal and service line may Ghumioo release minimum approved details to the matched parties.

The shared customer–supplier transcript in Phase 5C.1a conflicts with this model. The old Phase 5C.1b plan is paused and superseded. The repository audit found no application route or server action exposing the service. Its legacy server-only demo opt-in should remain disabled. Keep migration 011 and historical reports as evidence. A future authorized checkpoint retires the old enable path and narrows legacy access.

Direct catalogue booking, the fourteen canonical category routes, verified accounts, supplier onboarding and the separate agency RFQ product remain part of Ghumioo. Existing local demo requests, grants, quotations and preferences remain useful for testing. An anonymous customer preference carries no operational or financial commitment.

## What the audit found

| Area | Existing behavior and proposed disposition |
|---|---|
| Accounts, suppliers and travel requests | Retain verified sessions, supplier organization authorization and approval history, request and quotation revisions, cancellation, consent and private planning selections. Extend grant checking to revalidate the requesting customer's active, verified status: existing supplier reads and bid writes can still honor an active grant after traveller suspension or verification loss. |
| Customer comparison | High-priority privacy conflict in the gated demo. The comparison, offer detail and request summary expose the approved supplier name, including accessible text. The customer projection uses the raw supplier quotation ID/version and supplier pricing components. It already narrows raw bid content. Replace it with an independently published offer layer, scoped anonymous references and approved customer-facing price construction. Preserve review/withdrawal and current-version checks. |
| Supplier opportunities and matching | Current supplier projection omits customer name, contact, exact address and private total budget. Staff search eligible candidates and manually issue grants. The current supplier and request models have canonical locations and approved category/area data, without verified coordinates or radius matching. Add reviewed operating points and service coverage, a consent-bound geographic worker and event delivery. |
| Notifications | Existing encrypted account mail and local SMTP can inform the design. No marketplace opportunity SMS, email or persisted in-app notification infrastructure was found. Add reliable scoped delivery and provider adapters; use generic notices and keep the portal authoritative. |
| Operations and messaging | Existing platform administration has gate/role checks without travel case assignment. Build assignment-based operations. Reuse append-only storage, authorization refresh, command, cursor, rate and locking patterns from 5C.1a inside independently secured customer, supplier and internal channels. |
| Commerce and disclosure | Add supplier reconfirmation, explicit final customer agreement, version-bound deals, payment evidence and service-line-specific identity grants through separate milestones. Keep booking confirmation and post-payment contact permission independent. |

The source and route references, current reachability and containment recommendations are in the [implementation audit](130_PHASE_5C0R_IMPLEMENTATION_AUDIT.md#privacy-findings-and-immediate-containment). Keep the legacy named comparison and manual grant flows limited to synthetic loopback/fixture data. Keep the opt-in messaging gate off. Phase 5C.0R records the findings and controls proposed for implementation. It changes no application gates or persisted state.

## Review pack

| Deliverable | Repository record |
|---|---|
| Corrected requirements and active recovery status | [Product requirements](../PRODUCT_REQUIREMENTS.md#customer-bidding-and-agency-quotations) · [Recovery tracker](../RECOVERY_PROGRESS.md#phase-5c0r-business-model-correction-and-architecture) |
| Source audit, migrations through 011 and module disposition | [Existing implementation and privacy audit](130_PHASE_5C0R_IMPLEMENTATION_AUDIT.md) |
| Geographic strategies for all 14 categories and notification architecture | [Matching and notification contract](131_PHASE_5C0R_MATCHING_AND_NOTIFICATIONS.md) |
| Anonymous bidding, PostgreSQL ER diagrams, versioning, deal state, payment and disclosure | [Offers, deals and disclosure](132_PHASE_5C0R_OFFERS_AND_DEALS.md) |
| Complete journeys, intermediary channels, ops workspace, role/visibility matrix and threats | [Intermediary operations and security](133_PHASE_5C0R_INTERMEDIARY_OPERATIONS_AND_SECURITY.md) |
| Revised routes, components and responsive evidence | [Current route map](../ROUTE_MAP.md) · [Proposed routes and components](133_PHASE_5C0R_INTERMEDIARY_OPERATIONS_AND_SECURITY.md#revised-route-map-and-component-inventory) · [Wireframe board](phase-5c0r-wireframes/index.html) · [Captures and test evidence](phase-5c0r-wireframes/README.md) |
| Public UX precedents and provider research | [Research and verification limits](134_PHASE_5C0R_RESEARCH.md) |
| Dependency-aware roadmap, additive migration, recovery, tests and policy approvals | [Roadmap and acceptance plan](135_PHASE_5C0R_ROADMAP_AND_ACCEPTANCE.md) |

## Decisions needed for the next checkpoint

Approve the scope of a fixture-first **5C.1R anonymous bidding and privacy foundation**. Decide the first categories and permissible fields, which material-identity cases to hold, private-budget defaults and future separate consent, publish/review policy, initial customer price basis and restricted retention handling. An internal shadow projection can be evaluated while customer-visible policy decisions are pending. The recommended order within 5C.1R is to contain legacy disclosure and recheck traveller authority, build the immutable anonymous offer and preference boundary, then verify projections and compatibility before any rollout.

Geographic semantics, category anchors, coverage exceptions, delivery policy and volume limits are 5C.2R decisions. The initial recommendation is inclusive geodesic matching with an approved category matrix and explicit consent for alternate anchors. Commission, advance/deposit/full payment, booking semantics, dispute handling and approved disclosure fields have their own later approval gates. [Owner decision register](135_PHASE_5C0R_ROADMAP_AND_ACCEPTANCE.md#owner-decision-register)

## Verification and limits

- The audit inspected routes, authorization, source, test infrastructure and migration files in the existing checkout. No deployment state, running feature configuration, database values or runtime privileges on a connected database were assumed from source. Historical completion reports remain in place.
- Fresh checks passed for 151 unit tests in 13 files using the installed Vitest binary, ESLint and TypeScript with the current generated Next.js types. The default pnpm invocation could not write its package-manager store lock in the sandbox, so checks used installed binaries directly. No Next.js build, database-backed application suite, demo browser flow or live provider capability was re-executed here.
- Playwright checked 50 static wireframe screens at five viewport sizes, including keyboard and emulated touch journeys, and captured 34 screenshots. Axe reported zero violations across 27 representative scans after the sample-data label was moved inside the header landmark. The prototype represents the proposed customer, supplier and travel operations workflows. Production authentication, authorization, persistence, matching, messages, payments and disclosure continue to require the roadmap's own acceptance checks. [Browser checks and captures](phase-5c0r-wireframes/README.md)
- Phase 5C.1a historically reported 70 PostgreSQL tests, 17 foundation Chromium cases, 146 storefront Chromium cases, two demo cases and one post-restart demo check. [Historical verification](128_PHASE_5C1A_COMPLETION_REPORT.md#verification)

Checkpoint artifacts are documentation and standalone local wireframes. Application code, migration history, demo data, external delivery and live payments were untouched. Proceed with the recommended checkpoint only upon separate owner authorization.
