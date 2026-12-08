# Service-specific schedules and participants

A consumer request can contain Hotels & Stays, Transport, Bus Rentals and Tours & Experiences. Each category appears at most once per revision. Each service has its own matching location, quantity and immutable line ID. Travel dates, duration and group size from **Trip details** are the defaults. In **Requirements**, travellers can override dates, the party, or both. A fixed pickup or meeting time uses Nepal time. Hotels use the offer’s check-in schedule.

| Category | Service-specific fields | Pricing and validation |
| --- | --- | --- |
| Hotels & Stays | Check-in and check-out or flexible stay length, rooms, adults and children | Match the full requested stay and validate party composition and room occupancy. Use the existing nightly rate, mandatory fee and tax arithmetic. |
| Transport | Service start and optional end, pickup time, service party and transfer quantity | A dated quote with explicit dates covers the requested interval. Vehicle seats and quantity must cover the service party. |
| Bus Rentals | Boarding date and optional end, pickup time, group and vehicles | A fixed charter covers its exact service window. A flexible duration determines the dates the supplier must reconfirm. |
| Tours & Experiences | One fixed day or a flexible schedule, meeting time, service party and requested hours | Quote the full service party and exact requested tour duration when provided. Reuse per-person, per-group and per-tour arithmetic. |

The request revision stores an optional structured override on the service line. A missing override retains the previous trip-wide meaning. A dated override closes supplier activity before its own start in Nepal time. The request can remain open for the other services. A flexible service uses the existing intake limit. Dates and party numbers are bounded and validated at the server; room requirements, non-shared notes and budgets remain separate. Child and adult counts are shared for explicitly specified hotel and tour parties. Transport and bus suppliers receive their service's total party size.

Customers may save a private draft before giving consent. Changes to submitted services create a replacement revision and require fresh consent. Historical offers keep their date, party and price scope. Verified anchors and the inclusive 50 km geographic policy still determine where matching starts. Matching checks scope and capacity. Supplier submissions and exact reconfirmation establish availability in the demo.

[Acceptance architecture](155_PHASE_5C3R_ACCEPTANCE_ARCHITECTURE.md) · [Owner walkthrough](158_PHASE_5C3R_OWNER_TESTING.md)
