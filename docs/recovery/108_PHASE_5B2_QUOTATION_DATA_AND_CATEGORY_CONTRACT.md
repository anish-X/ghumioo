# Phase 5B.2 quotation data and category contract

## Persistence

| Record | Cardinality and binding |
|---|---|
| `supplier_quotation` | Zero or one per grant. The composite foreign key pins organization UUID, request UUID and revision, canonical category as its service-line key, and supplier application UUID and approval revision. The header stores the creator, creation and update times, optimistic edit version, optional private draft and optional review deadline. |
| `supplier_quotation_revision` | Zero to 20 per quotation. Each row stores the sequence version, source edit version, schema version, submitted actor, submission and validity timestamps, offered quantity, integer NPR amounts, and structured offer snapshot. The quotation/version and quotation/source edit version constraints protect retries. |
| `supplier_quotation_withdrawal` | At most one per submitted version. The event records who withdrew it and when. The foreign key binds the version. |

The supplier application and request service revisions already used by grants remain the historical anchors. The runtime role can change draft, review deadline, update time and edit version on the header. It has column-restricted insert access to the immutable tables, and PostgreSQL supplies their lifecycle timestamps. The service serializes and audits every effective change. Schema version `1` describes the stored snapshot. A future schema change must preserve readers for older versions. [Migration 009](../../db/migrations/009_supplier_quotations.sql) · [Runtime grants](../../db/runtime-grants.sql)

## Offer fields

All fields in the category table are required for review. The quantity and unit are inherited from the exact granted line. Inclusions and exclusions are optional. Each category has required fulfilment conditions, and every offer requires an availability statement and explicit confirmation. The shared contract reuses canonical category IDs, units and subtype choices from the existing registry and service contracts. [Offer contract](../../src/features/quotations/contract.ts) · [Category registry](../../src/config/categories.ts) · [Service contract](../../src/features/service-scope/contract.ts)

| Canonical category | Quotation details |
|---|---|
| Hotels & Stays | Rooms, room type, guests per room, nights, meal plan, check-in and check-out conditions. |
| Transport | Transfers, vehicle preference, seats, route scope, driver, fuel, pickup and drop-off conditions. |
| Self-drive Cars | Vehicles, vehicle class, seats, rental days, transmission, fuel, pickup and return conditions. |
| Bus Rentals | Vehicles, vehicle preference, seats, route scope, driver, fuel, pickup and drop-off conditions. |
| Bike & Scooter Rentals | Vehicles, vehicle class, seats, rental days, fuel, pickup and return conditions. |
| Tours & Experiences | Participants, experience type, duration, group arrangement, guide and service conditions. Included activities can be recorded in inclusions. |
| Adventure | Participants, activity type, duration, group arrangement, guide, experience level and service conditions. |
| Wildlife | Participants, experience type, duration, group arrangement, guide and service conditions. |
| Attraction Tickets | Tickets, admission type, session and entry conditions. |
| Club Tickets | Tickets, entry type, session and entry conditions. |
| Mela Tickets | Tickets, admission type, session, admission days and entry conditions. |
| Event Tickets | Tickets, admission type, session, admission days and entry conditions. |
| Swimming Pools | Tickets, pass type, session and entry conditions. |
| Spa & Wellness | Appointments, treatment type, session, duration in minutes and appointment conditions. |

Unknown category fields, wrong quantity, and mixed date modes are rejected. Structured values, option membership, duration, required text and availability confirmation are checked at review and submission. Free text is length-bounded and displayed as plain text. Category details specify this offer's service and fulfilment conditions within the granted category and locations. A controlled subtype field describes the supplier's proposed service, with no inference about private traveller preferences or listing inventory.
