# Phase 5C.0R managed travel bidding wireframes

[Open the responsive board](index.html). Open this file in a browser from the repository checkout so the approved Ghumioo brand asset and local fonts resolve. The board uses fictional sample data, hash navigation and native form validation. Submissions switch to predefined screens. The prototype has no application, database, messaging, authorization, payment or booking integration.

The sample request starts in Kathmandu and includes transport and a stay in Pokhara. The stay uses a proposed destination anchor that requires owner approval. Paying for that stay illustrates disclosure limited to one deal and service line, with transport still locked. Deal references are scoped to each audience. The example customer and supplier amounts happen to be equal. The illustrative integer NPR amounts carry no fee or pricing-policy assumption.

## Review by role

| Role | Workflow | Wireframes |
| --- | --- | --- |
| Customer | Trip planning and matching | [Starting location and destinations](index.html#customer-start), [add another stop](index.html#customer-add-stop), [submission and matching consent](index.html#customer-submit), [supplier responses](index.html#customer-status), [no eligible match](index.html#customer-no-match) |
| Customer | Anonymous offers | [Comparison](index.html#customer-compare), [offer details](index.html#customer-detail), [private preference](index.html#customer-preference), [negotiation request](index.html#customer-negotiate), [Ghumioo conversation](index.html#customer-messages), [revised offer and request for finalization](index.html#customer-revised) |
| Customer | Deal and fulfilment details | [Supplier reconfirmation pending](index.html#customer-finalizing), [exact final terms and agreement](index.html#customer-final-review), [payment pending and identity locked](index.html#customer-payment), [authorized fulfilment details](index.html#customer-disclosed) |
| Supplier | Coverage and opportunities | [Service coverage](index.html#supplier-coverage), [change review](index.html#supplier-coverage-review), [notification preview](index.html#supplier-notification), [opportunity inbox](index.html#supplier-inbox), [anonymized requirements](index.html#supplier-request) |
| Supplier | Bids and communication | [Bid composer](index.html#supplier-bid), [submission status](index.html#supplier-bid-sent), [bid revision](index.html#supplier-revision), [revision status](index.html#supplier-revised), [Ghumioo conversation](index.html#supplier-messages), [negotiation response](index.html#supplier-negotiate) |
| Supplier | Reconfirmation and details | [Exact-terms reconfirmation](index.html#supplier-reconfirm), [deal status](index.html#supplier-deal), [payment and identity lock](index.html#supplier-payment), [authorized customer details](index.html#supplier-disclosed) |
| Travel operations | Assigned work | [Dashboard](index.html#ops-dashboard), [request management](index.html#ops-request), [geographic matching and notifications](index.html#ops-matching), [internal bid comparison](index.html#ops-bids) |
| Travel operations | Separate work channels | [Customer communication](index.html#ops-customer), [supplier communication](index.html#ops-supplier), [internal notes and assignment](index.html#ops-notes), [negotiation management](index.html#ops-negotiate) |
| Travel operations | Offer, deal and oversight | [Offer publication and revision](index.html#ops-publish), [deal finalization](index.html#ops-finalize), [payment and disclosure status](index.html#ops-disclosure), [authorized disclosure](index.html#ops-verified), [restricted audit](index.html#ops-audit) |

## Representative screenshots

Captured 6 December 2026, Nepal time, at CSS viewport sizes below. Tablet and phone use Chromium touch emulation at device pixel ratio 1. Screenshots show complete documents, so their heights may exceed the viewport.

| Screen | Desktop · 1440 × 900 | Tablet · 768 × 1024 | Phone · 390 × 844 |
| --- | --- | --- | --- |
| Customer starting location and destinations | [Desktop](screenshots/customer-start-1440x900.webp) | [Tablet](screenshots/customer-start-768x1024.webp) | [Phone](screenshots/customer-start-390x844.webp) |
| Anonymous offer comparison | [Desktop](screenshots/customer-compare-1440x900.webp) | [Tablet](screenshots/customer-compare-768x1024.webp) | [Phone](screenshots/customer-compare-390x844.webp) |
| Customer final terms | [Desktop](screenshots/customer-final-review-1440x900.webp) | [Tablet](screenshots/customer-final-review-768x1024.webp) | [Phone](screenshots/customer-final-review-390x844.webp) |
| Supplier opportunity inbox | [Desktop](screenshots/supplier-inbox-1440x900.webp) | [Tablet](screenshots/supplier-inbox-768x1024.webp) | [Phone](screenshots/supplier-inbox-390x844.webp) |
| Supplier communication with Ghumioo | [Desktop](screenshots/supplier-messages-1440x900.webp) | [Tablet](screenshots/supplier-messages-768x1024.webp) | [Phone](screenshots/supplier-messages-390x844.webp) |
| Supplier reconfirmation | [Desktop](screenshots/supplier-reconfirm-1440x900.webp) | [Tablet](screenshots/supplier-reconfirm-768x1024.webp) | [Phone](screenshots/supplier-reconfirm-390x844.webp) |
| Assigned Travel Operations dashboard | [Desktop](screenshots/ops-dashboard-1440x900.webp) | [Tablet](screenshots/ops-dashboard-768x1024.webp) | [Phone](screenshots/ops-dashboard-390x844.webp) |
| Operations matching scope | [Desktop](screenshots/ops-matching-1440x900.webp) | [Tablet](screenshots/ops-matching-768x1024.webp) | [Phone](screenshots/ops-matching-390x844.webp) |
| Operations payment and disclosure status | [Desktop](screenshots/ops-disclosure-1440x900.webp) | [Tablet](screenshots/ops-disclosure-768x1024.webp) | [Phone](screenshots/ops-disclosure-390x844.webp) |

Additional phone captures show [customer identity lock](screenshots/customer-payment-390x844.webp), [customer disclosure](screenshots/customer-disclosed-390x844.webp), [supplier identity lock](screenshots/supplier-payment-390x844.webp), [supplier disclosure](screenshots/supplier-disclosed-390x844.webp) and [operations negotiation](screenshots/ops-negotiate-390x844.webp).

The [1280 × 800 operations dashboard](screenshots/ops-dashboard-1280x800.webp) and [320 × 568 offer comparison](screenshots/customer-compare-320x568.webp) cover the two additional review widths.

## Visual basis and decisions

The private-workflow baseline uses Phase 5B.4 customer request and supplier responses as local same-role references where available. The board preserves the white background, orange primary actions, blue keyboard focus, Navy ink, Geist and the local Devanagari fallback. The phone uses a role row, a labelled screen disclosure and single-column state reviews. Private offer comparisons use service attributes in place of imagery and branding that could identify a supplier. Dedicated Travel Operations, service-level matching status, separate work channels and scoped disclosure views are proposed layouts. Their same-role Klook visual and interaction evidence is unavailable for this checkpoint. [Ghumioo design system](../../DESIGN_SYSTEM.md) · [Prior private workflow captures](../../../references/recovery/phase-5b4/)

## Verification

- Playwright 1.65.1 with Chromium 159.0.8154.6 rendered all 50 screens at 1440 × 900, 1280 × 800, 768 × 1024, 390 × 844 and 320 × 568 for 250 screen-and-viewport checks. Each check confirmed the current screen and role, one page heading, local branding and Geist, labelled fields, valid destination fragments, 44 px journey and action targets, and no page-width overflow. The 768, 390 and 320 px checks used touch emulation.
- Keyboard checks covered skipping to content, focus after navigation, a missing required location, explicit consent and submission to the sample status screen. Touch checks covered the screen-picker disclosure and focus recovery, private selection, customer negotiation and final agreement, supplier negotiation and reconfirmation, and navigation between the separately rendered operations channels and audit view. No live messages or payments were made.
- Interaction checks verified that visible payment-pending screens omit sample contact details, the sample stay disclosure leaves transport locked, and each conversation uses its own audience and content. These are prototype presentation checks. Server authorization, actual payment verification, screen-reader behavior and physical-device behavior require later milestones.
- Axe found the sample-data label outside a landmark in the first scan. The label now sits inside the site header. A fresh run reported zero violations across 27 scans of nine representative screens at desktop, tablet and phone sizes, using WCAG 2.0 and 2.1 A/AA and best-practice rules.
- Browser verification served allowlisted checkout files through Playwright interception and observed no external requests, POSTs or browser errors. The entry point also loaded successfully directly from the checkout with Geist available. Inspected representative captures alongside the prior private-workflow screenshots. Node syntax and targeted ESLint checks passed for the wireframe script.
