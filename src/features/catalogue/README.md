# Catalogue module boundaries

Use the [category registry](../../config/categories.ts) to choose a template. Category-specific schemas, UI and pricing semantics belong with the template that owns them.

| Template | Module | Owns |
|---|---|---|
| `experience` | `experiences/` | Tours, Adventure and Wildlife. Departure, party size, eligibility and per-guest options. |
| `ticket` | `tickets/` | Attraction, Club, Mela and Event tickets. Admission tier, validity or session, and quantity. |
| `stay` | `stays/` | Room occupancy, local check-in and check-out, nightly rates and stay totals. |
| `transfer` | `mobility/` | Origin, destination, passengers, luggage and vehicle-based offers. |
| `rental` | `mobility/` | Self-drive cars, bikes and scooters. Pickup and return, licence rules, deposit and rental duration. |
| `group-transport` | `mobility/` | Bus itinerary, capacity and quote handoff when direct inventory is unavailable. |
| `ticket` (Swimming Pools) | `leisure/` | Day passes and timed entry, with adult and child admission. |
| `appointment` | `leisure/` | Spa and wellness treatments, session duration and preferred time. |

Template selection identifies UI and input requirements. Actual prices, availability, terms and booking modes belong to listing variants and inventory.
