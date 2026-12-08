# Phase 5B.1 UX audit and screenshots

## Observed baseline and changes

The 5 December 2026 Nepal development captures from Phase 5A.2 show two-line category tiles with a 64 CSS pixel minimum height and a sticky wizard action area crossing service fields on phones. The new cards use a 44 CSS pixel minimum with wrapping, a selected state with a check, and a tighter grid. The actions follow the fields in document flow. The phone focus check reached a visible capacity input and keyboard progression reached verification and review. Save, back, validation and review still use the shared interaction model.

Supplier scope now reports the count of services with catalogue destinations and the destination count for each profile. The review labels operating profiles separately from the business-wide declarations, including historical destination and capacity. The traveller can add explicit service locations for any selected category. Category-specific guidance retains the distinction between declared capacity and confirmed availability.

The new internal screens use the current Ghumioo operator and supplier workspace conventions. The same-role baseline is the existing authenticated Ghumioo workspace and operations captures. Comparable Klook private authenticated states were unavailable. The marketplace toolbar and its abbreviated search hint at 320 CSS pixels come from the established shell. [Phase 5A.2 evidence](97_PHASE_5A2_AUDIT_AND_SCREENSHOTS.md)

## Captures

These Chromium captures use disposable accounts and the isolated Nepal marketplace test environment on 5 December 2026. Each width suffix corresponds to 1440 × 900, 1280 × 800, 768 × 1024, 390 × 844 or 320 × 568 CSS pixels. All eight state series were captured at those widths. The final revocation state was captured at 320 × 568. The repository stores screenshot files locally under its ignored `references/` directory.

| State | Desktop | Small phone |
|---|---|---|
| Traveller service selection | [1440](../../references/recovery/phase-5b1/opportunities/customer-services-1440.png) | [320](../../references/recovery/phase-5b1/opportunities/customer-services-320.png) |
| Supplier service profiles | [1440](../../references/recovery/phase-5b1/opportunities/supplier-services-1440.png) | [320](../../references/recovery/phase-5b1/opportunities/supplier-services-320.png) |
| Supplier application review | [1440](../../references/recovery/phase-5b1/opportunities/supplier-review-1440.png) | [320](../../references/recovery/phase-5b1/opportunities/supplier-review-320.png) |
| Traveller consent | [1440](../../references/recovery/phase-5b1/opportunities/customer-consent-1440.png) | [320](../../references/recovery/phase-5b1/opportunities/customer-consent-320.png) |
| Operator preview, candidates and history | [1440](../../references/recovery/phase-5b1/opportunities/operator-matches-1440.png) | [320](../../references/recovery/phase-5b1/opportunities/operator-matches-320.png) |
| Supplier empty state | [1440](../../references/recovery/phase-5b1/opportunities/supplier-empty-1440.png) | [320](../../references/recovery/phase-5b1/opportunities/supplier-empty-320.png) |
| Supplier opportunity list | [1440](../../references/recovery/phase-5b1/opportunities/supplier-list-1440.png) | [320](../../references/recovery/phase-5b1/opportunities/supplier-list-320.png) |
| Supplier authorized detail | [1440](../../references/recovery/phase-5b1/opportunities/supplier-detail-1440.png) | [320](../../references/recovery/phase-5b1/opportunities/supplier-detail-320.png) |

[All viewport captures](../../references/recovery/phase-5b1/opportunities/) · [Revocation](../../references/recovery/phase-5b1/opportunities/operator-revoked-320.png) · [Traveller before and after](../../references/recovery/phase-5b1/comparisons/customer-services-390.png) · [Supplier before and after](../../references/recovery/phase-5b1/comparisons/supplier-services-390.png)

Visual inspection checked label wrapping, hierarchy, active state, the projection card and the distinct business-wide scope. The captured states passed document overflow checks and axe WCAG 2.1 A and AA checks. Playwright exercised touch on the phone workspace, consent form and opportunity, and keyboard navigation and focus in the wizard and grant flow. Physical-device and assistive-technology checks remain open.
