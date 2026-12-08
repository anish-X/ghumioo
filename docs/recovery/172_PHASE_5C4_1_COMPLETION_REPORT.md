# Phase 5C.4.1 checkout foundation verification

**8 December 2026, Nepal time.** The persistent synthetic demo supports customer checkout, immutable payment orders and per-service allocation history. The owner can reopen or close an uninitiated order. Separately authorized staff can inspect current and historical orders in operations. [Implementation contract](170_PHASE_5C4_1_CHECKOUT_CONTRACT.md) · [Owner walkthrough and 5C.4.2 plan](171_PHASE_5C4_1_OWNER_WALKTHROUGH.md) · [Browser evidence](phase-5c4-1-evidence/README.md)

## Verified scope

| Check | Result |
| --- | --- |
| Fresh and upgraded schema | Existing persistent demo upgraded forward through 022 and 023 with existing records retained. Separate integration clusters applied all migrations and reported no pending changes on repeat. |
| TypeScript, ESLint, unit checks | Type checking and lint passed. 216 unit tests passed. |
| PostgreSQL and access boundaries | 63 integration tests passed. They covered calculated totals, paisa rounding, exact offer provenance, effective and retired policies, invalid amounts and policy selections, supplier eligibility loss, wrong origin, concurrent creation, duplicate retries, overlapping selection, bookkeeping history, authorized close, role revocation, cross-customer reads and runtime privilege denial. A subsequent nine-test targeted run also verified missing policy and database-clock order expiry. Expired orders kept their amounts and released claims for new orders. |
| Persistent demo journey | Chromium exercised a fresh four-service request, automatic anonymous quotation publication, exact independent schedules, a tour with supplier reconfirmation, four individual payment orders from selected subsets, closing, mixed-mode combined order, named failure after a quotation hold, duplicate two-tab submission, reopening and staff oversight. Unrelated customer and supplier access was denied. The combined order recorded NPR 38,300.00 total, NPR 12,700.00 required and NPR 25,600.00 balance. |
| Responsive layout and accessibility | Chromium exercised 1920 × 1080, 1440 × 900, 1280 × 800, 1024 × 768, 768 × 1024, 390 × 844 and 320 × 568 viewport states. Recorded screens had no document overflow and axe scans reported zero selected WCAG A/AA violations. Keyboard option selection, touch selection and focused stale-service feedback passed. |
| Expiry, eligibility and pending interface | A persisted expired acceptance exposed no save action. During a reversible supplier eligibility change in the synthetic database, the open browser form displayed disabled pending feedback and then focused the exact Hotels & Stays error. The database order count stayed the same. The phone layout also passed overflow and axe checks when stressed with long Nepali and English terms in the rendered page. |
| Production build and storefront | Standard and preview Webpack production builds passed. The final storefront run passed all 146 cases. Earlier runs saw intermittent duplicate canonical metadata immediately after some storefront navigations. All nine targeted runs on the unmodified baseline passed, and the failures did not recur in the final suite. No storefront tests were changed. |
| Foundation, portals and restart | All 17 foundation browser tests passed in a standalone database run. All four portal tests passed on the production preview rerun after the existing demo sign-in limit cleared. The application and PostgreSQL restarted in place. The combined order and all four closed single-service orders reopened with the same saved allocations. |

## Local production preview measurements

Chromium at 1440 × 900, with four accepted services and a running persistent synthetic PostgreSQL database. Three new browser contexts loaded checkout twice, first with a fresh cache and then in the same context. The median checkout TTFB was **49 ms cold** and **58 ms warm**. Median DOMContentLoaded was **96 ms cold** and **116 ms warm**. These are small local samples. The combined two-tab save through visible order confirmation took **168 ms** and both tabs reached the same order. Checkout document responses carried private no-store headers. Loading uses a batched policy lookup and bounded history. Saving locks delivery evidence and checks the exact scoped comparison in batches. [Playwright journey](../../tests/demo-browser/phase-5b.spec.ts)

The workspace styling and checkout use existing Ghumioo components and semantic tokens. A 21st registry lookup was unavailable in the session, so the new checkout uses repository primitives and the Phase 5C.4.0 wireframe. The reference is the authenticated Ghumioo workflow.

## Files changed in Phase 5C.4.1

- `.gitignore`
- `db/migrations/022_consumer_checkout_foundation.sql`
- `db/migrations/023_consumer_checkout_abandonment.sql`
- `db/runtime-grants.sql`
- `docs/PRODUCT_REQUIREMENTS.md`
- `docs/RECOVERY_PROGRESS.md`
- `docs/ROUTE_MAP.md`
- `docs/recovery/170_PHASE_5C4_1_CHECKOUT_CONTRACT.md`
- `docs/recovery/171_PHASE_5C4_1_OWNER_WALKTHROUGH.md`
- `docs/recovery/172_PHASE_5C4_1_COMPLETION_REPORT.md`
- `docs/recovery/phase-5c4-1-evidence/README.md`
- `docs/recovery/phase-5c4-1-evidence/checkout-1024x768.png`
- `docs/recovery/phase-5c4-1-evidence/checkout-1920x1080.png`
- `docs/recovery/phase-5c4-1-evidence/eligibility-changed-390x844.png`
- `docs/recovery/phase-5c4-1-evidence/expired-acceptance-390x844.png`
- `docs/recovery/phase-5c4-1-evidence/four-service-checkout-1280x800.png`
- `docs/recovery/phase-5c4-1-evidence/four-service-checkout-1440x900.png`
- `docs/recovery/phase-5c4-1-evidence/four-service-checkout-320x568.png`
- `docs/recovery/phase-5c4-1-evidence/four-service-checkout-390x844.png`
- `docs/recovery/phase-5c4-1-evidence/four-service-checkout-768x1024.png`
- `docs/recovery/phase-5c4-1-evidence/four-service-order-1440x900.png`
- `docs/recovery/phase-5c4-1-evidence/four-service-order-390x844.png`
- `docs/recovery/phase-5c4-1-evidence/operations-orders-1440x900.png`
- `docs/recovery/phase-5c4-1-evidence/operations-orders-390x844.png`
- `scripts/local-demo-checkout.mjs`
- `scripts/local-demo-geography.mjs`
- `src/app/(marketplace)/account/travel-requests/[id]/checkout/[orderId]/page.tsx`
- `src/app/(marketplace)/account/travel-requests/[id]/checkout/page.tsx`
- `src/app/(marketplace)/account/travel-requests/[id]/review/page.tsx`
- `src/app/(operations)/operations/foundation/layout.tsx`
- `src/app/(operations)/operations/foundation/payment-orders/page.tsx`
- `src/components/checkout/checkout-form.tsx`
- `src/components/checkout/services.tsx`
- `src/components/checkout/summary.tsx`
- `src/components/operations/navigation.tsx`
- `src/components/quotations/customer-comparison.tsx`
- `src/components/quotations/trip-review.tsx`
- `src/features/checkout/contract.ts`
- `src/server/auth/return-path.ts`
- `src/server/checkout/actions.ts`
- `src/server/checkout/orders.ts`
- `src/server/database/audit.ts`
- `src/server/geographic-matching/geography.ts`
- `src/server/quotations/acceptance.ts`
- `tests/demo-browser/phase-5b.spec.ts`
- `tests/integration/geographic-matching.test.ts`
- `tests/integration/marketplace-foundation.test.ts`
