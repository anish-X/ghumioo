# Customer Travel Bidding architecture

The traveller route is separate from agency procurement, supplier matching and booking. The public planner serializes known location and category IDs plus bounded date, party, duration and budget preferences. The Bus Rentals handoff uses the existing catalogue parser for locations, capacity intent, local time, luggage, vehicle, route type and illustrative listing identity. Verification callbacks rebuild accepted parameters. A signed-in customer explicitly creates the private draft. All future mutations resolve the active verified actor from their database session.

The draft editor has five steps. A successful save creates a revision and persists the next step or the current step when the customer chooses Save draft. Stops retain their order and timing. A service category has an editable quantity, scope, priority and optional budget. Date-only and local wall-clock fields express Asia/Kathmandu intent. The editor and dashboard derive trip duration and per-traveller and per-day estimates where applicable. NPR amounts are represented as integer minor units. Whole-NPR example fares in charter listings remain separate from the customer's budget.

## Lifecycle

| From | Action | Result |
| --- | --- | --- |
| Draft | Save | Another immutable revision on the same request |
| Draft | Submit with server gate enabled and valid requirements | Awaiting matching |
| Draft or awaiting matching | Cancel | Cancelled |
| Cancelled | View | Read-only trip details |

A submission does not dispatch email, notify suppliers or create a booking. Cancellation is terminal and retains the saved record. Quoting, negotiation, offer acceptance, booking and expiry are future states.

## Future quotation comparison

Each offer should belong to one supplier organization and one customer request and point to the exact request revision being quoted. Each immutable offer revision should include verified supplier information, currency and itemized amounts, service coverage, inclusions and exclusions, itinerary, availability commitments, cancellation and commercial terms, expiry and a negotiation history. The comparison view should line up equivalent service scope and show where offers differ.

Supplier membership and an explicit opportunity grant should authorize only the applicable request data and that organization's own offers. Competitors' offers remain inaccessible. Owner access applies to offers for the customer's own request. A future acceptance transaction must lock the request and exact offer revision, check validity, expiry and service scope, and persist one acceptance before any booking work begins.
