# Phase 5C.3R implementation and verification

The default persistent demo supports independent service schedules, explicit review of one or more current anonymous offers, supplier reconfirmation, and an exact-version acceptance record. Shortlisting retains its private, non-binding behavior. The four consumer categories, the full catalogue and the agency scope retain their separate rules.

## Migration and compatibility

The live demo already recorded migration 021 when its schema was inspected. The migration adds a nullable schedule, exact choice and acceptance relationships, availability proposals and responses, and a separate staff capability. No applied migrations or historic rows were rewritten. The migration was rehearsed on a protected clone reconstructed to the 020 schema for this test. All 30 historical table fingerprints matched before and after the rehearsal. The persistent demo fingerprints and the private credential and settings fingerprints matched before and after reconciling the runtime privileges. No destructive fixture reseed occurred.

Old request lines keep their shared schedule interpretation. Existing offers and preferences remain bound to their original scope. New scheduled requests carry their own line-level dates, time and party. Submitted changes use the existing replacement and new consent flow. Staff and customer acceptance history persists when a current selection closes.

## Authorization and privacy

The app reuses exact live grant authorization and safe publication. Customer, supplier and staff operations check ownership or tenant membership, current authority, scope, and the exact immutable offer and request versions. Stale choices fail checked actions. The application verifies request origins. PostgreSQL prevents competing active choices and provides immutable prices and accepted dates. Runtime privileges deny historical edits and staff capability changes.

Browser checks covered authenticated HTML and RSC, supplier inbox and quotation responses, ownership boundaries and private cache headers. PostgreSQL verified that unauthorized staff and unrelated suppliers cannot alter or inspect acceptance data and that holding a previously accepted source closes its trusted payable input.

Browser action responses for the competing hotel choices used `no-store`. The losing response carried the conflict state and contained no scanned hotel identity or contact values. The two acceptance submissions for the winning choice produced one acceptance. The scanned application logs contained no synthetic account secrets or protected record identifiers.

## Test results

| Check | Result |
| --- | --- |
| ESLint, TypeScript and production Webpack build | Passed |
| Unit tests | 201 passed |
| PostgreSQL integration and runtime privileges | 60 passed, including duplicate acceptance, exact payable inputs, source hold and staff isolation |
| Public storefront Chromium | 146 passed |
| Foundation Chromium | 17 passed. Two affected draft and mobile handoff cases passed again after the shared navigation update. |
| Hotel, Transport, Bus Rentals and Tours & Experiences | All four journeys passed with existing anonymous offers. Conditional dates went through the provider portal. |
| Combined and partial selection | Passed. The four-category request retained independent schedules. Two of four services were chosen and accepted with exact partial totals. A competing choice was rejected and duplicate acceptance kept one record. |
| Revised and unavailable offers | Passed. A stale tab could not accept the prior version. Decline, changed terms and withdrawal produced the expected recovery and preserved the accepted history. |
| App and PostgreSQL restart | Passed. PostgreSQL restarted with a new process. The two accepted services, exact partial amount, service time, historic tour acceptance and supplier/cancellation timeline survived. The default demo remained available. |
| Responsive and accessibility | 60 persistent-demo captures in 12 states and five viewports. The captured states passed scoped axe WCAG A/AA checks and the document overflow check. Desktop, tablet and phone layouts use the shared account and supplier shells. |

This is fixture verification with local email and simulated delivery. The acceptance record creates no real payment obligation, booking or inventory hold. A separately approved payment policy is required before collecting a deposit or full amount or disclosing contact details.

[Schedule contract](154_PHASE_5C3R_SERVICE_SCHEDULING.md) · [Architecture and authority](155_PHASE_5C3R_ACCEPTANCE_ARCHITECTURE.md) · [UX and payment decisions](156_PHASE_5C3R_CUSTOMER_EXPERIENCE_AND_PAYMENT_READINESS.md) · [Owner walkthrough](158_PHASE_5C3R_OWNER_TESTING.md) · [Screenshots](phase-5c3r-evidence/README.md)
