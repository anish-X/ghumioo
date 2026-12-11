# Ghumioo product requirements

**Status** · The local demo supports exact-version acceptance and synthetic checkout orders for eligible consumer quotes. Production acceptance, payments, bookings and contact disclosure require separate approval. [Commercial readiness](recovery/164_PHASE_5C4_COMMERCIAL_READINESS.md) · [Checkout foundation](recovery/170_PHASE_5C4_1_CHECKOUT_CONTRACT.md)

Ghumioo is a Nepal-first marketplace where travellers can discover, compare and book local travel services, or request private offers for a trip that needs customization. Suppliers manage what they sell and which requests they answer. Agencies use a separate workspace for bulk and multi-service procurement.

## Source decisions

| Evidence | Requirements carried forward |
|---|---|
| [Customer brochure](../references/product/customer%20brochure.pdf), content sections 2–7 | Fourteen categories, destination and date discovery, comparison, booking and custom trip requests. Bidding and booking depend on availability. |
| [Supplier brochure](../references/product/supplier%20brochure.pdf), content sections 3–8 | Supplier onboarding and verification, supplier-owned pricing and availability, customer offers, agency RFQs, negotiation, commission and optional subscriptions. |
| [Prototype](../references/product/recreate_2.html) | Nepal region and destination discovery, responsive category access, favourites, simple booking, supplier entry and dashboard, and auth screens. |
| [Brand asset](../public/brand/logo.png) | Ghumioo identity for customer and business surfaces. |
| [Current owner direction](recovery/142_AUTOMATIC_ANONYMOUS_QUOTATION_ARCHITECTURE.md) | Category-specific geographic matching, automatic anonymous publication for valid quotations, administrative exception oversight and direct coordination after exact-line verified payment and authorized disclosure. |
| [Mandatory account contact decision](production/phase-6/6.3B3A-notification-infrastructure/07_MANDATORY_CONTACT_REQUIREMENTS_AND_NEXT_PHASE.md) (11 December 2026) | Every new Ghumioo account registration must require both an email address and a mobile phone number (neither optional) across the single shared personal registration architecture (travellers, suppliers, agencies and team members). Supersedes any earlier optional-mobile assumption. |

The prototype was read from a temporary text copy with 15 embedded image payloads removed before inspection. The brochures supply the canonical category labels and commercial intent. Requirements below define desired product behavior. Implementation policies and rollout sequencing are proposals.

## Catalogue and booking

The category labels below apply to the storefront and supplier classification. Navigation groups in the [route map](ROUTE_MAP.md) preserve all fourteen landing pages. The inputs below are proposed search and fulfilment requirements.

| Category | Search and fulfilment |
|---|---|
| Tours & Experiences | Destination, date, guests, duration, language, meeting point, itinerary and inclusions. |
| Attraction Tickets | Venue, visit date or validity window, ticket tier, quantity and entry instructions. |
| Hotels & Stays | Destination, check-in and check-out, room and guest mix, room/rate choice, occupancy and cancellation. |
| Transport | Origin, destination, travel time, passengers, luggage, vehicle and meeting instructions. Airport transfers add flight details as applicable. |
| Self-drive Cars | Pickup and return place/time, driver eligibility, vehicle class, deposit, insurance and mileage. |
| Bus Rentals | Route and schedule, group size, vehicle capacity and service terms. Route to quote where inventory is unavailable. |
| Club Tickets | Venue, session, admission tier, quantity and age or entry restrictions. |
| Mela Tickets | Fair, location, edition, date or session, ticket tier and admission terms. |
| Event Tickets | Event, venue, session, ticket type, quantity and entry terms. |
| Swimming Pools | Venue, date or slot, day pass, guest mix and access rules. |
| Spa & Wellness | Service, date or time, duration, guests and treatment inclusions. |
| Adventure | Destination, activity, date, group, eligibility, equipment and operator conditions. |
| Wildlife | Park or destination, date, session, party size, permits and park or operator conditions. |
| Bike & Scooter Rentals | Pickup and return details, vehicle type, licence requirements, deposit and rental terms. |

- **Discovery.** Keyword and location search, ten prototype regions as initial editorial cues, category navigation, curated destinations and inventory-backed offers. Show current filter selections, editable search, count, sort and clear actions. Include loading, empty, unsupported location and retry states. Preserve filters when returning from details.
- **Comparison and detail.** Give each listing stable identity and a public detail page. Show supplier, media, location, price basis, inclusions and exclusions, limitations, availability and policy. Compare meaningful units such as per guest, per room/night, per vehicle/day or full trip. Show ratings and volume only from recorded evidence.
- **Reservation.** Select the relevant variant, date or time range, ticket count, guest mix or vehicle. Collect contact details and evaluate availability, eligibility and final totals at confirmation. Show booking status, unique reference, agreed terms and redemption or pickup instructions in My Trips. Offer instant confirmation only when inventory and supplier configuration support it. Label request-to-book explicitly when enabled.
- **Accounts.** Provide login, registration, verification and password recovery on one shared personal account architecture across travellers, suppliers and agencies. **Owner-approved requirement (11 December 2026; implemented locally in Phase 6.3B.3B.1A):** every new Ghumioo account registration requires both an email address and a mobile phone number (Nepal `+977` default, canonical international E.164 normalization); organization membership does not replace personal account contact details. Email verification and password setup remain first, followed by authenticated mobile OTP verification (local Stage 1 simulation only; zero live SMS delivery). Binding marketplace mutations (travel request submission, opportunity consent, supplier application submission, quotation submission/revision, offer acceptance, availability confirmation, organization invitations/role changes, material branch submissions, and checkout initiation) require both verified email and verified mobile, while discovery across all 14 categories, nonbinding drafts, password recovery, cancellation/withdrawal, and protective revocations remain accessible for legacy and unverified accounts. Allow travellers to manage saved items and trips across sessions. Separate security communications, transactional marketplace notifications and optional marketing consent. Preserve privacy (`Customer ↔ Ghumioo ↔ Supplier`) and phishing-resistant operator authentication. Localization proposal starts with English, NPR and Nepal local time, with space for Nepali and Devanagari.
- **Editorial and claims.** Use Ghumioo copy and rights-cleared imagery. Promotions, scarcity, verification, cancellation and instant confirmation must reflect real terms and inventory.

## Customer bidding and agency quotations

| Stage | Customer bidding | Agency RFQ |
|---|---|---|
| Request | Verified traveller supplies destinations or stops, dates, party size, service lines and quantities, each service’s applicable location and an optional private budget. Sharing consent binds to the submitted revision. | Authorized agency member supplies destination, date ranges, service line items and quantities, constraints and optional budget. |
| Match | Ghumioo matches eligible suppliers within an inclusive 50 km WGS84 radius of each verified category-specific service location. Eligible suppliers receive scoped opportunities and notifications. Production matching and delivery need their own approved policies. | Eligible suppliers see relevant opportunities. Agency can source multiple services within one itinerary. |
| Quote and publish | A supplier submits an immutable quotation with exact price basis, availability, scope, expiry and commercial terms. A valid and publishable submission automatically produces a customer-safe anonymous offer. Ghumioo’s authorized staff can see all internal submissions and review exceptions. Suppliers see their own quotations. | Supplier adds line-item rates, capacity, validity, inclusions, exclusions and commercial terms. |
| Compare and accept | The traveller can shortlist privately or choose and review the exact current offer independently for each service. Conditional offers require exact-date supplier confirmation. In the demo, explicit acceptance records the terms and amount for future payment. Production acceptance requires separate approval. | Agency compares supplier suitability, location, price, capacity and terms. Both parties negotiate and submit counteroffers under the separate agency contract. |
| Pay | The traveller pays the approved advance or full payment to Ghumioo. Ghumioo independently verifies and allocates the required amount to the selected offer and service line. Preferences, acceptance, payment and booking have independent states. | Agency selects valid offers for the relevant scope and both parties confirm agreed terms. Each confirmed scope converts to a booking under the agency contract. |
| Disclose and fulfil | Ghumioo unlocks the minimum approved contact information for the matched parties only after independently verified required payment and authorized scope. The parties can then coordinate directly. Ghumioo retains payment management, support and dispute handling. | Governed by the separately approved agency procurement contract. |

The supplier’s own draft review remains part of quote preparation. Ghumioo staff review suspicious, identifying, materially incomplete or policy-violating submissions. Staff approval and individual reviewer assignment are unnecessary for routine valid quotes. Customer budgets, counterpart identity and contact information stay private before authorized disclosure. The accepted offer version and exact service line govern any future unlock. Live payments, advance amounts, cancellation, refunds and disclosure policy require separate approval. Public catalogue booking and agency RFQs stay separate. [Architecture and authorization](recovery/142_AUTOMATIC_ANONYMOUS_QUOTATION_ARCHITECTURE.md) · [Corrective implementation plan](recovery/143_AUTOMATIC_ANONYMOUS_QUOTATION_PLAN.md)

**Get Custom Travel Quotes** supports Hotels & Stays, Transport, Bus Rentals and Tours & Experiences. Each service uses its verified locality for the existing 50 km match. Hotels use overnight stay locations, Transport uses pickup, Bus Rentals uses first boarding and tours use the meeting location. The demo issues scoped in-app notices, local SMTP and simulated SMS after consent. The four-step wizard, progress dashboard and comparison support single and combined requests. A validated submission becomes anonymous automatically. Held offers stay with their supplier and authorized staff. Excluded categories retain their catalogue pages and existing discovery and booking behavior. Existing excluded quotation records enter a restricted historical view. The ten excluded categories cannot issue new consumer bids, and the separate agency rules remain independent. [Scope and Tours contract](recovery/150_CONSUMER_QUOTATION_SCOPE_AND_TOURS.md) · [Experience and acceptance readiness](recovery/151_CONSUMER_QUOTATION_EXPERIENCE.md)

The itinerary supplies defaults for each service. Customers can specify service dates, participant counts and applicable times independently. Confirmed dated offers can proceed to exact-version acceptance. Conditional offers require supplier reconfirmation through the portal. A customer may accept a subset of the requested services. The accepted price remains separate from payment and booking state. [Service schedule contract](recovery/154_PHASE_5C3R_SERVICE_SCHEDULING.md) · [Acceptance architecture](recovery/155_PHASE_5C3R_ACCEPTANCE_ARCHITECTURE.md)

## Supplier ecosystem and operations

- **Onboarding.** Register a business, choose categories and locations, add contact, profile and service photos, and submit supporting documents as applicable. Show review, action-needed, approval and rejection states. Publish services after applicable checks and approval.
- **Workspace.** Manage listing draft, details, variants, prices, minimum acceptable rates, inventory, availability, policies, and publish, pause or archive actions. Keep booking and quote history accessible. See bookings, booked value, onboarding progress and eligible request inboxes. Choose which offers to submit.
- **Commercial model.** Record disclosed commission on successful bookings under applicable agreements. Show booking value, deductions and settlement status. Model optional subscription entitlements for suppliers and agencies. Rate, plan pricing, payment timing and settlements require business decisions. Provide support for cancellations, refunds, disputes and business review.
- **Permissions.** Travellers own their trips and requests. Suppliers work within their organization and scoped opportunities. Agency members work within their organization with explicit authority to select offers. Marketplace quotation staff need explicit internal read and exception capabilities. Support, finance and disclosure each use separately authorized access. Generic platform administration grants no automatic access to private quotations, payment evidence or contact information.

## Prototype coverage and gaps

| Demonstrated or signalled | Production requirement |
|---|---|
| Five category shortcuts plus All, region chips, destination tiles, title/location search, result count, favourite toggle and contextual empty state. | Shareable discovery routes, real catalogue, durable favourites and search state. |
| Offers, rotating deal timer, review/booking counts and flash-deal scarcity are demo content or computed placeholders. Initial data array is empty. | Connect editorial modules to genuine inventory and rules. Hide unavailable modules. |
| Generic booking modal captures date, 1–6 guests, name and phone, recalculates per-person total and shows a generated reference. Only date and name are enforced by submit code. My Trips is a session toast. | Category-specific options and validated contact, inventory, price and booking state. Persist reference and booking history. |
| Supplier marketing, FAQ, application entry, overview, publish, listings, pause/resume, delete and bookings. Publishing and bookings live in memory. Description field is present but omitted from saved listing data. | A real business application, protected dashboard, persistent category-specific listing details and safe archiving. |
| Login, register, forgot password and email status screens attempt auth API calls. The supplier join action opens generic registration. | Verify service contracts separately and provide real partner application and account recovery. |
| Travel bidding scrolls to a private-offer explainer. The start action shows a coming-soon toast. Newsletter shows a subscription toast. | Scoped request, automatic anonymous comparison, offer acceptance and independently authorized fulfilment. Newsletter remains optional until connected to a real consent flow. |

## Approval decisions

Approve the design direction, canonical labels and navigation groups, rollout order, bookable inventory per category, traveller confirmation modes, supplier verification rules, agency access and commercial policies. Keep direct booking, customer bidding and agency RFQs independently identifiable throughout rollout. See the [implementation plan](IMPLEMENTATION_PLAN.md).
