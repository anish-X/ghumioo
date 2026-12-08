# Hotels & Stays anonymous quotation contract

**Phase 5C.2R.3 · Isolated synthetic fixtures.** A verified Hotels & Stays operating location matches the request's **Overnight stay location** under the existing inclusive 50 km policy. A hotel-only request may omit a general starting location. A combined request can match Transport around the **Service pickup location** and accommodation around a different stay locality. Existing grants, consent and geographic jobs retain their versions.

## Material terms

| Field | Contract |
| --- | --- |
| Scope and room quantity | One uniform room configuration for the exact Hotels & Stays service line. The supplier quotes the full requested room count. The category follows its existing supplier, branch capacity and recipient checks. |
| Guests | The room's maximum total occupancy, adult limit and child limit are distinct. The exact request revision provides adults and children. The allocated rooms must cover both groups within the joint capacity. |
| Stay and availability | Date-only Nepal calendar days. Check-out is the check-in date plus the number of nights. The fixture quotes one continuous stay over the full shared window. With flexible dates, the number of nights is the requested trip days minus one and the supplier explicitly confirms reconfirmation. The public detail distinguishes conditional availability from confirmed exact dates. |
| Room, property and amenities | Choose a room type, generic classification, a meal plan, one amenity or no amenity, check-in and check-out times and a cancellation option. Publishers use standard values and the verified, coarse stay locality. |
| Material terms | Public inclusions and exclusions use short approved phrases only. Suppliers can describe additional conditions in the internal quotation. Any material text or combination the current policy cannot represent holds that immutable version. |

The initial public combinations use standard single, double or twin rooms with at most four guests per room, a generic hotel classification, room-only or breakfast plans, and at most one common amenity. The standard time window and approved cancellation options use shared wording. Rare stay classes, distinctive room arrangements, bundled meal plans, unusual amenity combinations, additional identity-sensitive terms and cases that require identifying the property remain internal. The policy is conservative about attributes and combinations. It does not make a guarantee about what someone can infer from information they already know.

The public projection carries no hotel name, internal identifier, location coordinates, exact address, branded copy, source property URL, attachment, photo or personal contact field. It uses the approved stay locality and an independent offer alias. Staff inspect the source and exception reason on the exact authorized version. A release reuses the same projection evaluator, capacity and price checks, and active authority. The customer sees only the current eligible immutable version. A saved preference is private and non-binding.

## Room-night arithmetic

The nightly rate applies uniformly for the entire quoted room configuration and stay.

```text
room-night subtotal = rooms × nights × nightly rate per room
total = room-night subtotal + structured additional charge + separately charged mandatory tax
```

| Charging unit | Multiplier |
| --- | --- |
| Per room per night | Rooms × nights |
| Per room per stay | Rooms |
| Per night | Nights |
| Per booking | One |

An additional charge is absent or a supported service or cleaning charge with a positive entered amount and an explicit unit. Included tax is part of the nightly rate. Separately charged mandatory tax has its own amount and unit. Quoted rates and charge amounts use integer NPR minor units. Amount validation rejects negative values, zero nightly rates, more than two decimal places, non-integers in quantities and totals above NPR 1 billion. The supplier and customer totals reconcile exactly.

For two rooms and three nights at NPR 2,500, the accommodation subtotal is NPR 15,000. A service charge of NPR 100 per room per night adds NPR 600. Separately charged tax of NPR 50 per night adds NPR 150. The quoted total is NPR 15,750.

Each immutable record retains the structured nightly rate, charge units and stay terms. Existing amount columns continue to hold the per-room whole-stay subtotal and the aggregate charge total. The customer projection recalculates these values and compares them to the stored amounts before rendering. Historical whole-stay quotations keep their original pricing meaning. A new structured revision requires re-entry of rates and charges. Variable rates, mixed configurations, partial or split stays and complex packages require separate contracts.

[Implementation report](147_PHASE_5C2R3_COMPLETION_REPORT.md) · [Owner testing](148_PHASE_5C2R3_OWNER_TESTING.md)
