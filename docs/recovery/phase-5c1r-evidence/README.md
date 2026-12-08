# Phase 5C.1R browser evidence

Captured with Chromium on 7 December 2026, Nepal time, from the actual loopback demo. The screenshots use synthetic data and show the same approved fixture journey at the five CSS viewport sizes. Tablet and phone contexts use emulated touch.

| Screen | 1440 × 900 | 1280 × 800 | 768 × 1024 | 390 × 844 | 320 × 568 |
|---|---|---|---|---|---|
| Customer, empty comparison | [1440x900](customer-empty-1440x900.png) | [1280x800](customer-empty-1280x800.png) | [768x1024](customer-empty-768x1024.png) | [390x844](customer-empty-390x844.png) | [320x568](customer-empty-320x568.png) |
| Customer, published offers | [1440x900](customer-comparison-1440x900.png) | [1280x800](customer-comparison-1280x800.png) | [768x1024](customer-comparison-768x1024.png) | [390x844](customer-comparison-390x844.png) | [320x568](customer-comparison-320x568.png) |
| Customer, exact offer detail | [1440x900](customer-offer-1440x900.png) | [1280x800](customer-offer-1280x800.png) | [768x1024](customer-offer-768x1024.png) | [390x844](customer-offer-390x844.png) | [320x568](customer-offer-320x568.png) |
| Customer, earlier version unavailable | [1440x900](customer-stale-1440x900.png) | [1280x800](customer-stale-1280x800.png) | [768x1024](customer-stale-768x1024.png) | [390x844](customer-stale-390x844.png) | [320x568](customer-stale-320x568.png) |
| Customer, revised offer requires review | [1440x900](customer-revised-1440x900.png) | [1280x800](customer-revised-1280x800.png) | [768x1024](customer-revised-768x1024.png) | [390x844](customer-revised-390x844.png) | [320x568](customer-revised-320x568.png) |
| Customer, saved preference after restart | [1440x900](customer-request-summary-1440x900.png) | [1280x800](customer-request-summary-1280x800.png) | [768x1024](customer-request-summary-768x1024.png) | [390x844](customer-request-summary-390x844.png) | [320x568](customer-request-summary-320x568.png) |
| Supplier, saved draft | [1440x900](supplier-composer-1440x900.png) | [1280x800](supplier-composer-1280x800.png) | [768x1024](supplier-composer-768x1024.png) | [390x844](supplier-composer-390x844.png) | [320x568](supplier-composer-320x568.png) |
| Supplier, review before private submission | [1440x900](supplier-review-1440x900.png) | [1280x800](supplier-review-1280x800.png) | [768x1024](supplier-review-768x1024.png) | [390x844](supplier-review-390x844.png) | [320x568](supplier-review-320x568.png) |
| Reviewer, scoped queue after restart | [1440x900](reviewer-queue-1440x900.png) | [1280x800](reviewer-queue-1280x800.png) | [768x1024](reviewer-queue-768x1024.png) | [390x844](reviewer-queue-390x844.png) | [320x568](reviewer-queue-320x568.png) |
| Reviewer, anonymous publication preview | [1440x900](reviewer-preview-1440x900.png) | [1280x800](reviewer-preview-1280x800.png) | [768x1024](reviewer-preview-768x1024.png) | [390x844](reviewer-preview-390x844.png) | [320x568](reviewer-preview-320x568.png) |

All 50 captures passed the WCAG 2.0 and 2.1 A/AA axe checks and the no-document-overflow assertion. The main journey checked keyboard focus and Enter navigation, touch supplier actions, an in-flight preference button, stale detail recovery, version review and unpublication. The restart check opened the saved offer and preference in a fresh browser after stopping and starting both the app and PostgreSQL.

The mobile comparison retains the same-role Phase 5B.4 hierarchy and authenticated shell. Phase 5C.1R uses anonymous offer labels, published service facts and a separate reviewed publication screen. The 320 px authenticated shell still compresses the shared header search label. The offer panels, controls and recovery links fit that viewport. Physical device and screen-reader results are outside the automated capture evidence. [Phase 5B.4 local baseline](../../../references/recovery/phase-5b4/customer-comparison-390x844.png) · [Phase 5C.0R wireframes](../phase-5c0r-wireframes/README.md)
