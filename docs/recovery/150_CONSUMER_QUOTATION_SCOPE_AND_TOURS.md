# Consumer quotation scope and Tours & Experiences disclosure

The consumer product is **Get Custom Travel Quotes**. It supports a single eligible service or a combined request. Every eligible service matches independently around its verified service locality within the existing inclusive 50 km radius. Each submitted version retains its service scope, owner consent, supplier authorization and immutable publication record. Agency RFQs use their separate model and permissions.

## Category capabilities

The consumer registry is in `src/config/category-capabilities.ts`. The catalogue column describes retained discovery and standard product journeys. Confirmed checkout and real availability still depend on the existing catalogue implementation.

| Category | Catalogue | Consumer quotes | Matching anchor or entry |
| --- | --- | --- | --- |
| Hotels & Stays | Yes | Yes | Overnight stay location |
| Transport | Yes | Yes | Service pickup location |
| Bus Rentals | Yes | Yes | First boarding location. Emphasize the request for custom charters. |
| Tours & Experiences | Yes | Yes | Tour meeting location |
| Self-drive Cars | Yes | Closed | Existing catalogue |
| Bike & Scooter Rentals | Yes | Closed | Existing catalogue |
| Adventure | Yes | Closed | Existing catalogue |
| Wildlife | Yes | Closed | Existing catalogue |
| Attraction Tickets | Yes | Closed | Existing catalogue |
| Club Tickets | Yes | Closed | Existing catalogue |
| Mela Tickets | Yes | Closed | Existing catalogue |
| Event Tickets | Yes | Closed | Existing catalogue |
| Swimming Pools | Yes | Closed | Existing catalogue |
| Spa & Wellness | Yes | Closed | Existing catalogue |

New draft saves and submissions reject an excluded service. The saved request remains visible to its owner. A new replacement starts with eligible services and requires fresh consent on submission. Existing mixed requests can continue within their existing eligible scope. The worker ignores excluded lines and eligible opportunities keep their original rules. The staff workspace provides an explicit read-only historical view through **View historical quotations**.

Migration 020 guards new request lines, matching jobs, opportunities, quotation records, quotation versions and notifications in PostgreSQL. It suppresses unfinished jobs and deliveries for excluded categories and marks their pending candidates skipped. Delivered history, source records and customer preferences are retained. The existing worker gates and exact authorization checks also close historical supplier access. The rollout neither requeues historical requests nor backfills anonymous tour offers.

## Tour offers

A tour needs the exact live grant for a verified meeting area. The public locality is the canonical coarse locality. Provider names, contacts, links, precise meeting points, identifying media, internal identifiers and arbitrary material text stay out of the projection. A request beginning in Kathmandu can match a Pokhara tour. Adventure and wildlife remain separate catalogue services.

The first fixture contract supports one uniform tour configuration for the full requested party. The safe projection uses approved summaries for guided sightseeing, walking, cultural and food tours. It shows duration, group arrangement, participant capacity, language, guide inclusion and declared qualification, transportation, meal inclusion, ticket and permit terms, accessibility, participant eligibility, availability, weather, cancellation and expiry. Partial-party, multi-day packages and unsupported qualification or accessibility claims stay in the staff queue. Flexible dates require the standard reconfirmation wording. A named or unsafe material condition holds the entire version.

| Pricing choice | Exact calculation |
| --- | --- |
| Per person | Requested participants × entered unit rate |
| Per group | One entered rate for the full group |
| Per tour | One entered rate for the approved tour service |
| Mandatory entry or permit fee per person | Requested participants × entered fee |
| Mandatory entry or permit fee per tour | One entered fee |

Base price and approved mandatory fee sum to the total in integer NPR minor units. A two-part fee format, unpriced mandatory fees and partial awards require further contracts. A mandatory fee represented as a separate charge cannot also be included in the base terms. The full participant count is retained even for flat rates. As an example, NPR 4,000 per group plus NPR 100 per person for three people totals NPR 4,300. The server rechecks the arithmetic and the independent publication record on read and on staff release.

[Customer experience and readiness](151_CONSUMER_QUOTATION_EXPERIENCE.md) · [Phase report](152_PHASE_5C2R4_COMPLETION_REPORT.md)
