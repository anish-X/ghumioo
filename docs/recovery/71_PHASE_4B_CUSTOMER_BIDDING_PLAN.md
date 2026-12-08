# Phase 4B customer Travel Bidding plan

The anonymous Travel Bidding entry can send a traveller through verified sign-in and back to the revalidated charter planning screen. Phase 4B starts from the same auth and ownership boundary. Keep URLs limited to the existing public planning fields. Private travel preferences and contact information belong in the authenticated editor.

1. Add a customer-owned draft and itinerary revision with requested service lines. Resolve ownership using the live session on every read and write. Store known location IDs, party size, luggage, intended local calendar date and time, named IANA timezone, source identity and optional budget in integer minor units. Keep exact locations, personal notes and contact fields in the private editor.
2. Seed the editor from server-validated charter planning intent. Accept unusual routes and multi-vehicle needs as requests to be reviewed. Label the fixture listing and example estimate as planning context. Let the traveller review and edit all derived fields.
3. Add optimistic versioning, retry-safe creation and an explicit submission transaction only when Phase 4B scope and notification requirements are approved. Define status transitions, cancellation, expiry and the data retained for auditing.
4. Check customer ownership with normal and revoked sessions, independent browser sessions, stale revisions, concurrent saves, repeated submissions and tampered source context. Verify Nepal-local schedule intent across retries. Capture accessible desktop, tablet and phone editor states.
5. Before recipient matching, establish supplier category, geography and capacity eligibility, explicit tenant-scoped grants and restricted supplier DTOs. Customer requests, supplier replies, direct bookings and agency RFQs keep separate service boundaries.

Production prerequisites include a controlled database release, backup and restore procedures, verified email delivery, account-support procedures, and a review of retention and access to private travel data. Phase 4A does not supply a pending request queue or a supplier quotation endpoint.
