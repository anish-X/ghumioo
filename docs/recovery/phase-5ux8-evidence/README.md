# Phase 5UX.8 owner visual review

These captures show the persistent synthetic demo running with a production Next.js build. Use the same synthetic credentials with the [production preview sign-in](http://127.0.0.1:3106/login). Sign in to each role in a separate browser profile. The selected records stay in the existing demo database.

| Screen | Final desktop and phone | Open in the preview |
|---|---|---|
| Supplier dashboard | [Desktop](after-supplier-1440x900.png) · [Phone](after-supplier-390x844.png) | **transport → My profile → Supplier workspaces → Demo Valley Transfers** [Workspace](http://127.0.0.1:3106/supplier/adad09d4-388e-4d10-a047-a6b3086782cb) |
| Administration dashboard | [Desktop](after-operations-1440x900.png) · [Phone](after-operations-390x844.png) | **operator → My profile → Platform operations** or [operations overview](http://127.0.0.1:3106/operations/foundation) |
| Supplier opportunity management | [Desktop](after-opportunities-1440x900.png) · [Phone](after-opportunities-390x844.png) | **transport → Demo Valley Transfers → Opportunities**. On a phone, open **Filters** when needed. [Opportunities](http://127.0.0.1:3106/supplier/adad09d4-388e-4d10-a047-a6b3086782cb/requests/customer) |
| Staff matching | [Desktop](after-staff-matching-1440x900.png) · [Phone](after-staff-matching-390x844.png) | **operator → Platform operations → Geographic matching** or [match queue](http://127.0.0.1:3106/operations/foundation/geographic-matching) |
| Staff travel requests | [Desktop](after-staff-requests-1440x900.png) · [Phone](after-staff-requests-390x844.png) | **operator → Platform operations → Travel requests** or [request queue](http://127.0.0.1:3106/operations/foundation/travel-requests) |
| Quotation management | [Staff desktop](after-staff-quotes-1440x900.png) · [Staff phone](after-staff-quotes-390x844.png) · [Supplier desktop](after-supplier-quotes-1440x900.png) | **operator → Quotation management** or [staff quotation queue](http://127.0.0.1:3106/operations/foundation/quotations). As **transport**, open **Demo Valley Transfers → Quotations**. [Supplier quotations](http://127.0.0.1:3106/supplier/adad09d4-388e-4d10-a047-a6b3086782cb/quotations) |
| Quotation composer | [Desktop](after-composer-draft-1440x900.png) · [Phone](after-composer-draft-390x844.png) | **transport → Demo Valley Transfers → Quotations → Draft → Edit draft** [Editable draft](http://127.0.0.1:3106/supplier/adad09d4-388e-4d10-a047-a6b3086782cb/requests/customer/585c8a10-98fb-471e-98df-7b16ab7b4f06/quotation) |
| Supplier notifications | [Desktop](after-notifications-1440x900.png) · [Phone](after-notifications-390x844.png) | **transport → Demo Valley Transfers → Notifications** [Notifications](http://127.0.0.1:3106/supplier/adad09d4-388e-4d10-a047-a6b3086782cb/notifications) |
| Travel request wizard | [Desktop](after-wizard-1440x900.png) · [Phone](after-wizard-390x844.png) | **traveller → My profile → Continue travel draft** or **Start a new travel request → Create private draft** [Synthetic traveller draft](http://127.0.0.1:3106/account/travel-requests/0f71c3b7-cd6e-44a9-a21a-c2fdf03d0ad0/edit) |
| Customer request dashboard | [Desktop](after-request-1440x900.png) · [Phone](after-request-390x844.png) | **traveller → My travel requests → Pokhara request with Hotels & Stays, Transport, Bus Rentals and Tours & Experiences** [Pokhara request](http://127.0.0.1:3106/account/travel-requests/a7d9da60-c214-4bec-802c-b2a688e2febe) |
| Anonymous offer comparison | [Desktop](after-comparison-1440x900.png) · [Phone](after-comparison-390x844.png) | Open the same request as **traveller**, then **Compare offers**. [Comparison](http://127.0.0.1:3106/account/travel-requests/a7d9da60-c214-4bec-802c-b2a688e2febe/quotations) |
| Offer detail | [Desktop](after-offer-1440x900.png) · [Phone](after-offer-390x844.png) | From **Compare offers**, open **View offer** under Transport. [Transport offer version 1](http://127.0.0.1:3106/account/travel-requests/a7d9da60-c214-4bec-802c-b2a688e2febe/quotations/3a7456dd-a189-4bc6-9278-cf77442e5649/1) |
| Supplier availability dashboard | [Desktop](after-availability-supplier-pending-1440x900.png) · [Phone](after-availability-supplier-pending-390x844.png) | **experiences → Demo Pokhara Guides → Review availability requests** when a confirmation is pending. [Guide workspace](http://127.0.0.1:3106/supplier/95bb0a1d-4f15-48a8-9506-b096572675e8) |
| Availability confirmation | [Traveller desktop](after-availability-awaiting-1440x900.png) · [Traveller phone](after-availability-awaiting-390x844.png) · [Supplier desktop](after-availability-supplier-1440x900.png) · [Supplier phone](after-availability-supplier-390x844.png) | As **traveller**, choose a flexible tour and request confirmation for future dates. As **experiences**, open **Demo Pokhara Guides → Notifications → Availability requests → Review availability request**. The captured request later advanced to acceptance. [Traveller review](http://127.0.0.1:3106/account/travel-requests/fbc33ae3-7c07-4b75-aa59-ce9782796521/review) · [Supplier quotation](http://127.0.0.1:3106/supplier/95bb0a1d-4f15-48a8-9506-b096572675e8/requests/customer/e038113d-cad1-4bf8-8846-0c17a95c9476/quotation) |
| Exact terms review | [Desktop](after-trip-review-1440x900.png) · [Phone](after-trip-review-390x844.png) | Open the four-service request as **traveller** and choose **Review your trip**. The example shows a partial total for two accepted services. [Trip review](http://127.0.0.1:3106/account/travel-requests/a7d9da60-c214-4bec-802c-b2a688e2febe/review) |
| Staff acceptance oversight | [Desktop](after-staff-acceptance-1440x900.png) · [Phone](after-staff-acceptance-390x844.png) | **operator → Quotation management → Offer selection oversight** or [oversight queue](http://127.0.0.1:3106/operations/foundation/acceptance) |

## Production before and after

| Change | Baseline | Final |
|---|---|---|
| Compare offers on a phone | [Before](before-comparison-390x844.png) | [After](after-comparison-390x844.png) |
| Request next action after sharing | [Before](before-request-1440x900.png) | [After](after-request-1440x900.png) |
| Offer price on a phone | [Before](before-offer-390x844.png) | [After](after-offer-390x844.png) |
| Supplier queue on a phone | [Before](before-opportunities-390x844.png) | [After](after-opportunities-390x844.png) |
| Staff workspace header | [Before](before-operations-390x844.png) | [After](after-operations-390x844.png) |
| Staff quotation filters | [Before](before-staff-quotes-390x844.png) | [After](after-staff-quotes-390x844.png) |
| Staff request row labels | [Before](before-staff-requests-390x844.png) | [After](after-staff-requests-390x844.png) |

## Supplier switcher follow-up

Demo Lakeside Hotel remains readable at narrow widths. The workspace link sits beneath the name on narrow screens and in the desktop rail. It sits alongside the name across the wider tablet header. Sign in as **hotel-lakeside** to open the captured workspace. [Open Demo Lakeside Hotel](http://127.0.0.1:3106/supplier/6459ff5d-b81f-426a-b125-3c768edcd4c4)

| Viewport width | Before | After |
|---|---|---|
| 224 px stress check | [Before](switcher-before-224.png) | [After](switcher-after-224.png) |
| 320 px phone | [Before](switcher-before-320.png) | [After](switcher-after-320.png) |

[768 px tablet](switcher-after-768.png) · [1440 px desktop](switcher-after-1440.png)

Confirmations and empty states reflect the exact time the screenshot was taken. The offer timeline and prices come from authorized persisted synthetic records.

[Performance and verification](../163_PHASE_5UX8_POLISH_AND_PERFORMANCE.md) · [Owner walkthrough](../162_PHASE_5UX_OWNER_TESTING.md)

## Additional responsive captures

| Screen | 1920 × 1080 | 1280 × 800 | 1024 × 768 | 768 × 1024 | 320 × 568 |
|---|---|---|---|---|---|
| Supplier dashboard | [1920 × 1080](after-supplier-1920x1080.png) | [1280 × 800](after-supplier-1280x800.png) | [1024 × 768](after-supplier-1024x768.png) | [768 × 1024](after-supplier-768x1024.png) | [320 × 568](after-supplier-320x568.png) |
| Opportunities | [1920 × 1080](after-opportunities-1920x1080.png) | [1280 × 800](after-opportunities-1280x800.png) | [1024 × 768](after-opportunities-1024x768.png) | [768 × 1024](after-opportunities-768x1024.png) | [320 × 568](after-opportunities-320x568.png) |
| Operations | [1920 × 1080](after-operations-1920x1080.png) | [1280 × 800](after-operations-1280x800.png) | [1024 × 768](after-operations-1024x768.png) | [768 × 1024](after-operations-768x1024.png) | [320 × 568](after-operations-320x568.png) |
| Compare offers | [1920 × 1080](after-comparison-1920x1080.png) | [1280 × 800](after-comparison-1280x800.png) | [1024 × 768](after-comparison-1024x768.png) | [768 × 1024](after-comparison-768x1024.png) | [320 × 568](after-comparison-320x568.png) |
| Review your trip | [1920 × 1080](after-trip-review-1920x1080.png) | [1280 × 800](after-trip-review-1280x800.png) | [1024 × 768](after-trip-review-1024x768.png) | [768 × 1024](after-trip-review-768x1024.png) | [320 × 568](after-trip-review-320x568.png) |
