# Customer bidding schema and security

Migration `003_travel_requests.sql` adds a customer-owned request, immutable trip revisions, ordered stops and category-keyed service lines. A deferrable composite foreign key points the request at its current revision. A stable customer and creation-key pair protects creation retries. The revision references its parent and child rows use composite foreign keys. The runtime role can insert and read the new records and can only update the request's revision, status and updated timestamp. It has no mutation grants on old revisions. Apply runtime grants after the migration.

Every operation resolves a live verified identity and scopes its request query by customer ID. Supplier membership and platform administrator status confer no cross-customer access. Protected pages and server actions enforce the same boundary. Private routes are uncached and redact referrers. The mutation inputs are strict and bounded. Private pickup details, special requirements and notes stay in request bodies and database rows. Query strings carry only allowlisted public planning fields or opaque identifiers.

The request row is locked for saves and transitions. An expected revision prevents overwrites across tabs. Submission and cancellation update state and append an event to the existing audit table in one transaction. Replays return the already-applied result. The audit records the actor, request ID, version and transition fields. Operations use per-customer throttles on creation, saves and submission, with a 100-open-draft cap and a 1,000-revision cap.

## Privacy and retention

The traveller may cancel a draft or submitted request and view the saved plan. Cancellation does not erase revisions. Before accepting real requests, the data owner must approve retention windows, customer deletion and support procedures, limited operator escalation, backup expiry and audit retention. Draft content should be collected only when needed for planning. Future supplier views require explicit recipient grants and a restricted projection. Private notes and exact pickup information require a separate disclosure decision before matching is enabled.
