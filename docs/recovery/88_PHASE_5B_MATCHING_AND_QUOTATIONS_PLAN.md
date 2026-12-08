# Phase 5B supplier matching and quotations plan

Implementation is gated on owner acceptance of [Phase 5A.1 authentication recovery](89_PHASE_5A1_AUTHENTICATION_RECOVERY.md) and Phase 5A.2 authenticated workflows. Production operations additionally require administrator MFA.

Phase 5A provides active supplier organizations, verified membership, reviewed category and geographic scope, an independent commercial eligibility decision, and customer request revisions. These can support matching design and isolated development. Public release still requires approved intake, verification and evidence handling, support, retention and commercial rules.

1. Define matching eligibility per service category and region, including valid organization, verification, eligibility, capacity and expiry. Decide how existing manually provisioned suppliers receive reviewed scope.
2. Add explicit tenant opportunity grants against an exact customer request revision. Construct a recipient projection that excludes private notes, exact pickup details and contacts by default. Audit grants, denials and revocation.
3. Give the supplier an organization-owned private quote composer with immutable revisions, NPR minor-unit pricing, exact line coverage, itinerary, available capacity, exclusions, expiry and terms. Require active membership and a valid opportunity grant for each operation.
4. Show request owners comparable scope, price and terms. Keep supplier offers isolated across tenants and separate from agency RFQs. Define the future rules for changes, rejection, expiry and acceptance before booking conversion.
5. Exercise cross-tenant disclosure, revoked sessions and membership, suspended suppliers, revision races, ambiguous scope and expiry with persisted records. Approve release policies before enabling live matching.

Matching, quotations, negotiation, messaging, payments and booking conversion remain outside Phase 5A.

## Phase 5A.2 contract inputs and open decisions

Travel requests now expose a canonical category per service line, priority, quantity and its category-specific unit, structured preferences, optional service locations and allocation. Supplier applications expose a profile per category with its own geography and declared capacity. Use the exact submitted request and approved application revisions. [Travel request contract](94_PHASE_5A2_TRAVEL_BIDDING_CONTRACT.md) · [Supplier scope and workspace contract](95_PHASE_5A2_SUPPLIER_AND_WORKSPACE_CONTRACT.md)

- Define the approved mapping from controlled subtype choices to offer and inventory variants. Decide where a match can cover part of a request, respect optional services or support multiple suppliers and vehicle classes.
- Define region and route eligibility, transfer direction, regional boundaries and how an operator reviews custom locations and legacy shared geography. Determine whether expiry, seasonality or a declared operating limit affects eligibility.
- For each category, decide the evidence required for verified capacity, the meaning of a freshness window, and how to check availability at the time of a quotation or booking. A declaration is an input to review.
- Set requester consent and exactly which recipient data fields are shared. Decide how to handle potentially identifying free text, how a supplier gets access to more detail, and how grants expire or are revoked.
- Decide whether an allocation or budget flexibility changes supplier visibility or merely supports quote comparison. Define quote expiry, negotiation, acceptance, partial awards and commercial obligations before enabling those workflows.

## Phase 5B.1 implementation

The isolated matching and opportunity milestone implements the first two items using per-service grants. [Architecture](99_PHASE_5B1_ARCHITECTURE.md) · [Readiness and decisions](106_PHASE_5B2_READINESS.md)

## Phase 5B.2 implementation

The isolated supplier composer stores private drafts, immutable submitted versions and withdrawals against Phase 5B.1 grants. All fourteen categories reuse the canonical service-unit contract. A later milestone can project exact submitted versions to their request owner after separate authorization. [Architecture](107_PHASE_5B2_ARCHITECTURE.md) · [Completion](114_PHASE_5B2_COMPLETION_REPORT.md) · [Phase 5B.3 readiness](115_PHASE_5B3_READINESS_AND_IMPLEMENTATION_PLAN.md)
