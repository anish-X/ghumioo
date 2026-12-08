# Phase 5C.0R intermediary communication, operations and security

Historical operations and managed communication proposal. Use the [current oversight and authorization policy](142_AUTOMATIC_ANONYMOUS_QUOTATION_ARCHITECTURE.md#authorization-policy) and the [corrective roadmap](143_AUTOMATIC_ANONYMOUS_QUOTATION_PLAN.md).

**Status** · Proposed product and authorization contract · 6 December 2026, Nepal time.

## Customer, supplier and operations journeys

| Stage | Customer | Authorized supplier | Assigned Ghumioo operations |
|---|---|---|---|
| Intake | Sign in and verify. Draft origin, itinerary stops, dates or flexibility, travellers, service lines, quantities, preferences and private budget. Review the data shared with matching and submit explicit scoped consent. View, revise, cancel and withdraw consent through the existing lifecycle. | Apply, verify organization, manage approved categories and operating scope. Provide reviewed branches and coverage when enabled. | Triage unresolved location, eligibility and consent, and see separate request and match states. Handle edge cases through the authorized queue. Routine matching is automatic. |
| Matching and bids | See status and response progress for each service. Review the no-match, incomplete response or expired result. | Receive generic alerts. Sign in to the authoritative scoped inbox and see anonymized service details. Draft, review, submit, revise or withdraw a bid for an eligible line. See own history and contact Ghumioo about that scope. | Monitor grants, notification delivery and bid deadlines. Review routed exceptions, bid evidence and eligibility. Staff can issue or revoke within approved criteria, with reason and audit. |
| Comparison | Compare anonymous published offers, inspect exact terms and expiry, and save or remove a private preference. | See own bid publication/response status as authorized. Competing bids, other suppliers, private preferences and customer budget stay outside this workspace. | Review internal bids, verify or withhold candidate offer fields and publish approved terms. Automated publication handles policy-compliant routine offers after approval. |
| Negotiation | Ask Ghumioo a question or request a price or permitted terms change for a current offer. Review the response or revised offer version. | Respond to a private Ghumioo request and submit a revised internal bid or clarification. Initiate contact on eligible own opportunities, bids or deals. | Triage and assign cases, check scope and commercial access, create a separate supplier-facing task or approved summary, compare revised terms, publish customer-safe version or explain outcome. Record internal notes privately. |
| Finalization | Request finalization on a current version. Review supplier-reconfirmed final terms and explicitly agree, decline or allow expiry. | Reconfirm exact scope, dates, availability, quantity, price and terms or propose a new version. See status for own selected deal. | Review exact underlying supplier bid and published offer, coordinate reconfirmation, publish final terms and verify both decisions. Route changed terms through fresh review. |
| Payment and locked details | Once eligible under a separately approved payment policy, follow the payment path and see pending, verified, failed or review states. Details stay locked until exact deal and payment gates pass. | See own readiness and identity-locked status. No customer identity from a selection, reconfirmation or unrelated payment. | See scoped payment and disclosure statuses. Finance verifies or reconciles evidence. Operations cannot bypass results and can route failures or suspected exposure. |
| Disclosed and future fulfilment | Retrieve approved supplier details for the paid authorized line. Use Ghumioo's ongoing coordination and approved contact options. | Retrieve approved customer details for the same line through a permitted fulfilment delegate. | Coordinate future booking, confirmation, vouchers, upcoming travel, changes, complaints, refunds, disputes, settlements and reviews under independently approved contracts. |

## Architecture and regional boundaries

```mermaid
flowchart LR
  C[Verified customer] --> CP[Customer safe workspace]
  S[Verified supplier delegate] --> SP[Organization scoped supplier workspace]
  O[Assigned Ghumioo staff] --> OP[Travel operations workspace]
  CP --> CM[Customer to Ghumioo channel]
  SP --> SM[Supplier to Ghumioo channel]
  OP --> CM
  OP --> SM
  OP --> IN[Internal notes and decisions]
  OP --> RL[Reviewed relay and publication]
  RL --> CM
  RL --> SM
  CP --> D[Request, offers and exact deal states]
  SP --> D
  OP --> D
  D --> E[Transactional outbox and scoped notifications]
  P[Future verified payment authority] --> I[Per deal line disclosure service]
  D --> I
  I --> CP
  I --> SP
```

Use the existing modular Next.js/PostgreSQL architecture. Centralize scope checks in domain services and build different server-side projections for each workspace. Direct booking and agency procurement retain separate contracts.

### Communication model

- **Customer ↔ Ghumioo.** Recommend one customer-visible thread per request, with current-revision authority and structured references to owned published offer versions, requested service lines, negotiation cases and deal lines. Revision changes close stale commands, hand staff a review task and preserve authorized history under retention policy. Avoid an inbox per offer initially, while supporting clear case state for multiple offers. A customer's message creates an operations event only.
- **Supplier ↔ Ghumioo.** Recommend an organization-scoped thread per eligible opportunity, extended to its own selected deal through an explicit separately validated scope relation or new deal channel. Verify live membership, role, session, organization eligibility, request owner eligibility where relevant, grant, revision, consent and assigned staff. Suppliers can initiate communication within their verified opportunities, bids and deals. New supplier delegates gain only currently granted scope and approved history visibility.
- **Internal notes.** Store with cases in a separate relation and query service. Use an assigned-workspace-only interface, author/time and auditable metadata. No mixed transcript, external participant role, forwarding rule or external read cursor. Staff do not rely on a UI tab to protect internal storage or private data.
- **Deliberate relay.** Create a new outbound structured message from an assigned, authorized staff action. Validate target scope, redaction and reviewed content. Show a distinct composer and destination preview. Store the link from source to relay for restricted audit only, with author, reason, policy and review outcome. Escalate borderline cases and separate author/reviewer where required. Never auto-forward raw messages, notes, attachments or commercial records across channels.
- **Reliability and revocation.** Keep append-only entries, per-thread sequence, independent actor read cursors, stable keyset pagination, per-actor and per-scope rate limits, validation and audit events. Authenticate reads, sends, acknowledgements and replay. Bound payloads and history. Recheck account, assignment, organization and authorization generation in the transaction after any lock wait. Closing or losing scope suppresses unread projections and stale notifications. Treat post-payment fulfilment contact as a new rule of its own.
- **Migration 011.** Keep as isolated, disabled history. Do not attach an operations participant to the bilateral schema or copy old transcripts into new role-visible storage. Add new scoped tables and service APIs. Reuse sequencing, command receipts, cursors, locking, validation, audit and feature-gate techniques only after extending tests to the independent channels. Phase 5C.1R should retire the old callable enable path and remove unused legacy privileges under a migration-only procedure. Review any existing legacy rows and retention with restricted evidence access.

```mermaid
erDiagram
  TRAVEL_REQUEST ||--o{ OPS_CASE : tracks
  OPS_CASE ||--o{ CASE_ASSIGNMENT_EVENT : delegates
  TRAVEL_REQUEST ||--o| CUSTOMER_THREAD : scopes
  OPPORTUNITY ||--o{ SUPPLIER_THREAD : scopes
  SUPPLIER_ORG ||--o{ SUPPLIER_THREAD : owns
  CUSTOMER_THREAD ||--o{ CUSTOMER_ENTRY : appends
  SUPPLIER_THREAD ||--o{ SUPPLIER_ENTRY : appends
  CUSTOMER_THREAD ||--o{ CUSTOMER_READ_CURSOR : tracks
  SUPPLIER_THREAD ||--o{ SUPPLIER_READ_CURSOR : tracks
  OPS_CASE ||--o{ INTERNAL_NOTE : records
  OPS_CASE ||--o{ RELAY_DECISION : records
```

Use exact request-revision links on typed references and unique scoped thread/entity keys. Deal-linked supplier threads must share the selected organization and original grant. Thread, entry, participant relationship and cursor references must use composite constraints to prevent cross-scope reads or associations. Store active assignment and historical assignment events with employee, role, case, standing authority, expiry and grant/revocation actor. Transfer case ownership and delegated access in one transaction, revoke outgoing access unless expressly delegated, recheck queued actions and log the reason. Time-limited supervisor escalation or break-glass access requires narrow scope, reason, explicit authorization and review. A queued assignment is required before staff can open private content.

## Operations workspace

Use a dedicated travel operations area. Keep its policy separate from platform administration and avoid connecting its queues to unrestricted quotation, finance or identity tables. Default dashboard access shows minimal counts and authorized queue rows. Its views cover new, unmatched, active, awaiting bid, awaiting customer, negotiating, awaiting supplier reconfirmation, awaiting final customer agreement, payment pending, confirmed and upcoming travel, with offer expiry, response deadlines and workload. Keep matching/consent, publication, negotiation, inventory, payment and disclosure badges independently sourced. Estimates and verified statuses use distinct labels.

A case detail shows request revision and service lines, current match outcomes, authorized opportunity grants and delivery status. Use separate views for internal bid comparison, offer publication, communications, internal notes, deal review, payment/disclosure status and restricted audit. The two conversation types have independent navigation, composer and audience. Pricing changes display exact version differences and clear actor-specific terms. Full payment data are served from finance-only views. Identity diagnostics display state and evidence references, with protected fields masked by default. Support follows explicitly assigned case escalation and a privacy report intake.

### Authorization and visibility matrix

The roles below are proposed capabilities. Base them on assignment, live user and tenant status and current record authority. A staff member holding several roles still needs the right scope for each action.

| Actor | Requirements and offers | Communication and case access | Deal, payment and identity |
|---|---|---|---|
| Owning verified customer | Own request and private budget/preferences, current authorized anonymous offers for exact lines. | Own customer thread and submitted case status, no supplier thread, private notes or competing bid ledger. | Own published exact terms, payments and minimum matched supplier fields after scoped release. |
| Verified supplier delegate | Own-grant structured anonymized requirements and own bid versions. No customer budget by default, customer private selection or rival terms. | Own supplier thread and authorized supplier-facing tasks. No customer thread, internal notes or other organization. | Own reconfirmation and agreed supplier-side terms. Only approved fulfilment delegate can retrieve released customer fields for own paid line. |
| Assigned travel operations agent | Case requirements, match records and approved operational data. Raw bid and price access require a separate commercial permission. No bulk tenant views. | Assigned-case customer/supplier channels separately, internal notes, permitted relays. | Scoped terms and payment/disclosure states. PII only through an explicit purpose-specific entitlement. No payment verification or release override. |
| Operations supervisor | Minimal wider queues, delegated case intervention and publication reversals under assigned/escalated scope. | Assign, transfer, revoke and audit restricted actions under policy. No blanket archive browsing. | Resolve scope problems and escalate payment/identity incidents with evidence metadata. Payment evidence and PII require distinct authority. |
| Finance operator | No routine travel requests or bid transcript access. | Only assigned finance case/escalation context. | Restricted payment evidence, allocation and reconciliations with separation of duties, plus required policy eligibility statuses. No general messaging or identity bypass. |
| Restricted support | Masked, assigned request/deal status and issue category. | Intake, report handling, route to authorized case owner. No transcript/notes by default. | Limited status. Time-bounded access only after explicit approval for defined purpose. |
| General platform administrator | Platform duties, isolated legacy controls to be contained. No implicit travel case or bid access. | No automatic private communications or internal notes access. | No implicit payment evidence, release or post-payment personal detail access. |
| Workers | Role-specific and purpose-scoped matching, publication or notifications access only. | No transcript or notes for notification worker. | Reconciliation and release use separate narrow permissions. No unrestricted PII access. |
| Anonymous, unverified, suspended, rival tenant | Deny protected payloads, actions, counts and enumeration. | Deny raw messages, unread state and replay receipts. | Deny status, evidence and detail retrieval. |

### Threats and controls

| Threat | Controls and verification |
|---|---|
| Identity through business names, trading names, profile fields, exact property/venue/address, location precision, or global identifiers | Use actor-scoped opaque references, request-specific aliases and structured allowlists. No exact home location/coordinates or supplier identity. Check DTOs, hyperlinks, URLs, accessibility labels and network payloads. Verify two unrelated requests cannot correlate internal IDs. Restrict detailed place data and match provenance. |
| Contact or identifying terms in messages, quotes, links, documents, licence records or photos | Server-validate structured submissions, reject disallowed fields, use staff review for suspect content, and hold unsupported offers. No anonymous media until rights, metadata stripping, content review and consent rules are approved. Pattern filters miss obfuscation and contextual identifiers. Provide staff and user reporting, rapid suppression, incident triage and partner follow-up. |
| Supplier cost, rival quotes, unpublished offers, private choices or budget | Explicit audience-specific projections and authorization at the query boundary, distinct publish state and cost fields, independent budget setting default off, no previews or version differences from drafts. Test pages, API/actions, RSC and in-app/search indexes. |
| Wrong tenant, forged opportunity/thread/offer references, membership change or authorization replay | Derive scope from live session and database. Composite foreign keys and role-specific functions enforce entity relationships. Generic deny responses, no enumeration. Recheck after locks and on every read/cursor/command, including cached histories. Test matching IDs against wrong customer, organization, line, revision and role combinations. |
| Excess staff access, accidental raw relay or internal notes disclosure | Signed-in staff assignments with explicit capabilities, expiry, transfer/audit, supervisor review and separate entitlement for sensitive data. Separate data sources, UI and send endpoints. No staff case access inherited from platform admin. Test reassignment and revocation while a page is open. |
| Stale browser, shared cache, prefetched RSC or leaking response/log/export | Server-only DTOs and fresh actor authorization. Private no-store responses, avoid unauthorized prefetch/caches, invalidate client state on scope loss and recheck on revisit. Inspect serialized response, CDN behavior and logs, including stale and unauthorized cases. No sensitive bodies or contact in telemetry, errors, search, links, exports or shared caches. Already viewed data cannot be erased from a recipient's control. |
| Notification leakage, stale opportunity, forged links or replay | Generic notices, verified destination, live authorization at dispatch and open, expiry, event/recipient/channel dedupe, callback authentication and rate limits. No authorization token in a notification. Test revoked grants, recipient turnover and provider ambiguity. |
| Duplicate sends, negotiation or quote races, duplicate acceptance | Transactional version checks, idempotency key plus payload digest, clock/expiry check, unique commands and state constraints. Test concurrent revisions, retries, expiry and inconsistent lock order across independent sessions. |
| Request cancellation/replacement, consent or account status changes, supplier suspension and restoration | Check live authority at all accesses, active generation and current scopes, close notifications and commercial actions, prevent old grants and preferences from silently resuming. Separate retention from access; ensure cancellation during use returns consistent denial. |
| Payment spoofing/replay, early/incorrect unlock, rival access | Authenticate provider inputs and evidence, verify amount/currency and exact allocation, dedupe event and grant, bind service line and parties. Deny client redirects, screenshots, unrelated payments and wrong versions. Concurrent checks include payment receipt versus cancellation, refund or dispute. |
| Refunds, disputes and inability to undo exposure | Record verified reversals and policy-based restrictions, pause further access when required, preserve auditable evidence of prior disclosure, assign incident/fulfilment follow-up. Keep aggregate status separate from per-line authority. |
| Audit corruption, over-retention and exports | Append-only restricted events, separation of roles and storage access, backups, integrity monitoring and access audit, retention schedule with legal/security review. Minimize PII in audit metadata and use restricted evidence references. Test runtime permissions and restoration. |

## Revised route map and component inventory

Actual routes are recorded in the [implementation audit](130_PHASE_5C0R_IMPLEMENTATION_AUDIT.md) and [main route map](../ROUTE_MAP.md). All additions below are proposals. Existing traveller, supplier and platform shells remain the navigation entry points, with UI and return-path changes authorized only as their checkpoint lands.

| Workspace | Route proposal | UI components and states | Checkpoint |
|---|---|---|---|
| Customer request | Existing `/custom-trips` then `/account/travel-requests/new` and `/[requestId]` within the request base | Reuse verified account wizard, location picker, dates and traveller/line controls. Add origin versus service locations, matching consent, needs-location/no-match/insufficient-bid states and revision protection. | 5C.1R eligibility, 5C.2R geography/status |
| Customer offers | Existing request `/quotations` and `/quotations/[offerRef]/[version]` | Anonymous comparison/detail, verified status and term basis, private-preference ledger and transparent estimate, conflict/expiry/review/unavailable states. Legacy bid identifiers close; resolve safe equivalents only after owner-scope authorization. | 5C.1R |
| Customer communication | Request `/messages` with structured context, `/negotiations/[caseRef]` | Ghumioo thread, clarification and negotiation forms and revised-offer review. Show closed, unread, permission and send retry states. No case data in query strings. | 5C.4R–5C.5R |
| Customer finalization | Request `/deals/[dealRef]` | Exact terms review, reconfirmation and final agreement states, independent payment timeline, identity lock or permitted details reveal. Protected payment flow from this record only. | 5C.6R, 6B–6C |
| Supplier qualification | `/supplier/[orgId]/service-coverage` | Approved branches, category/route coverage, review, rejected and unverified states. Use textual alternatives to any map. | 5C.2R |
| Supplier notifications and opportunities | `/supplier/[orgId]/notifications` and existing `/requests/customer`, `/requests/customer/[opportunityId]`, `/quotation` below opportunity and `/quotations` below org | Generic alert, authoritative inbox, anonymous requirements, existing bid composer with revision/withdrawal and states. | 5C.1R–5C.2R |
| Supplier communication and deals | Opportunity `/messages` and supplier `/deals/[dealRef]` | Private Ghumioo communication, negotiation response, exact-scope reconfirmation, payment-pending lock and approved post-payment details. | 5C.4R–5C.6R, 6C |
| Travel operations | `/operations/travel`, `/operations/travel/requests/[caseRef]` with `/matching`, `/bids`, `/offers`, `/customer-messages`, `/supplier-messages`, `/notes` and `/negotiations` subviews; `/operations/travel/deals/[dealRef]` and `/operations/travel/audit` | Queue, service location/matching decisions, indexed bid table, reviewed publication, audience-specific composers, internal notes, case assignment/escalation, final terms and restricted audit/reconciliation panels. | 5C.3R–5C.6R, 6B–6C |

Reuse the [authenticated primitives](../COMPONENT_INVENTORY.md) and Ghumioo's design tokens. On phones, stack terms before actions, keep status and version visible, use service labels and preserve focus across disclosure and confirmation. On desktop, staff may use split queue/detail views with an explicitly identified audience. On all sizes, keyboard, touch, readable contrast, accessible form errors and required term acceptance need dedicated verification. For research precedents, limitations and proposed adaptations, see [public research](134_PHASE_5C0R_RESEARCH.md), and for representative layouts see the [responsive wireframe board](phase-5c0r-wireframes/index.html).
