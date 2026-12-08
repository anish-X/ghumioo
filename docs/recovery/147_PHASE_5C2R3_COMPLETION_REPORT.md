# Phase 5C.2R.3 Hotels & Stays automatic anonymous quotation publication

**Scope** · An isolated synthetic pilot for hotel publication using the existing travel request, supplier and staff pages. The default loopback demo enables the hotel policy alongside the Transport and Bus Rentals policies.

## Architecture and affected modules

| Module | Function |
| --- | --- |
| `src/features/quotations/hotel.ts` and `contract.ts` | Structured hotel fields, capacity and date validation, exact rates and fees, and service-specific quotation revision mapping. Legacy whole-stay values retain their original price basis. |
| `src/server/quotations/authorization.ts` and `src/server/opportunities/requests.ts` | Read verified hotel locality and requested occupancy from the exact live grant and request revision without changing the existing matching policy, jobs or projection shape. |
| `src/server/quotations/anonymous-terms.ts` and `automatic-publication.ts` | Validate the allowed hotel combinations and material terms. Commit source, publication decision and projection inside the existing transaction. Unsafe terms produce a bounded internal decision. |
| `src/server/quotations/customer-comparison.ts` and `oversight.ts` | Revalidate price and identity-safe details at comparison and release. Reuse exact-version preferences, staff access, audit history, suspension and exception decisions. |
| `src/components/quotations/` | Extend the existing composer, supplier review, comparison card, customer and staff details with room-night terms and an itemized price. |
| `scripts/local-demo.mjs` | Enable the hotel disclosure policy in the normal isolated launcher. An explicit `GHUMIOO_HOTEL_QUOTATION_FIXTURES=false` pauses hotel publication and customer visibility under that policy. Private quotations can still be submitted. |

## Migration and compatibility

Migration 019 expands anonymous alias scope to hotels and adds the `anonymous-hotel-room-night-v1` provenance policy. New hotel publications bind to an exact source revision, live geographic grant, service line and captured actor and membership generations. The existing ordered decision ledger and immutability permissions apply. The runtime role cannot change published terms, historical decisions, or staff permissions.

A private copy rehearsal preceded the persistent upgrade. Fingerprints matched for 25 historical tables, including publication events and staff capability rows. Existing offers, geographic grants, old quotation versions, preferences and scope relations reconciled. The persistent upgrade matched the same fingerprints and the credential and settings hashes. A new structured submission is the transition to automatic publication. Old unpublished hotel quotations received no retrospective publication. Historical Transport and Bus Rentals policies retain their legacy provenance.

## Scope and follow-up

The recommendation is to agree the next category's decision-critical terms and fixture cases before enabling publication. Self-drive Cars and Bike & Scooter Rentals can share a rental price and availability contract shape. Deposit and insurance disclosure need approval together with their pricing and liability conditions. Commercial acceptance, payment, disclosure and production remain separate checkpoints.

[Hotel contract](146_PHASE_5C2R3_HOTEL_QUOTATION_CONTRACT.md) · [Owner testing](148_PHASE_5C2R3_OWNER_TESTING.md) · [Remaining-category readiness](149_ANONYMOUS_PUBLICATION_CATEGORY_READINESS.md)

## Regression evidence

| Check | Result |
| --- | --- |
| ESLint, TypeScript and the production Webpack build | Passed. |
| Unit tests | 195 passed. Hotel cases cover exact integer arithmetic, all fee units, overflow, leap day, room and guest capacity, fixed and flexible stays and the identity-safe combinations. |
| PostgreSQL integration | 59 passed. The hotel case exercises geographic consent, occupancy errors, concurrent submission, exact policy provenance, cross-tenant denial, runtime privileges, hold and safe release, an identifying replacement and consent withdrawal. The hotel and mobility regressions cover suspension and reinstatement. The shared lifecycle regression covers expiry. |
| Foundation Chromium | 17 passed. |
| Storefront Chromium | 146 passed. The public session fallback emitted its existing warning while serving anonymous pages. |
| Persistent demo Chromium | Four scenarios passed on port 3105. Two Pokhara hotel suppliers published NPR 15,600 and NPR 15,750 offers on a hotel-only request with a blank starting location. A combined request matched Transport around Kathmandu and Hotels & Stays around Pokhara and retained separate preferences. A clean hotel revision appeared under the same anonymous reference at NPR 17,550. The identifying next version stayed in the staff queue and closed public access to the earlier version. |
| Post-restart | Passed after stopping and starting both the app and PostgreSQL. The combined request retained its matches and both preferences. The hotel-only request retained its remaining offer and the authorized operator reopened the held decision and versions. |
| Privacy | Customer and supplier HTML and RSC, protected URLs, customer preference action responses and cache headers passed the fixture checks. The scanned demo logs contained no exact synthetic identity, credential, private price or held-term markers. |
| Responsive and accessibility | Thirty screenshots and thirty zero-violation axe scans across 1440 × 900, 1280 × 800, 768 × 1024, 390 × 844 and 320 × 568. Verified keyboard offer opening and touch interaction. The native mobile disclosure can change its `open` attribute before hydration. The scoped change suppresses that expected mismatch on the disclosure, and the hotel touch runs did not reproduce the warning. |

[Responsive evidence](phase-5c2r3-evidence/README.md)
