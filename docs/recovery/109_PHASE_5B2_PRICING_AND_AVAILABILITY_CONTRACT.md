# Phase 5B.2 pricing and availability contract

## Price

The supplier enters a positive unit price in NPR and can add one named, nonnegative charge for the whole offer. The unit price covers one unit for the full stated service duration. For example, two rooms for two nights use the per-room price for both nights, multiplied by two rooms. The review shows unit price, quantity, subtotal, named charge and total. Text inclusions and exclusions carry any remaining supplier assumptions.

The parser accepts decimal strings with up to two decimal places and converts them to integer minor units. Arithmetic and formatting use `BigInt`. PostgreSQL generates subtotal and total from the immutable operands and enforces the inclusive limit of 100,000,000,000 minor units (NPR 1 billion). The display payload converts bounded stored integers to safe JavaScript numbers. Phase 5B.2 supports NPR with one additional charge. Discounts, tax policy and calculations, commission, settlement, cancellation fees and payment terms require owner decisions before a commercial release. [Contract](../../src/features/quotations/contract.ts) · [Migration](../../db/migrations/009_supplier_quotations.sql)

## Availability

| Concern | Phase 5B.2 treatment |
|---|---|
| Eligibility | A live grant backed by current membership, consent, the approved supplier revision and geographic scope. |
| Declared capacity | Onboarding declarations stay separate from this offer's seats, occupancy or quantities. The shared party size describes the whole trip and does not establish the allocation to this service. |
| Exact dates | The supplier chooses a future Nepal calendar day inside the disclosed window and confirms the offered quantity and duration. Nights include the checkout day. Other day durations count the first day. Experience duration is rounded up to calendar days to check that it fits. Only a one-day service can fit an exact window with a start date alone. |
| Flexible dates | The supplier supplies date or session conditions and attests to the service and quantity under them. The duration must fit the shared trip duration. The saved status remains conditional until a future workflow reconfirms an exact schedule. |
| Quote validity | A 24-, 48- or 72-hour interval starts on server review, with an earlier cutoff at the grant, request or consent deadline. Review shows the specific deadline in Nepal time and preserves it on submission. |
| Inventory | A quotation records a supplier statement. Reservation, a calendar hold and inventory deduction require a separately authorized booking flow. |

This milestone requires the exact requested quantity for the one category and the granted geographic scope. Supplier-defined details are limited to that service. Partial coverage, category substitutions, alternate destinations, split awards, precise route and time alignment, verified capacity requirements and availability freshness need approved rules. A supplier who cannot fulfil this service can leave the opportunity without starting a quotation.
