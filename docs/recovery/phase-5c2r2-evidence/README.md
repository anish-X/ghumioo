# Phase 5C.2R.2 browser evidence

The captures use the persistent Ghumioo demo on port 3105 and synthetic accounts and service requests. Desktop, tablet and phone states were collected from the routed, interactive flows.

| Surface | Desktop 1440 × 900 | Desktop 1280 × 800 | Tablet 768 × 1024 | Phone 390 × 844 | Phone 320 × 568 |
| --- | --- | --- | --- | --- | --- |
| Customer anonymous offer and saved preference | [1440](automatic-customer-offer-1440x900.png) | [1280](automatic-customer-offer-1280x800.png) | [768](automatic-customer-offer-768x1024.png) | [390](automatic-customer-offer-390x844.png) | [320](automatic-customer-offer-320x568.png) |
| Authorized operator’s filtered queue | [1440](automatic-staff-queue-1440x900.png) | [1280](automatic-staff-queue-1280x800.png) | [768](automatic-staff-queue-768x1024.png) | [390](automatic-staff-queue-390x844.png) | [320](automatic-staff-queue-320x568.png) |
| Held internal Transport quotation and decision history | [1440](automatic-internal-held-1440x900.png) | [1280](automatic-internal-held-1280x800.png) | [768](automatic-internal-held-768x1024.png) | [390](automatic-internal-held-390x844.png) | [320](automatic-internal-held-320x568.png) |
| Supplier’s current Bus Rentals quotation history | [1440](automatic-supplier-history-1440x900.png) | [1280](automatic-supplier-history-1280x800.png) | [768](automatic-supplier-history-768x1024.png) | [390](automatic-supplier-history-390x844.png) | [320](automatic-supplier-history-320x568.png) |

[Owner walkthrough](../145_PHASE_5C2R2_OWNER_TESTING.md) · [Implementation and verification](../144_PHASE_5C2R2_COMPLETION_REPORT.md)

Every capture passed WCAG 2 and 2.1 A/AA axe checks and the horizontal overflow assertion. Visual inspection confirmed readable queue filters and status at phone width, single-column offer terms on phones, and separate service and pricing columns on desktop. The customer screenshot shows the opaque offer reference and saved preference. Supplier identity and the held description appear only in the synthetic authorized views.
