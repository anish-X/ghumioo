# Phase 5C.0 readiness report

**6 December 2026, Nepal time.** Architecture and planning are complete for owner review. Phase 5C.1 implementation awaits separate approval.

## Deliverables

| Deliverable | Repository record |
| --- | --- |
| Architecture and research | [Repository baseline, options and public evidence for eight marketplaces](122_PHASE_5C_ARCHITECTURE.md) |
| Product and lifecycle | [Negotiation, messages, all 14 counteroffer categories and formal acceptance](123_PHASE_5C_NEGOTIATION_CONTRACT.md) |
| State diagrams | [Conversation](123_PHASE_5C_NEGOTIATION_CONTRACT.md#messaging-policy) · [Proposal](123_PHASE_5C_NEGOTIATION_CONTRACT.md#counteroffer-limits-and-races) · [Acceptance](123_PHASE_5C_NEGOTIATION_CONTRACT.md#proposed-formal-acceptance-for-5c3) |
| Data and privacy | [Proposed PostgreSQL ER diagram, constraints, sequencing and migration design](124_PHASE_5C_DATA_AND_SECURITY.md#entities-and-constraints) |
| Security | [Authorization and visibility matrix](124_PHASE_5C_DATA_AND_SECURITY.md#authorization-and-visibility-matrix) · [Threat model](124_PHASE_5C_DATA_AND_SECURITY.md#threat-model-and-closure) |
| UX | [Responsive wireframe board](125_PHASE_5C_WIREFRAMES.html) · [Desktop and mobile captures, routes and components](125_PHASE_5C_UX_AND_ROUTES.md) |
| Sequence and QA | [5C.1–5C.3 checkpoints, acceptance and rollback, and regression matrix](126_PHASE_5C_ROADMAP_AND_TESTS.md) |
| Unresolved decisions | [D1–D10 owner register](126_PHASE_5C_ROADMAP_AND_TESTS.md#owner-decision-register) |
| Index | [Recovery tracker](../RECOVERY_PROGRESS.md#phase-5c0-negotiation-and-acceptance-architecture) · [Route map](../ROUTE_MAP.md#phase-5c-proposed-private-routes) |

## Recommended authorization

Approve 5C.1a first. Build one traveller-initiated conversation per eligible opportunity, with explicit scoped permission, live verified actor and tenant checks, an append-only message stream, and per-user unread cursors. Keep it in the persistent local demo and a separate test database. Require successful ownership, consent, privilege, stale-state and concurrent-write integration tests before 5C.1b. On separate checkpoint approval, wire the existing traveller account and supplier workspace, manual refresh, limited report submission and metadata triage, and the scoped 5B.4 comparison improvements. Keep reported-item evidence sealed until its independent policy is approved.

Before 5C.1a, approve initiation and team scope (D1–D2). Before 5C.1b, approve allowed content, rate limits, support ownership and reporting (D3–D4). Approve any retention automation separately (D5). Decisions about negotiation field limits, reconfirmation, binding effect, later booking and release remain in D6–D10.

The largest risks are permission drift across existing quote and grant commands, hidden content resurfacing from stale client snapshots, abusive or identifying free text, and near-expiry acceptance racing withdrawal. The plan ties those risks to live authorization, transition locks, private payload assertions, moderation access and non-binding receipt copy. The recommended exact-line model defers package bargaining and partial awards. Existing projection schemas also leave some service facts unmodeled. The initial implementation would lock those fields until structured evidence is approved.

## Validation completed

| Check | Result |
| --- | --- |
| Existing baseline | Inspected current migrations, route and authorization code, role boundaries, Phase 5A–5B.4 reports and persisted demo setup. Used the approved Phase 5B.4 verification as historical evidence. |
| Repository documentation | Internal links, in-page anchors, canonical category coverage, scope and whitespace checks completed. |
| Diagrams | Three state diagrams and one ER diagram parsed and rendered with a cached Mermaid 11.17.2 browser bundle in a temporary directory. |
| Static wireframes | Nine screens rendered in Chromium at 1440 × 900, 1280 × 800, 768 × 1024, 390 × 844 and 320 × 568. All loaded local logo and typography assets with no document or frame overflow. The wireframe index worked by keyboard. Five axe checks returned zero violations. Eighteen desktop and phone screenshots are included. |
| Unit smoke check | `pnpm test` passed 94 tests in 11 files. |
| Application-level Phase 5C tests | Deferred to implementation. No new routes, database tables or live interactions exist to exercise. The application build, PostgreSQL and full application browser suites were outside this documentation-only validation. |

The work consists of repository docs, diagrams and static wireframes. The persistent demo database and credential files were left untouched. Production gates and commercial behavior retain the Phase 5B.4 baseline. Authenticated competitor flows, physical devices, screen readers and production moderation capacity remain open evidence or release questions. The wireframes use illustrative data and inactive controls, so their accessibility checks cover the static document rather than future form and dialog behavior.
