# Phase 5C.2R browser evidence

Chromium captured the authenticated synthetic demo on 7 December 2026, Nepal time. Every screen used a fresh browser context at the indicated CSS viewport. Tablet and phone contexts used touch emulation. The capture checks passed for horizontal overflow and WCAG 2.0/2.1 A and AA axe rules.

| Screen | 1440 × 900 | 1280 × 800 | 768 × 1024 | 390 × 844 | 320 × 568 |
|---|---|---|---|---|---|
| Customer matching progress | [PNG](geographic-customer-progress-1440x900.png) | [PNG](geographic-customer-progress-1280x800.png) | [PNG](geographic-customer-progress-768x1024.png) | [PNG](geographic-customer-progress-390x844.png) | [PNG](geographic-customer-progress-320x568.png) |
| Supplier branches and coverage | [PNG](geographic-supplier-locations-1440x900.png) | [PNG](geographic-supplier-locations-1280x800.png) | [PNG](geographic-supplier-locations-768x1024.png) | [PNG](geographic-supplier-locations-390x844.png) | [PNG](geographic-supplier-locations-320x568.png) |
| Supplier inbox and preferences | [PNG](geographic-supplier-inbox-1440x900.png) | [PNG](geographic-supplier-inbox-1280x800.png) | [PNG](geographic-supplier-inbox-768x1024.png) | [PNG](geographic-supplier-inbox-390x844.png) | [PNG](geographic-supplier-inbox-320x568.png) |
| Anonymous Transport comparison | [PNG](geographic-customer-offer-1440x900.png) | [PNG](geographic-customer-offer-1280x800.png) | [PNG](geographic-customer-offer-768x1024.png) | [PNG](geographic-customer-offer-390x844.png) | [PNG](geographic-customer-offer-320x568.png) |
| Restricted geographic diagnostics | [PNG](geographic-operations-1440x900.png) | [PNG](geographic-operations-1280x800.png) | [PNG](geographic-operations-768x1024.png) | [PNG](geographic-operations-390x844.png) | [PNG](geographic-operations-320x568.png) |

Visual review checked the existing authenticated layout and marketplace header against the Phase 5C.1R fixture baseline. The mobile workspace keeps its section disclosure above the content, status rows stack, and branch and inbox actions remain legible. The 320 px account header uses the same accessible search route as the narrow-marketplace search icon. Browsers used keyboard selection in the request wizard, keyboard opening of a published offer and touch navigation in the supplier workspace. [Phase 5C.1R visual baseline](../phase-5c1r-evidence/README.md)

The demo checked HTML and RSC responses for the supplier inbox, branch list, opportunity and anonymous comparison, verified private no-store responses, inspected the preference action response and local mailbox content and confirmed cross-tenant and stale-link denials. The screenshots contain only synthetic fixture values. [Owner walkthrough](../139_PHASE_5C2R_DEMO_OWNER_TESTING.md) · [Implementation report](../138_PHASE_5C2R_IMPLEMENTATION_REPORT.md)
