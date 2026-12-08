# Phase 5B supplier portal

## Previously visible behavior

The existing overview showed organization verification, profile, coverage and team links. The opportunity page silently returned an empty list with isolated disclosure off. An eligible owner or administrator with a live grant could find the quotation composer from the opportunity detail. There was no dedicated quotation queue. The composer applied the live request deadline and re-evaluated category coverage, while the earlier supplier list used a narrower set of grant checks.

| Supplier task | Current entry and behavior |
|---|---|
| Open the workspace | Sign in, choose **Supplier workspace** in the account, then open an authorized organization. The sidebar identifies the organization and membership role, includes a workspace switcher, and condenses to a keyboard-operable disclosure on small screens. |
| Review activity | `/supplier/[id]` shows active and new opportunities, draft quotations, current submissions, offers expiring within 24 hours and recent changes. New opportunities are open grants without a started quotation. |
| Check business readiness | The overview shows business verification and commercial eligibility with next steps. `/supplier/[id]/business` shows business details and approved service coverage. Team settings, account security and help retain their existing destinations. |
| Find an opportunity | `/supplier/[id]/requests/customer` supports category, service and destination search, quotation status filters and pagination. Each authorized row shows quantity, travel window and expiry, with separate **View opportunity** and **Open quotation** links. |
| Manage quotations | `/supplier/[id]/quotations` shows current grants with drafts or submitted history, current offer status, deadline and price. An open revision draft can coexist with the previous submitted offer. Select **Edit draft** or **View quotation and history** to continue. |
| Create or revise an offer | The existing grant-specific composer shows requested service context beside the editor on desktop and above it on smaller screens. Price units cover the full offered service, such as one room for the whole stay. Draft, review and submission show saved state and the NPR breakdown. Demo editors can select traveller-visible terms. |

## Data access

No supplier schema or runtime grant changes were required. The queues select minimal quotation metadata from the active organization. They recheck the exact current submitted request, request deadline, current consent, live grant, approved application revision, business verification, commercial eligibility and the shared category and coverage evaluator. The detail route and composer use the same grant-specific authorization. Closed grants remove the row and its history from the merchant workspace. The stored versions retain the existing retention policy. Member roles retain access to their business and team screens. The feature gate keeps request and offer access closed in routine development.

## Design evidence

**Observed in public material.** Klook describes a merchant dashboard with distinct activity and booking tasks. Airbnb documents a day-to-day overview with separate calendar and listing tools. Booking.com's public training organizes rates and availability separately from finance. [Klook Merchant Portal](https://merchant.klook.com/introduction) · [Airbnb hosting tools](https://www.airbnb.com/resources/hosting-homes/a/exploring-your-hosting-tools-738) · [Booking.com Extranet training](https://www.youtube.com/watch?v=mM9xYQBOs9M)

**Inferred for Ghumioo.** The organization switcher, sidebar, count strip, operational lists and compact activity feed follow the approved authenticated workspace roles and Ghumioo's typography and colours. Authenticated competitor layouts and measurements were unavailable. The 21st catalog CLI was unavailable in the offline package cache. The portal reuses the project's existing controls and status colours. [Authenticated design contract](93_PHASE_5A2_AUTHENTICATED_DESIGN_CONTRACT.md) · [Design system](../DESIGN_SYSTEM.md)

## Verification

Focused ESLint and TypeScript checks passed. The existing quotation integration suite has added assertions for current submitted and draft statuses, withdrawal and expiry, closed grant removal, cross-tenant queue access, private responses and metadata minimization.

Standard Chromium sessions signed in through the local demo login and opened the supplier overview, opportunities, quotations and business profile. The four pages were captured and checked for axe violations and overflow at the five requested CSS viewports. The demo acceptance also exercised draft creation, saved review, revision, withdrawal and grant closure. Captures use the demo database and display its banner. [1440 × 900 overview](../../references/recovery/phase-5b-recovery/supplier/overview-1440.png)
