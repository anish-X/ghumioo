# Phase 4C implementation prompt

## Customer, Supplier, Agency and Administrator Profile UI/UX Improvement

Begin only after explicit Phase 4C authorization. Start from the accepted Phase 4B source checkpoint and read the recovery tracker, route map, product requirements and engineering constitution. Check the working tree, exact Git baseline, installed Next.js guidance and current permissions before editing. Use existing profile implementations and Ghumioo role conventions. [Phase 4B release readiness](phase-4b-release-readiness.md) · [Route map](../ROUTE_MAP.md) · [Product requirements](../PRODUCT_REQUIREMENTS.md)

### Objective and scope

Improve the authenticated profile and workspace entry experience without changing its underlying authorization model.

- Customer account. Clarify personal information, verified-contact state, account security and the existing return to travel requests and quotations. Keep security and recovery actions in their current protected flows.
- Supplier account. Clarify the difference between personal contacts, applicant information, the approved organization/business profile and the public supplier identity. Keep existing organization switch, membership actions and exact tenant URLs. Show owner, administrator and member capabilities based on server-side authorization.
- Agency entry. Use evidenced existing agency/package identities and their current access paths. If the account owns a qualified agency fixture, show the current authorized entry points. Record missing standalone agency profile capabilities for a separately authorized scope.
- Administrator account. Improve profile/security entry, assurance status and access to existing permitted operations. Preserve recent WebAuthn for sensitive actions, independent operator restrictions and audited decisions.

Use the shared authenticated layouts and primitives. Keep the storefront, 14 category routes, listing publication, quoting, geographic matching and authenticated URLs intact. Stay local with synthetic data and simulated email/OTP. Preserve Better Auth, PostgreSQL and the modular monolith. Keep supplier document upload, editorial CMS, new grants, passkey expansion, agency RFQs, commercial activation and operations on hosted systems outside this phase.

### Implementation and acceptance

1. Inventory actual profile/workspace routes and map visibility and allowed actions for each actor and role. Note absent capabilities and establish desktop and phone baselines.
2. Identify the smallest scoped layout and navigation changes that make identity, contact verification, privacy and next actions clear. Design loading, unauthorized, empty, stale and validation states. Support long names and Nepali copy.
3. Keep authorization on the server and test exact organization access, direct server calls, account verification, operator assurance and cross-customer isolation. Never reveal private fields in role shortcuts, analytics, screenshots or public profiles.
4. Run scoped lint, typecheck, production build and relevant tests using the disposable Phase 4B harness. Verify the normal sign-in and account entry point at 390, 768 and 1440 CSS pixels. Cover keyboard, focus, touch, zoom, axe, horizontal overflow and signed-out continuity. Compare against the authenticated role baselines and capture sanitized evidence.
5. Record the role-by-role improvement, touched files, permission evidence, fixture limits and any missing agency capabilities in the recovery tracker. Stop at owner review before commit, push or hosted changes.
