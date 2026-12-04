# Marketplace booking handoff

The current catalogue supports reviewing an example package, preferred date and quantity. A future checkout needs a server-authorized quote and inventory reservation. The review dialog has no transactional state.

| Boundary | Required data and validation |
| --- | --- |
| Selection intent | Stable production product ID, package ID scoped to the product, visit date in the venue timezone, and an immutable session ID where timed capacity applies. Include ticket category IDs and their integer quantities. Validate membership, visibility, category quantities, eligibility, date rules and customer ownership where required. |
| Customer and price | Resolve permitted traveller or agency identity and required contact details on the server. Resolve currency and recompute the unit prices, fees, taxes and total in minor units from the active offer. Return an expiring quote identifier, amount, currency and the selected package/price version. Requote changes and present them for acceptance. |
| Terms | Show and store the applicable version of admission validity, eligible traveller categories, entry documents, inclusions, exclusions, and cancellation and refund policy. Bind acceptance to the quote and immutable terms version. |
| Availability and hold | Verify supplier/package eligibility for sale and real capacity across all requested ticket categories. Reserve the inventory atomically against the quote with a short expiry and an idempotency key. Release expired or failed holds and handle concurrent quantity changes. Timed-entry products require a real slot. |
| Payment and confirmation | Associate the hold, customer, quote and payment attempt with a durable checkout session. Track pending, authorized or paid, failed, expired and confirmed states. Verify provider events and process retries idempotently. Confirm fulfilment only after required payment and a successful inventory commit. Publish the booking reference and redemption instructions to the authorized trip record. |

Refreshes and retries should recover the current session state. Stale prices, expired holds, failed payment, restricted admission and unavailable inventory each need a recoverable user state. Client-supplied estimates and query parameters are selection inputs. The server owns all quoted amounts, eligibility decisions, reservation and payment state.


## Schedule and capacity across the ticket family

| Boundary | Supplier-backed requirements |
| --- | --- |
| Package ownership | Bind the listing and each offerable package to an authorized supplier and that supplier’s permitted venues and editions. Keep stable package IDs, supplier ownership and immutable price and terms versions for quote and fulfilment history. |
| Flexible admission | Keep eligibility and validity windows in the venue’s IANA timezone. Distinguish dated entry, open validity and timed entry. Assign a session ID when the venue controls entry by slot. |
| Scheduled club and event admission | Store edition and immutable session IDs, local date and time, start and entry windows, and package-to-session eligibility. A late-night session can cross midnight. Preserve the venue-local service date, timezone and actual instants so date search and redemption use the intended session. |
| Multi-day fairs | Store the edition and its published days. A day pass selects one eligible day. An edition pass specifies included days and re-entry rules. Validate the requested pass against the edition dates and apply capacity to the underlying days or sessions governed by that pass. |
| Capacity and ticket category | Connect packages and integer quantities to inventory pools per applicable day, session and attendance category. Verify shared pools across offers and category-specific bounds atomically. Reserved admission requires an explicit allocation contract if a supplier later supplies seat inventory. |
| Prices and policies | Version currency, minor-unit prices, fees, ticket categories, eligibility, inclusions, entry instructions and cancellation terms per applicable offer. A schedule change invalidates dependent quotes. Obtain fresh customer acceptance where price or terms change. |
| Availability and reservation | Expose published schedule and sellable capacity separately. Recheck listing visibility, supplier ownership, package, schedule, restrictions and availability at quote and reservation time. Hold all required capacity together for the quoted selection, then release or commit it idempotently. |

The Club, Mela and Event fixtures describe formats and admission types without dated inventory. These descriptions support example estimates. Confirmed dates, live capacity and verified policies belong to the supplier-backed read and reservation model.

## Experience offers, capacity and fulfilment

| Boundary | Supplier-backed requirements |
| --- | --- |
| Ownership and operator | Associate each listing and package with an authorized supplier organization. Maintain the operator of record and the guide identity or assignment rules, supported languages, contact handoff and ownership checks for publication and fulfilment. |
| Package and terms | Assign a stable package ID and immutable versions to itinerary, duration, inclusions, exclusions, eligibility, participant rules, gear, pickup, meeting point, and cancellation and weather policies. Quote the applicable version and obtain consent again if terms change. |
| Available options | Define supported participant categories, unit minimums, age and relevant participation requirements. Capture required eligibility information with appropriate access controls and only when needed. Express optional equipment type, size, availability and any verified supplier requirements explicitly. |
| Date and resource inventory | Define sellable dates or session IDs in the operator timezone, cutoff and lead time, and private or shared fulfillment. Track per-person, group, vehicle, guide or equipment capacity as required by the package. A private departure may reserve an entire resource even when only one guest is entered. |
| Routing and pickup | Define reservable pickup zones or stops, meeting point, cutoff, time and acknowledgement rules. Validate the selected option against the departure and package and share only necessary instructions and traveller details with the assigned operator. |
| Pricing | Recalculate authoritative prices using the versioned currency and minor-unit pricing basis, participant categories, billable units and included services. Per-person offers multiply by eligible travellers. A future fixed group or vehicle offer charges for billable groups or vehicles according to its capacity contract. |
| Reservation | Treat the submitted preferred date as an input. Verify supplier ownership, sale visibility, policy and resource availability server-side before quoting and again before reserving. Hold the required participant or whole-group and dependent resource capacity atomically with expiry and idempotent commit or release. |

The experience fixtures support a single NPR per-guest estimate per product. The displayed group limits and preferences are useful for comparison and planning. Production eligibility, allocated guides, verified pickup, real sessions, authoritative capacity and reservations depend on supplier-backed data.

## Accommodation inventory and reservations

| Boundary | Supplier-backed requirements |
| --- | --- |
| Ownership and identity | Attach the property to its authorized supplier organization. Maintain stable property, room-type and rate-plan IDs, channel identifiers and room ownership. Authorize supplier reads and mutations by organization and keep an inventory and policy audit trail. |
| Nightly inventory | Distinguish fungible sellable room-type inventory from physical rooms and room assignment. Track rooms for every local night from check-in through the night before check-out, including out-of-service blocks, channel allotments, occupancy limits, advance cutoffs and stop-sell dates. |
| Rules and terms | Version rate-plan terms, meal inclusion, payment and deposit rules, occupancy, child age bands, extra beds, minimum and maximum stay, closed-to-arrival and closed-to-departure controls. Store check-in times and local timezone. Disclose cancellation deadlines, penalties and applicable conditions for the quoted version. |
| Pricing | Obtain server-authoritative nightly minor-unit prices per room and inventory date. Price each room allocation, verified extras, applicable fees and taxes once. Store currency, nightly breakdown, term versions, expiry and any approved exchange conversion in an immutable quote. Validate again before holding or committing. |
| Holds and concurrency | Atomically hold the requested inventory across all nights and room types for a bounded time. Validate occupancy and pricing in the same authoritative workflow. Use conditional updates or transactional locking and idempotency keys. Expire or release holds after abandonment, cancellation or failure. Reconcile channel inventory changes to prevent overbooking and record conflicts. |
| Reservation lifecycle | Track quote, held, pending payment or supplier confirmation where applicable, confirmed, cancelled, expired, fulfilled and no-show states. Record who accepted which version, allocate physical rooms when required and reconcile conflicting callbacks and retries idempotently. |
| Settlement | Post auditable room-night charges, commission, approved fees and taxes, deposits, refunds, cancellation or no-show charges and supplier payouts against the booked terms. Reconcile reservation, payment and payout records with currency, timing, and supplier subscription or commission terms. |

The fixture review calculates a constant nightly price for identical rooms with an adult-only allocation. Its dates and party are travel preferences. Inventory, verified policy, user eligibility, pricing authority and reservation require supplier-backed server state.

## Transport inventory and fulfilment

| Boundary | Supplier-backed requirements |
| --- | --- |
| Ownership and route identity | Bind the published service and each option to an authorized supplier organization. Maintain stable service, directional route and stop IDs. Link stops to canonical places. Version stop order, terminal meeting instructions, pickup/drop-off zones, cutoffs and responsibility for changes. |
| Public departures and seats | Give each departure an immutable ID with the ordered route, local service date, published departure/arrival and corresponding instants. Track reservable seats per departure and route segment if passengers can board or leave at intermediate stops. Independently manage publication, amended departures, cancellations and remaining capacity. |
| Private transfer resources | Track vehicle class, physical vehicle or supplier allotment, passenger and bag limits, service windows, coverage zones, turnaround buffers and any driver/operator assignment. Hold a whole vehicle or allocatable unit for the required window. Verify each vehicle's fit in any future multi-vehicle allocation. |
| Local schedule and amendments | Store IANA timezone, local dates and times, and authoritative instants. Use Asia/Kathmandu for Nepal operations. Separate requested pickup from supplier-accepted time, preserve local dates for trips that cross midnight, and retain prior versions when routes, vehicles or staff change. Obtain fresh acceptance for material changes. |
| Terms and price | Version rules for baggage size and count, pickup cutoff, waiting, stops, change and cancellation deadlines, refunds and applicable fees. Calculate minor-unit prices and currency server-side from the service date, route/direction, validated party, billable seats or vehicles and scoped extras. Quote outward and return legs separately when a return product exists. |
| Holds and concurrency | Recheck service visibility, ownership, price version, current departure or resource window, term eligibility and fit in the quote and reservation workflow. Atomically allocate seats or vehicles and dependent driver capacity. Employ conditional writes or locks, hold expiry, idempotent commit/release and conflict reconciliation to prevent overselling. |
| Confirmation and fulfilment | Confirm only after the required inventory commit, supplier response and permitted payment state. Record the booked version, route/stops and accepted terms. Share the appropriate instructions and necessary passenger information with the assigned operator. Track changes, cancellations, no-shows, fulfilment, refunds and settlement. |

The transport examples each cover a single one-way private vehicle. Their preferred dates and pickup times express traveller intent. Vehicle rentals can reuse stop identity, timezone, currency, quote versions and resource holds. Self-drive and bike or scooter rentals will need pickup and return intervals, rental class, fleet availability, driver eligibility and verified deposit, insurance and handover terms. Group rentals will need vehicle and operator assignment, capacity across itinerary legs and agency quotation terms. Scheduled departures need a separate seat and timetable model.

## Vehicle rental fleet and reservations

| Boundary | Supplier-backed requirements |
| --- | --- |
| Ownership and identity | Bind every offer, option, location and fleet resource to its authorized supplier organization. Maintain a stable rental class ID and a separate physical vehicle ID. Track class allotments and physical identity, operator assignment, class substitution rules and effective-dated history. |
| Inventory and locations | Record sellable fleet intervals, operating hours, pickup and permitted return sites, vehicle relocation, maintenance and preparation buffers. Retain Asia/Kathmandu local times and corresponding instants. Check model-specific and class-based availability across the entire requested interval plus relevant buffers. |
| Rates and terms | Version date-specific rates, supported hourly/daily policies, rounding, minimum and maximum periods, eligible classes, mileage, fuel, insurance, damage responsibility, pickup/return conditions and cancellation terms. Calculate the authority's rental charges in minor units and return an expiring quote with rate and term versions. |
| Deposits and settlement | Quote the refundable security deposit separately. Record its collection or authorization, custody, damage or other agreed deductions, release deadlines and reconciliation. Keep deposit release and rental-charge refunds independently auditable. |
| Driver and rider eligibility | Verify the supplier's minimum age, licence class and acceptance, passenger and equipment requirements against the chosen rental. If document processing is needed, scope access by role and purpose, encrypt records, define retention and deletion, and audit restricted access. |
| Holds and overlap prevention | Recheck ownership, current rates, eligibility and location constraints before an atomic, expiring hold. Allocate a vehicle or class capacity over the complete interval and its buffers. Prevent conflicting holds and bookings with transactional interval checks and idempotent commit/release. |
| Amendments and cancellation | Version proposed changes to time, class, drivers, vehicle or place. Reprice and revalidate availability and eligibility before accepting a replacement allocation. Apply the accepted cancellation deadlines and rules when releasing fleet and refunding payments or deposits. |
| Reservation and fulfilment | Track quote, held, awaiting supplier or payment, confirmed, picked up, returned, expired, cancelled and no-show states as applicable. Bind confirmation to the accepted quote, inventory commit and required payment state. Provide authorized supplier handover instructions, inspection and return records, reconciliation and payout. |

The rental fixture estimates use one class-based vehicle and rounded daily charges. There is no fleet inventory, licence-document collection or reservation state in the rental review.

## Group charter inventory and fulfilment

| Boundary | Supplier-backed requirements |
| --- | --- |
| Ownership and identity | Bind service, coverage, fleet, vehicle class, physical vehicles and driver assignments to an authorized supplier organization. Maintain stable identities and effective-dated capacity and substitution rules for seats and luggage. Separate peak load, equipment capacity and any supported accessibility needs. |
| Itinerary and schedules | Version directed legs, ordered pickup and intermediate stops, permitted waits, pickup zones, destination, mileage or time limits and arrival windows. Multi-day and return charters record the whole itinerary, local dates, timezone, authoritative instants, vehicle layover, driver duties and agreed return location. Schedule maintenance, deadheading and turnaround time. |
| Availability and multi-vehicle work | Check vehicle and driver availability for the complete service window and buffers. Allocate a concrete asset or validated allotment. A multi-vehicle offer needs an explicit, capacity-checked allocation plan. Check overlapping charter windows for both vehicle and driver resources. Acquire atomic, expiring holds and reconcile replacements and concurrent changes. |
| Fixed fares and custom offers | Version fixed fare basis, direction, class, currency, applicable dates, terms and eligible inclusions. Calculate authoritative integer totals on the server. Use a privately negotiated quotation for custom stops, return or multi-day service and other unsupported itinerary terms. Record inclusions, exclusions, luggage, tolls, parking, waiting and driver costs where agreed. |
| Quote validity and acceptance | Expire both fixed offers and negotiated revisions on the applicable clock. Bind acceptance to the exact offer version, itinerary, vehicle count, terms and price. Revalidate price, fleet and driver fit and authorization before converting a firm offer into a reservation. Use idempotent commit and release. |
| Reservation and fulfilment | Track draft, quoted, held, awaiting supplier/payment, confirmed, dispatched, fulfilled, expired, cancelled and no-show states as appropriate. Persist booked itinerary and approved amendments. Give authorized operators the relevant dispatch and pickup instructions. Apply the booked policy to cancellation, refunds and fleet release. |
| Settlement | Reconcile authorized payment, adjustments, refunds, supplier payout and commission against the booked version and disclosed commercial agreement. Keep subscription charges and agency RFQ settlement governed by their applicable workflows. |

The fixture review is a planning estimate for one vehicle on a directed one-way route. The Travel Bidding handoff carries a separate planning context that can seed a private request. [Charter quotation handoff](36_CHARTER_QUOTATION_HANDOFF.md)

## Pool admission inventory and fulfilment

- Bind each venue, admission package and accepted version to its authorized supplier organization. Keep the venue, facility and package identities stable across price or schedule changes.
- Use an Asia/Kathmandu operating calendar with confirmed opening dates and hours, date-specific closures and facility closures. A day pass has an entry or validity window. A timed admission has a specific session. Model the inventory pool each option consumes, including capacity shared across pass types and between guest categories.
- Store supplier-defined guest and age bands, adult supervision and entry requirements, party maxima and facility restrictions. Resolve date-specific NPR minor-unit rates per eligible admission type and version the terms. Confirm which amenities the pass grants.
- Authorize reads and writes on the server. Recheck applicable rates and remaining capacity, then create an expiring, idempotent inventory hold within the same server transaction. Convert a valid hold once. Release expired or cancelled holds and reconcile inventory after changes.
- Persist the purchased venue, pass, date and session, category mix, rates and terms. Support admission fulfilment, redemption and duplicate-use prevention under the supplier’s policy.

## Wellness appointment inventory and fulfilment

- Bind the venue and treatment package to the authorized supplier. Keep service duration, sellable interval, price basis and resource requirements separate. Version the NPR price and the terms.
- Compute appointment intervals in Nepal time from the service’s duration, provider rules, preparation and cleanup buffers and opening calendar. Track staff, room and resource schedules and concurrent capacity. Derive availability from overlapping resource commitments and capacity, including group sessions where supported.
- Validate the requested participant count and required resources. Atomically allocate all resources with expiring appointment holds so conflicting requests cannot double-book a staff member or room. Revalidate price and terms at conversion. Make confirmation and hold release safe to retry.
- Attach authoritative cancellation and rescheduling terms and available replacement intervals. Release capacity consistently when appointments change. Preserve the original version and manage fulfilment and attendance within the supplier workspace.
- Collect any operationally necessary private intake in an authorized workflow with consent and restricted access. Public preferences and the fixture review carry no private intake.

The milestone uses illustrative preference windows and fixture pricing. The production models above require supplier-owned inventory, access controls, authoritative rates and reservation workflows.
