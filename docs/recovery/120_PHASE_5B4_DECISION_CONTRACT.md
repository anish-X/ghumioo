# Phase 5B.4 customer decisions and travel request lifecycle

## Selection and pricing

A verified traveller in the persistent local demo can keep one non-binding preference per requested service line. The service key is the canonical category within an exact request revision. A transaction appends a selection event containing the traveller, request, requested line, opportunity grant and immutable quotation version. Changes append a new event and removal appends a clear event. The latest change number is the optimistic concurrency token for that line. Independent service lines retain independent preferences.

The server combines integer NPR minor units from the authorized immutable quotation versions. The displayed estimate includes only currently valid choices. The submitted revision supplies the original trip budget. The difference is the requested budget less the selected total, with direction shown as under or over budget. A partial estimate names the remaining service lines. Dated availability reflects the supplier’s submitted confirmation. Conditional availability requires reconfirmation.

The selection is private, non-binding and carries no payment obligation. It creates no booking, inventory reservation or supplier notification. Suppliers and platform administrators receive no selection read or write surface.

## Authorization and closure

Both customer routes and the selection and replacement actions use the existing persistent loopback demo gate. Every read or write resolves a current active, verified session and selects by traveller and request. The new writes require the canonical origin. Each offer uses the Phase 5B.3 projection, with active submitted revision, current owner consent, exact grant and line, current approval and geography, eligible supplier and authorized submitter, latest submitted version, validated prices and live deadlines. The runtime rechecks these predicates with an authoritative SQL statement snapshot.

Selection writes take the exclusive request lock. Quotation submission and withdrawal already take a shared request lock. Grant issuance, operator revocation, consent changes, cancellation and replacement take an exclusive lock. Once the selection holds the lock it re-reads consent, current quotation and line token. Competing writes on one line produce one saved change and one stale result. Supplier eligibility and membership are rechecked as of the offer query snapshot. An overlapping eligibility change can immediately invalidate a saved preference, and later reads always apply the current rules.

| Event | Preference behavior |
| --- | --- |
| Supplier opens an unsubmitted quotation revision | The current submitted version stays effective and its preference remains valid. |
| Supplier submits a newer version | The earlier preference stays in private history and drops out of the estimate. The customer sees a review message and explicitly selects a current offer. |
| Supplier withdraws, operator revokes, supplier is suspended or loses eligibility, or consent is withdrawn | The old offer body is withheld, and the estimate omits the unavailable preference. A customer may clear it without reopening the offer. |
| Quotation or grant expires | New selections are refused. The estimate omits the expired preference and displays an expiry message. |
| Supplier submitter loses verified active status or authorized membership | The offer becomes unavailable. Authorization generations prevent the preference from silently returning after restored access. |
| Traveller signs out or loses the session | Reads and writes close. Signing back in with the same active verified account restores otherwise valid selections. |
| Traveller loses active or verified status | Reads and writes close. A change of account authorization generation requires an explicit new decision when access returns. |
| Traveller cancels or submits a replacement | The prior request revision’s preference is no longer active. Historical IDs are retained privately. |

Customer responses contain only allowed quotation fields, per-line change and review state, and summary values. Invalidated history contains no stale supplier names, terms or prices in the page response. The existing private cache and referrer controls apply. The audit table records starts, discards, replacements, selections, switches and removals using the request ID and lifecycle metadata. It stores no quote content, contacts, budget or price in these events. Existing supplier, consent and operator events record their own changes. Expiry is derived from deadlines on read.

## Replacement drafts and cancellation

Opening the existing wizard in replacement mode starts from a copy of the current submitted plan. The private cursor binds the base submitted revision and latest draft revision. The wizard saves essentials, dates, group, services, quantities, itinerary, preferences and budget through the existing draft schema. Private saves append immutable revisions without advancing the submitted pointer or resetting its matching deadline. The draft can be resumed or discarded. Discard removes the private cursor and preserves the original active plan and its grants.

Submission requires a complete plan and the exact private draft and base versions. One transaction advances the submitted pointer and timestamp, closes the draft cursor and records the replacement. All prior consent, grants, offers and selections stay bound to the old revision and stop authorizing disclosure. The new revision has an independent intake window and requires fresh explicit consent. Requests remain individually owned. Cancellation uses the existing request status transition and now also closes an active private replacement cursor.

## Migration 010

Migration 010 adds the private replacement cursor and customer selection ledger. Composite foreign keys independently bind the selection to the request owner, exact service line, opportunity and quotation version. A clear event leaves all quotation references and authorization generations empty. The runtime can select and append preference events, and can read, add, advance or remove a private cursor. It cannot update or delete preference history. The user and membership triggers increment authorization generations on relevant access changes. The migration is forward-only and carries existing data and demo credentials forward without seeding selections or replacement revisions. Discarded draft snapshots and historic selections follow the existing private retention model.
