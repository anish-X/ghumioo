# Phase 5C proposed data and security design

## Entities and constraints

Keep PostgreSQL and the shared restricted runtime. The entity names below are proposed. Existing request, consent, grant, quote and selection rows retain their current authority and meaning.

```mermaid
erDiagram
    TRAVEL_REQUEST ||--|{ TRAVEL_REQUEST_REVISION : has
    TRAVEL_REQUEST_REVISION ||--o{ TRAVEL_REQUEST_SERVICE : contains
    TRAVEL_REQUEST_REVISION ||--o{ TRAVEL_OPPORTUNITY_CONSENT : authorizes
    TRAVEL_REQUEST_SERVICE ||--o{ SUPPLIER_OPPORTUNITY : scopes
    TRAVEL_OPPORTUNITY_CONSENT ||--o{ SUPPLIER_OPPORTUNITY : permits
    ORGANIZATION ||--o{ SUPPLIER_OPPORTUNITY : receives
    ORGANIZATION ||--o{ ORGANIZATION_MEMBERSHIP : delegates
    SUPPLIER_OPPORTUNITY ||--o| SUPPLIER_QUOTATION : owns
    SUPPLIER_QUOTATION ||--o{ SUPPLIER_QUOTATION_REVISION : publishes
    TRAVEL_REQUEST_SERVICE ||--o{ CUSTOMER_QUOTATION_SELECTION : has_private_preferences
    SUPPLIER_QUOTATION_REVISION o|--o{ CUSTOMER_QUOTATION_SELECTION : may_reference
    SUPPLIER_OPPORTUNITY ||--o| NEGOTIATION_CONVERSATION : scopes
    SUPPLIER_QUOTATION_REVISION ||--o{ NEGOTIATION_CONVERSATION : opened_from
    NEGOTIATION_CONVERSATION ||--|{ NEGOTIATION_ENTRY : orders
    NEGOTIATION_CONVERSATION ||--o{ NEGOTIATION_READ_CURSOR : tracks
    NEGOTIATION_CONVERSATION ||--o{ NEGOTIATION_PROPOSAL : contains
    SUPPLIER_QUOTATION_REVISION ||--o{ NEGOTIATION_PROPOSAL : bases
    NEGOTIATION_PROPOSAL ||--o| NEGOTIATION_PROPOSAL_RESOLUTION : resolves
    NEGOTIATION_ENTRY ||--o{ NEGOTIATION_REPORT : may_target
    NEGOTIATION_REPORT ||--o{ NEGOTIATION_CASE_EVENT : tracks
    NEGOTIATION_CONVERSATION ||--o{ OFFER_RECONFIRMATION : requests
    SUPPLIER_QUOTATION_REVISION ||--o{ OFFER_RECONFIRMATION : attaches_to
    TRAVEL_REQUEST_SERVICE ||--o{ OFFER_ACCEPTANCE : scopes
    SUPPLIER_QUOTATION_REVISION ||--o{ OFFER_ACCEPTANCE : pins
    OFFER_RECONFIRMATION ||--o{ OFFER_ACCEPTANCE : evidences
    OFFER_ACCEPTANCE ||--|{ OFFER_ACCEPTANCE_EVENT : records
```

| Slice and proposed entity | Stored facts and invariants |
| --- | --- |
| 5C.1 · `negotiation_conversation` | Opaque UUID and unique opportunity ID. Store exact request, submitted revision, category, owner, organization, approval and consent scope using composite FKs to opportunity, service and request owner. Opening quotation and version FKs must match the same opportunity and scope. Store author, first-message notice version, authorization generations, open timestamp and last sequence. Lifecycle writes may end or withdraw permission with a reason code, actor and time. A second open never creates a new grant, notice or thread. |
| 5C.1 · `negotiation_entry` | PK (conversation ID, sequence). Append-only types for message or narrowly structured lifecycle record. Each type requires its own allowed columns and sizes. Authenticated author or typed system event, side, generation snapshot, database timestamp, and bounded plain-text body only for message. Scoped key for mutation dedupe with typed command fingerprint. A typed quote or proposal event links to immutable objects with matching scope. An event references price or terms through an authorized projection at read time, rather than embedding them in timeline metadata. |
| 5C.1 · `negotiation_read_cursor` | PK (conversation, user). Actor-scoped monotonic maximum of visible acknowledged sequence, current membership generation snapshot and timestamp. Scope the FK to the same thread’s sequence. Rejoined supplier staff lose old cursor continuity and get a fresh delegated cursor if eligible. Use indexes for supplier inbox by tenant and recent event with opaque stable keyset cursor, traveller thread lookup by owned request, and bounded opposite-side unread queries. |
| 5C.1 · Report and case events | Report targets the same thread and entry, verified reporter, fixed reason code, case status, assigned reviewer access and retention deadline. Unique report target per reporter and dedupe key. Append assignment, view, suppress, restore and close events. Initial triage shows case metadata. Any approved evidence read is an assigned, purpose-limited single-entry projection with independent authorization and audit. Support reports without a visible entry admit no arbitrary quotation or message reads. |
| 5C.2 · `negotiation_proposal` | Immutable candidate with thread scope, proposal ordinal, base quote ID and version, schema version, normalized delta and full candidate, exact deadlines, actor and generations. Use bounded integer minor-unit fields and generate or verify total independently in PostgreSQL. Scope any published result to the same appointment or service line through the same quote header. |
| 5C.2 · `negotiation_proposal_resolution` | At most one terminal resolution per proposal. Includes typed outcome, actor, resolved time and optional canonical result version, required for supplier agreement or alternate publication. A narrowly mutable pending proposal pointer in the conversation identifies the one in-flight candidate. Expiry or invalid authorization removes effective pending state immediately on read. Resolve stale pointers under lock only as needed for future writes. Publication, pointer changes, lifecycle event and audit commit together. |
| 5C.3 · `offer_reconfirmation` | Exact quotation and version, immutable signed supplier scope and generation, requested and attested schedule, current controlled conditions, time and deadline. Retries dedupe. Separate provenance for the traveller who requested it and the authorized supplier delegate who confirmed or declined. Use an append-only version or event chain for additional evidence. The read selects only the latest eligible evidence for the exact offer. |
| 5C.3 · `offer_acceptance` and events | Immutable acceptance ID, one exact owner, request revision, category, opportunity, supplier, quotation version and reconfirmation version. Bind snapshot digest, versioned acceptance policy, original consent policy, minimally required structured price/service snapshot, authorization generations, timestamp and cutoff. Terminal lifecycle events preserve who closed the record and when. A lock-protected current-line pointer with a unique line key ensures at most one candidate eligible to hand off. Validate deadline and current links on every read and write. Clear stale pointers in a transaction before setting another. Store idempotency outcomes without creating additional acceptances on retry. |

Use a separate monotonic thread sequence under a row lock. Sort timeline reads by sequence and paginate with an exclusive bounded cursor and a maximum of 30 entries per fetch. Inbox sort uses stable recent activity and opaque thread ID with keyset pagination. Authorize first and verify that the cursor belongs to the same server-side scope. New events and cursors are independent so marking read cannot accidentally acknowledge a later arrival. Use half-open ranges for validity and database time for expiry.

Use current organization membership as the participant authority. Avoid a static list of people who retain access after removal. The two participant sides are the exact request owner and supplier organization. Record user and membership generations for deliberate decisions and immutable attestations, plus the traveller generation at opening. A new member accesses safe messages only through live membership. An employee demotion revokes that user’s access without disabling the rest of an eligible team. Their historical messages remain attributable and visible to the two authorized sides, while their unexpired offers or reconfirmations require the appropriate live author checks. Restoring an affected account or role cannot restore an invalidated acceptance or proposal. Before 5C.2 and 5C.3, capture generation provenance for newly published offer versions via an additive companion or versioned columns. Legacy generation is unknown. Require an explicitly republished version where a proposal agreement or acceptance needs continuous recorded authority. Legacy comparison remains valid under its existing rules.

## Transaction and migration plan

- Validate origin, gate and strictly bounded payloads before domain writes. Resolve and lock the live actor and session using the existing transaction wrapper. For additional participating identities whose authority must remain stable for a decision, resolve them only from server-scoped rows. Lock relevant identities before organization and request resources. Audit the existing account administration order. Use non-blocking shared locks for cross-identity dependencies where the current actor is already locked, then retry the complete scoped operation on transient contention. A failed lock never grants access.
- Maintain organization and relevant membership locks before request, then grant, consent and reviewed scope through the existing lock discipline, followed by quotation, conversation and proposal, reconfirmation or acceptance rows. Read-only helpers and lists must not reverse order. Obtain the request lock before message sequence allocation. Use a shared request lock for append-only messaging and a request-exclusive lock for supplier agreement, publication reconciliation and acceptance affecting a whole request line. Existing supplier publication and withdrawal take a shared request lock and then lock the quote, which conflicts with the new exclusive decision lock. Avoid in-place upgrades from a held request share lock after obtaining a quote or thread lock. The shared publisher must coordinate with that ordering and acquire the required mode at entry.
- Under lock, reread state, effective version, consent and configured deadlines using the database clock after waits. For a replay, compare idempotency scope, actor, operation and canonical payload fingerprint, and recheck live disclosure before returning any result. Reusing a key with different input gives a conflict. Roll back the quote, proposal or acceptance if its event or audit append fails. Retry boundedly on proven serialization, deadlock or lock-contention failures. Return actionable stale-state errors for semantic conflicts. Verify mutation and invalidating write interleavings in PostgreSQL before rollout.
- Use forward-only migrations starting after 010 with numbers allocated at implementation. Add tables and keys before routes and grants, then indexes for actual read shapes, and extend the existing rate-limit key allowlist. Permit only needed append privileges and updates to cursors and current-state pointers. Apply any shared publisher refactor behind isolated tests before 5C.2 routes. Use short lock timeouts when adding keys to existing tables and verify upgrades with representative row counts. No seed migration or backfill of conversations, proposals, selections or acceptances. Migration checks confirm tables and grants. Fixtures use disposable accounts through approved setup.
- A new per-slice server gate fails closed unless the isolated demo configuration is verified. The fixture integration harness may exercise services under dedicated test configuration on a separate database. Enabling an existing supplier flag does not expose traveller negotiation. Recovery disables new reads and writes via gates, preserves history, and retains prior binaries compatible with additive migrations. Restore only into a verified separate environment before deciding any rollback against actual data.

## Authorization and visibility matrix

Every action first requires a live verified session and authorized scope. Same-org delegation means the actor is a currently eligible owner or admin on the serving organization. Message, proposal, quote and decision body access is evaluated on every fetch, including React Server Component payloads and cursor pages. A terminal generic status may be shown to a verified party while its minimal scope remains independently authorized. Unrelated or forged access uses the same private unavailable response.

| Capability | Verified request owner | Same-org owner/admin | Member, rival supplier or unrelated traveller | Existing platform administrator | Separately assigned case reviewer |
| --- | --- | --- | --- | --- | --- |
| View or change private selections | Own current request only | None | None | None | None |
| Open negotiation | Current eligible quotation, exact grant and explicit notice | None | None | None | None |
| Read, send, end or mark read | Own authorized thread | Authorized organization thread | None | None | None beyond approved case evidence |
| Withdraw thread permission | Owner only | Can end replies | None | None | None |
| Submit, replace or withdraw traveller proposal | Own current proposal scope | Read within own authorized thread | None | None | None |
| Decline, agree or publish alternate supplier version | View authorized outcome | Authorized exact grant with live role | None | None | None |
| Request or review reconfirmation | Own current offer | Confirm or decline under live role | None | None | None |
| Accept or cancel formal acceptance | Confirm and cancel within own scope | View authorized status and withdraw future eligibility through quotation lifecycle | None | None | None |
| Report and view abuse-case outcome | Initiate own report, minimal outcome | Initiate own report, minimal outcome | None | Case metadata only if separately entitled | Assigned metadata and approved target evidence |
| Revoke grants or browse broad audit | None | None | None | Existing local grant revocation and operational metadata only | Case-only actions and history |

## Threat model and closure

| Threat or failure | Required control and result |
| --- | --- |
| Forged request, thread, organization, offer, cursor or version | Authorized composite lookup and strict command schemas. Independent composite FKs block cross-scope writes. Do not expose identifiers, timing-sensitive existence details or counts to a bystander. |
| Context injection, unauthorized customer data or competing quote disclosure | Minimized actor-specific projections. No customer profile, note, budget or preference data in supplier payloads, links, audit, topics or counts. Redact contact-like names and terms per existing quote policy. Secrets, draft offers and competitor state remain private. |
| XSS, attachment or link abuse, harassment, off-platform payments | Escape/plain-text render, bounded input, controlled commercial terms, deny attachment, linkification and payment requests. Review false positives and evasion with Nepali and English examples. Use rate controls, peer end, and case-scoped reporting and suppression. |
| Session loss, membership demotion, suspension, ineligibility or new supplier review | Live identity, membership and grant checks on reads and writes. The removed employee loses access. Merchant ineligibility closes the thread and commercial decisions. Restoration never restores invalidated decision evidence. Signing in again with an otherwise unchanged account permits live authorized content. |
| Request replacement or cancellation, consent withdrawal or opportunity revocation | Lock active request changes against dependent writes. Deny raw thread, proposal, quote and acceptance bodies and queued alerts after closure. Treat earlier displayed content as already disclosed. Keep a governed historical record without a participant-wide bypass. |
| Quote withdrawal, quote or proposal expiry | Close specific offer actions and exact deep links. Render “Quotation no longer available” without old price or terms. A still-authorized thread can clarify while waiting for another version under the grant. If older proposal scope is gone, show only its permitted terminal marker. |
| Duplicate sends, lost responses, stale or concurrent booking-intent actions | Scoped idempotency and expected versions, assigned sequence, current-line unique key, expiry checked after lock, atomic audit and bounded transaction retries. Persisted messages are the delivery authority. |
| Cache, browser back, logs and notifications | Apply private no-store, no-referrer, frame and indexing protections to all account, business and operations routes. Authorize navigations, never send private bodies to prefetch or unsolicited notification surfaces, exclude message content from logging, and use session-aware route refresh on revocation. Browser history cannot recall material previously displayed. |
| Staff browsing, broad incident access or confused deputy | Existing operator controls reveal no conversation body. Report moderation is opt-in at the report level, purpose-bound, case-assigned and audited, with a separate role. Production evidence access needs MFA, an approved access service and retention policy. Use synthetic report text in isolated testing only. |

## Retention and operations

Database connections, application logs and backups are separate disclosure surfaces. Apply least-privilege service credentials, TLS at deployment, encrypted infrastructure storage and backups, and a scoped access service for moderation evidence. A shared application runtime role and composite integrity keys do not themselves provide tenant row isolation against a compromised application. Participant reads must remain behind the scoped service. Evaluate row-level security or additional keyed body encryption as part of the production threat review, including pool connection reuse, key access, backup deletion and authorized case recovery.


Use the general audit append path for start, consent decision, close, proposal outcomes, publication ties, reconfirmation, acceptance and scoped case access. Record an opaque resource identifier, actor, action, time and approved lifecycle codes. Omit message bodies, excerpts, contact data, prices and proposal payloads. Conversation timeline supplies participant-facing events. Operations get only approved scoped aggregates and case history, with no platform-wide quote or message search. Suppression creates a tombstone in participant views without silently rewriting the audit record.

For owner review, propose closed thread bodies and proposals for 90 days, report evidence for 180 days after case closure, and a distinct acceptance and audit retention schedule approved with the legal and support policy. These are candidates, with deletion clocks starting from the recorded closure or expiry. Restrict purge and legal-hold privileges to governed maintenance, log reason and scope, consider backups and restore windows, and prove deletion of excess content and indexes. Retention review must cover current private request snapshots and Phase 5B.4 historical selections. Until approved, keep production gates closed and restrict the demo to disposable records. [Owner decisions](126_PHASE_5C_ROADMAP_AND_TESTS.md#owner-decision-register)
