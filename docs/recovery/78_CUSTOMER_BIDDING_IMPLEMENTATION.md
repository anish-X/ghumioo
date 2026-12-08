# Customer Travel Bidding implementation

The private workspace is available under `/account/travel-requests`. The list shows persisted counts and status, dates, party and budget. The new-request route confirms a private draft with the revalidated public or charter context. The editor supports five steps and restores the saved revision and step on refresh. The detail page shows the saved plan, status and confirmed cancellation. A submitted request displays Awaiting matching and explains that supplier matching is currently unavailable.

The server-owned `TRAVEL_REQUEST_SUBMISSION_ENABLED` variable defaults to closed. The isolated test environment explicitly enables it to verify successful submission. Leave it closed in real environments until accepting requests, handling cancellation and retaining traveller data are approved. The normal local development app supports draft planning with submission closed.

[Architecture and offer comparison contract](76_CUSTOMER_BIDDING_ARCHITECTURE.md) · [Schema and security](77_CUSTOMER_BIDDING_SCHEMA_AND_SECURITY.md) · [QA](79_CUSTOMER_BIDDING_QA.md)
