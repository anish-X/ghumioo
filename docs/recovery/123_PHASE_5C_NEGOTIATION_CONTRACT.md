# Phase 5C negotiation and formal acceptance product contract

Everything after the private selection stage is proposed. The [Phase 5B.4 contract](120_PHASE_5B4_DECISION_CONTRACT.md) governs the existing request, matching, quote and private selection stages.

## Traveller and supplier journey

1. The traveller submits an exact plan revision and separately agrees to supplier matching. Operations issue an eligible supplier one grant per service line. The supplier submits an immutable offer.
2. The traveller compares and may privately select an available version. Selecting, changing and clearing a preference stay inside the account. Negotiation works with or without a preference.
3. From a current offer, the traveller explicitly starts a conversation. The notice says the supplier organization’s authorized team can read what the traveller sends, identifies the service scope and explains the conversation lifetime and reporting. Confirming the notice and sending the first validated message create the thread together. A retry opens the same thread without duplicating the message or creating a second supplier disclosure.
4. The traveller and currently permitted supplier team exchange clarification in the thread. The traveller can submit a structured proposal based on a specific current offer. Other suppliers and other lines have independent conversations and proposals.
5. The supplier reviews and declines the proposal, agrees and publishes the canonical next quotation, or publishes a different reviewed version. The traveller sees the outcome and may review the new quote. A supplier draft and an outstanding proposal leave the current version, private preference and estimate intact. Publishing a newer version invalidates the old preference under 5B.4.
6. If formal acceptance is later approved, the traveller reviews the exact offer and asks for supplier availability reconfirmation. The supplier confirms exact dates, capacity and terms, or reports unavailability. The traveller makes a separate explicit acceptance decision using fresh evidence and review.
7. Successfully accepted terms become eligible for a separately approved booking workflow while their authorization and eligibility remain current.

| Decision or status | Meaning | Visible to |
| --- | --- | --- |
| Private selection | A planning preference for an immutable version. Expires with its authorization. | Traveller only |
| Proposal sent | A time-limited request to amend terms on a specific offer. | Traveller and authorized supplier organization |
| Supplier agreement | Supplier recognizes the requested terms by publishing a new immutable offer. This starts a fresh traveller review. | Same pair |
| Formal acceptance | Explicit acknowledgement of the current version and reconfirmed service snapshot. Proposed non-binding eligibility for a future booking step. | Same pair through their authorized account and workspace |
| Reservation | A future inventory hold for defined units and dates with a release deadline. | Defined by a separate reservation contract |
| Confirmed booking | A future durable fulfilment commitment after inventory and the approved commercial conditions are satisfied. | Defined by a separate booking contract |

## Messaging policy

Only the verified traveller who owns the current submitted revision opens a thread, from a currently authorized quotation and live grant. One permanent thread belongs to the opportunity. Supplier owners and admins may read and reply in the organization workspace while their membership and organization are eligible. Ordinary members, other suppliers, agents and unrelated travellers are excluded. Newly eligible owners and admins can see an open thread’s existing history as delegates of the same organization. The opening notice explains team access. The traveller sees the reviewed organization name, and the supplier sees a scope-local “Traveller” label. Store the authenticated author and side internally, never trust client-supplied authorship, and render historical messages using the approved display policy.

- Messages are short plain text and append-only. A correction is a new message. Participants cannot edit or delete sent messages. Case-scoped moderation may suppress a specific message from both views using a tombstone, with evidence held under the approved retention policy.
- Persist delivery before showing “Sent”. Retry with the same command key if the response is lost. An uncertain delivery stays marked “Checking send” until reconciled. Show generic errors and preserve unsent input locally for correction. Avoid client persistence of sensitive draft text. The committed sequence gives one timeline order, with newest messages opened first and older pages fetched on demand. Show the sender and Nepal-local time. Quote events carry typed links and render only fields that are currently authorized.
- Keep per-person unread cursors, including within the supplier team. Advance only to the visible, server-verified sequence after explicit interaction with the thread. An inbox preview or prefetch does not mark it read. Show a persisted item count or status for the opposite side’s visible messages and actionable events. Exclude the actor’s own events and inaccessible threads. Initial delivery uses in-app inbox updates on navigation, refresh or successful send. Read receipts, typing, presence, delivery through email, push and personal contacts stay outside initial scope.
- Proposed demo bounds for approval are 1,000 Unicode code points and 4,000 UTF-8 bytes per message, 200 user messages per thread, 10 messages per actor per minute and 25 per supplier organization per minute, and three starts per traveller per hour. Bound total request bytes and page size server-side, cap per-thread openings to one, and share persisted throttles across tabs and instances. Count accepted writes once. Throttle abusive invalid submissions at an independent endpoint budget without storing their text. Provide expected retry timing for rate limits.
- Normalize for detection across Latin and Devanagari digits and common Unicode obfuscation. Support readable English and Nepali. Render as escaped plain text without linkification. Reject apparent email, phone, messaging handles, actionable URLs, payment instructions, exact addresses and identity documents. Detection is imperfect. A clear boundary notice, narrowly scoped reporting and moderation handle evasion and false positives. No attachments or app-provided contact export. Payment and contact-sharing rules require approval.
- Either side can end the conversation. The traveller can explicitly withdraw conversation permission without changing their matching consent. Manual close alone leaves authorized read-only history while the disclosure predicates remain live. Withdrawing conversation permission, a hard authorization loss or the closure deadline withholds bodies, quote references, counts and identifying context. Archive retained records internally. A current participant can report a specific available message or issue. Closed threads only permit a non-content support request until a separately governed evidence path is approved. No new thread under a closed grant or implicit reopening after restoration.
- The thread write window ends at the earliest request, consent or grant deadline. A withdrawn or expired quote makes offer actions unavailable. As long as independent thread authorization and the grant remain current, parties can clarify or wait for a new canonical offer. They cannot act on a withdrawn, expired or hidden version. A pending replacement draft leaves the current thread effective. Submission of that replacement or request cancellation closes it.

```mermaid
stateDiagram-v2
    state "No conversation" as None
    state "Open for scoped clarification" as Open
    state "Ended, read-only while authorized" as Ended
    state "Protected archive, bodies withheld" as Archive
    [*] --> None
    None --> Open: verified owner authorizes notice and sends first message
    Open --> Open: send, report, or update current offer context
    Open --> Ended: either side ends conversation
    Open --> Archive: hard gate closes or conversation permission withdrawn
    Ended --> Archive: hard gate closes or conversation permission withdrawn
    Archive --> [*]
```

## Structured counteroffer contract

A proposal is a complete immutable candidate derived from an exact current supplier version and an explicit allowlisted set of changes. Persist base version, candidate schema version, canonical changed-fields list, normalized offer fields, quantities, computed amounts, author and deadline. Server fills unchanged fields from the base and computes quantity × unit price plus at most one named positive flat charge, in bounded NPR minor units. Its price unit remains the original category unit. Show the before and after unit price, flat charge, total and meaningful changes. A requested quote-validity change can use an approved supplier validity preset. The supplier confirms it and the published deadline is clipped by the live authorization and service cutoff. The proposal response deadline stays independent of the new offer’s validity. Carry the current Phase 5B.3 text projection for quotation fields into supplier response, customer review and acceptance eligibility. Start with controlled vocabulary for changed terms, charge labels, inclusions, exclusions and conditions. A mandatory term that cannot be disclosed blocks acceptance until approved wording is published.

Maintain exact quantity, category, party scope, general service geography, service identity and approved supplier scope. Core price and safe scope changes apply across the category matrix. Availability confirmation remains a supplier action and new charge labels must follow the controlled allowlist. An unchanged request can accommodate price changes, exact dates within the disclosed exact window, shorter or longer duration that fits that window and the traveller’s stated requirements, and the category changes below. Flexible-trip proposals can carry preferred dates in a separate typed hint within an approved planning horizon. The supplier’s quotation remains conditional under the existing flexible-mode validation. Preferred dates by themselves carry no availability confirmation. Any change to the shared request dates or date mode, service quantity, party, required scope, destination, service locations, category or matched inventory identity requires a new submitted request revision, fresh consent and matching. This rule includes reductions in quantity. No substitutions or partial awards in 5C.

| Canonical category | Existing pricing unit | Negotiable within unchanged grant and its service identity |
| --- | --- | --- |
| `hotels-stays` | Room for the whole stay | Check-in within window, nights and checkout, meal plan, room class within reviewed scope and required occupancy. |
| `transport` | Transfer for full service | Within-window collection schedule and included driver or fuel. Preserve matched origin, destination and required seats. Route changes are limited to compatible duration or stops within explicitly granted scope. |
| `self-drive-cars` | Vehicle for full rental | Pickup and return schedule, rental days, transmission and fuel terms, with licensed capacity and agreed pickup geography preserved. |
| `bus-rentals` | Vehicle for full charter | Schedule, days where explicitly supported, included driver and fuel, and permitted stop timing. Preserve party, seats, fleet quantity and matched route. |
| `bike-scooter-rentals` | Vehicle for full rental | Pickup and return schedule, rental days, fuel, and controlled helmet and deposit disclosures. Do not collect a deposit in this phase. |
| `tours-experiences` | Participant for full experience | Start, duration, guide and group arrangement compatible with the requested service. No geography expansion. |
| `adventure` | Participant for full experience | Start, duration and guide or equipment inclusions. Published safety conditions and ability requirements cannot be relaxed. |
| `wildlife` | Participant for full experience | Start, duration and guide inclusion. Preserve permitted park, access season and safe party scope. |
| `attraction-tickets` | Ticket for full admission period | Eligible session and listed access inclusions. Preserve site, ticket class and qualifying category. |
| `club-tickets` | Ticket for full admission period | Same event’s entry window and controlled inclusions. Preserve venue, access class and age eligibility. |
| `mela-tickets` | Ticket for full admission period | Permitted session and admission days within the same mela edition and dates. |
| `event-tickets` | Ticket for full admission period | Permitted session or admission span for the same event and ticket class. A different show, section or venue needs a new matched scope. |
| `swimming-pools` | Ticket for full admission period | Same facility session and listed amenities. Preserve supervision, age and safety requirements. |
| `spa-wellness` | Appointment for full treatment | Time, treatment duration and controlled inclusions for the same treatment, with existing eligibility preserved. |

The draft schemas currently cover some but not all fields named above. Exact route stops, specific event or property identifiers, linked capacities and other unmodeled facts must be proven by approved structured scope before becoming editable. Until then, lock the affected field and show a revision or unavailable explanation. Validate date boundary in Asia/Kathmandu, complete coverage including hotel checkout and rental return, service lead times, hours and sessions, safe capacity where the line deterministically allocates travellers, and existing protected eligibility. A travel window expressed in inclusive trip days uses a different calculation from nights and elapsed hours. A missing exact end currently supports one-day service only. Preserve compatible old offers for comparison and revalidate under the newer contract before re-publication or acceptance. Use availability text that identifies supplier-attested dates or the remaining reconfirmation action.

### Counteroffer limits and races

Start with one outstanding traveller proposal per thread, at most five submissions per thread, and a deadline of the earliest of 24 hours from send, the base quote expiry and the request, grant and consent cutoff. These limits are proposals. A traveller may withdraw or explicitly replace their own pending proposal. Replacement appends a candidate and transitions the original in the same transaction. An authorized supplier may decline, agree and publish, or link a different reviewed publication as its response. Agreement requires affirmative supplier review of exact terms and availability conditions, then atomically publishes one canonical version and records the proposal outcome. An unrelated revision can still be published through the same publisher. It supersedes proposals based on the old version. Never overwrite an independent supplier draft. If one exists when agreement would publish, require the supplier to resolve it through the existing composer first. Preserve the canonical 20-version cap.

Use current proposal number, base quote version, request revision, edit version where applicable and an idempotency key. First authorized committed response wins. Concurrent responses, expiry, old price, request replacement, consent loss, quote revocation or withdrawal fail closed with a reload or revise action. The old preference remains valid only while its exact version is current and authorized. No proposal response mutates the selection ledger directly.

```mermaid
stateDiagram-v2
    state "Traveller draft on current quote" as Draft
    state "Pending supplier response" as Pending
    state "Agreed, canonical version published" as Agreed
    state "Different canonical offer published" as Revised
    state "Superseded or no longer eligible" as Closed
    [*] --> Draft
    Draft --> Pending: send validated candidate
    Pending --> Agreed: supplier reviews and publishes exact proposal
    Pending --> Revised: supplier publishes alternate response
    Pending --> Declined: supplier declines
    Pending --> Withdrawn: traveller withdraws
    Pending --> Expired: database deadline
    Pending --> Closed: newer proposal, new base, or authorization closes
```

## Proposed formal acceptance for 5C.3

Require a second review and explicit submission by the verified request owner. The supplier reconfirms through its live organization workspace. For the first release proposal, require reconfirmation for every accepted offer to keep one understandable rule. At minimum, conditional, stale, date-changed and capacity-sensitive services always need affirmative reconfirmation. Show the exact service dates in Nepal, quantity, price unit and charge breakdown, terms, reviewed supplier, immutable version, validity and reconfirmation deadline before the traveller acts. A customer selection is optional. A message or supplier agreement cannot authorize acceptance.

Reconfirmation binds one immutable quote version and attests to the full category scope and exact available service range. It cannot change price, quantities or commercial terms. For conditional offers, use a separate immutable schedule statement with exact dates validated against the flexible duration, any approved conditions and geography, and show it to the traveller before acceptance. Material changes require a canonical revision or revised request. The supplier may also report unavailable. A reconfirmation renewal increments its evidence version and requires the traveller to re-review. Live participant authorization is checked at the point of write. Propose a fresh server-verified authentication step for acceptance when the last proof is older than 15 minutes, with a review token that expires within 10 minutes or at the earlier offer cutoff. Cookie refresh does not qualify as proof. Owner approval is required for this policy. No calendar or inventory is locked.

The confirmation POST includes the expected quote and reconfirmation versions, consent and acceptance-policy versions, an opaque review token identifying the exact canonical snapshot and a command key. The server recomputes the snapshot and compares the expected digest. It validates current offer, price, dates, service conditions, live grant, consent, active identity, membership and continuity generations. Verify the supplier who published the offer and the one who signed the reconfirmation. A successful transaction durably records the minimized immutable service and price snapshot with its provenance, lifecycle event and scoped audit.

At most one eligible acceptance exists across suppliers for the exact service line of the current revision. An identical retry returns its existing result only under current disclosure authorization. Competing versions or suppliers require explicit cancellation of a prior eligible acceptance and fresh review. First committed operation wins. A withdrawal before acceptance rejects the attempt. A withdrawal, supersession or eligibility closure after acceptance ends forward eligibility, preserves the original record and requires fresh acceptance for a replacement. Explicit cancellation by the traveller is available before booking integration. Supplier withdrawal uses the existing offer lifecycle, with a clear explanation of its effect on eligibility. Operator revocation remains scoped and does not alter accepted terms.

Propose a forward-eligibility deadline equal to the earliest of 24 hours from acceptance, offer, reconfirmation, consent, request, grant and approved service cutoff. Use an independently versioned policy and the database clock. An expired, withdrawn, cancelled, superseded or unauthorized acceptance cannot move forward. Durable record says what happened at acceptance time, subject to viewer authorization and retention. A later booking service would take an acceptance ID, reauthorize it, revalidate inventory and approved policies, and convert idempotently using a distinct reservation and booking contract.

Proposed status copy is **Offer accepted for next step** with **Availability may change until a booking is confirmed**. Binding effect, when inventory would be held, financial obligation, terms of cancellation and legal consent have no approved policy. Commercial and legal owner decisions are prerequisites to designing shipping confirmation copy or enabling 5C.3. [Owner decision register](126_PHASE_5C_ROADMAP_AND_TESTS.md#owner-decision-register)

```mermaid
stateDiagram-v2
    state "Review current final quotation" as Review
    state "Awaiting supplier reconfirmation" as Check
    state "Reconfirmed, traveller can review" as Ready
    state "Accepted, eligible for future booking" as Accepted
    state "Expired, cancelled or invalidated" as Closed
    [*] --> Review
    Review --> Check: request availability reconfirmation
    Check --> Ready: supplier reconfirms exact version and dates
    Check --> Closed: unavailable or scope closes
    Ready --> Check: reconfirmation stale while offer remains current
    Ready --> Closed: offer withdraws, expires or is superseded
    Ready --> Accepted: traveller confirms exact current terms
    Accepted --> Closed: deadline, cancellation or authorization loss
```
