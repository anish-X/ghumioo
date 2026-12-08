# Phase 5B.4 completion report

Phase 5B.4 extends the existing traveller request and comparison pages in the persistent loopback demo. A verified traveller can select one current quotation per service, change or remove it, and see an NPR estimate against the submitted budget. A newer quotation version requires a fresh decision. The existing wizard supports private replacements, and the traveller can discard the draft or submit it with a new consent decision. Cancellation closes the active request and any open replacement.

[Selection, revision and authorization contract](120_PHASE_5B4_DECISION_CONTRACT.md) · [Route inventory](../ROUTE_MAP.md) · [Owner quick-start](116_PHASE_5B_OWNER_QUICK_START.md)

## Design evidence

The local same-role baseline was the Phase 5B.3 comparison at the 1440 × 900 and 390 × 844 viewports, with the original Ghumioo shell, exact service headings, price sorting and Nepal-local offer validity. Phase 5B.4 adds an estimate with the budget difference, readable selected states, current-version details after a supplier change, and confirmation dialogs for request lifecycle changes. Wider screens keep a row comparison. Phone screens stack supplier, availability, price and actions in document order. [Phase 5B.3 baseline](../../references/recovery/phase-5b-recovery/owner-demo/)

Public references reviewed on 6 December 2026. Klook’s US-market Pokhara activity page visibly separates inclusions, conditions and validity. Airbnb’s public US Help Center documents a save-and-compare workflow before booking. Booking.com’s indexed Kathmandu listing shows the occupancy, choices and total-price columns for its availability section. Direct retrieval of that listing was unavailable. These references support content hierarchy and the separation of planning from purchase. Authenticated competitor screens and same-role quotation workflows were unavailable, so the local layouts and behavior are Ghumioo adaptations. [Klook](https://www.klook.com/en-US/activity/116706-pokhara-full-day-private-tour-iconic-destinations/) · [Airbnb Help](https://www.airbnb.com/help/article/4274) · [Booking.com listing](https://www.booking.com/hotel/np/kathmandu-aagantuk.html?dist=0&keep_landing=1&sb_price_type=total&type=total)

## Acceptance and functional status

| Function | Status | Evidence |
| --- | --- | --- |
| Multi-service submission, three hotel matches and one transport match | Implemented and browser-verified | A traveller submitted a fixed-date request. Separate operator and supplier sessions issued four grants and submitted four offers. |
| Select, switch and remove, independently by service | Implemented and browser-verified | Keyboard hotel selection and touch transport selection produced NPR 11,451.25 against NPR 55,000.00. Switching hotels produced NPR 12,700.00. Reload preserved the selected services. Removal left the other service selected. |
| New offer version, supplier withdrawal and operator revocation | Implemented and browser-verified | A new version removed the previous price from the estimate. The traveller reviewed and explicitly selected the updated quotation. Withdrawal and revocation invalidated the affected selections. |
| Expiry, consent withdrawal, ineligibility and authorization loss | Implemented and automated-test verified | PostgreSQL cases verify closed offers, expiry, membership and identity changes, and reauthorization. Expiry uses controlled persisted deadlines. The demo’s shortest ordinary quotation window is 24 hours. |
| Concurrent updates, forged prices and URLs, stale versions and wrong owner | Implemented and automated-test verified | PostgreSQL cases cover optimistic conflicts, origin, forged offer and line bindings, immutable records and cross-owner writes. Demo browser checks cover outsider document and RSC reads without quotation content. |
| Replacement draft, discard, submit, fresh consent and cancellation | Implemented and browser-verified | A parallel tab retained the original selection while the draft was open. The traveller discarded and reopened it, changed destination, dates, party, service category and quantity, stop and budget, and submitted. Old quotation and supplier URLs closed. The new consent form started unchecked. |
| Fixed and conditional availability | Implemented and browser-verified | Dated quotes displayed supplier-confirmed dates. A separately selected flexible-date tour retained its reconfirmation state. |
| Restart persistence | Implemented and browser-verified | The demo app and its PostgreSQL cluster both stopped and restarted. A new signed-in session showed the persisted conditional selection and exact estimate. The cancelled comparison remained closed and the credential file was unchanged. |
| Supplier portal and operations compatibility | Browser and automated-test verified | Existing matching, quotation drafts, review, submission, revisions, withdrawal and revocation were exercised. Tenant and admin boundaries remain in force. |
| Physical-device and screen-reader checks | Incomplete | Chromium touch emulation, keyboard checks and automated axe scans were executed. |
| Authenticated competitor reference | Blocked | Available evidence consists of public documents and the local same-role baseline. |
| Production activation and commercial actions | Intentionally disabled | Formal acceptance, messaging, negotiation, booking, inventory holds, payment, commissions, taxes, settlement and expanded administrator access remain outside this phase. |

## Final regression

| Command or check | Result |
| --- | --- |
| `pnpm lint` and `pnpm typecheck` | Passed |
| `pnpm test` | 94 passed |
| `pnpm test:integration` | 46 passed |
| `pnpm test:foundation:browser` | 17 Chromium cases passed |
| `pnpm build --webpack` | Passed |
| `pnpm exec playwright test --workers=4` | 146 storefront cases passed |
| Demo journey and registration | 2 Chromium cases passed |
| Demo restart acceptance | 1 Chromium case passed after restarting the app and PostgreSQL |
| Responsive evidence | 67 screenshots, 66 axe scans with zero violations, and zero document overflow in the 65 responsive states |

The final run used the existing loopback PostgreSQL and SMTP test harnesses. The public storefront server emitted session and email configuration messages in its unauthenticated test configuration. Authenticated routes and mail were exercised independently by the foundation and demo suites. A browser-found 404 after discard and two immediate-input readiness issues were fixed and the suites rerun.

## Screenshots

The following full-page captures were taken at CSS viewports of 1440 × 900, 1280 × 800, 768 × 1024, 390 × 844 and 320 × 568. Evidence includes the selected estimate, revised-offer review state, quotation detail, submitted request, replacement wizard, new consent state and conditional availability. The folder also contains the desktop confirmation dialog, a phone touch capture and supplier and operations compatibility captures. [Evidence folder](../../references/recovery/phase-5b4/)

| State | Desktop | Phone |
| --- | --- | --- |
| Selected quotations and budget | [1440 × 900](../../references/recovery/phase-5b4/customer-comparison-1440x900.png) | [390 × 844](../../references/recovery/phase-5b4/customer-comparison-390x844.png) |
| Selection needs review | [1440 × 900](../../references/recovery/phase-5b4/selection-needs-review-1440x900.png) | [390 × 844](../../references/recovery/phase-5b4/selection-needs-review-390x844.png) |
| Private replacement draft | [1440 × 900](../../references/recovery/phase-5b4/replacement-draft-1440x900.png) | [390 × 844](../../references/recovery/phase-5b4/replacement-draft-390x844.png) |
| Replacement with fresh consent | [1440 × 900](../../references/recovery/phase-5b4/replacement-submitted-1440x900.png) | [390 × 844](../../references/recovery/phase-5b4/replacement-submitted-390x844.png) |

## Recommended next phase

Define and approve the negotiation and counteroffer contract before commercial acceptance. Specify authorship, message and revision visibility, version expiry, abuse reporting, supplier reconfirmation and the point where formal acceptance may become binding. Keep booking, payment and settlement for their separately authorized milestones.

## Remaining work and technical debt

- Production consent, retention schedules, verified mail delivery and platform administrator MFA remain open. Replacement draft snapshots and decision history use existing private retention.
- Physical devices and assistive technology were outside this run. Chromium touch emulation and axe cover the recorded viewport states.
- The 21st catalog request was unavailable. The pages use existing Ghumioo components and design tokens.
