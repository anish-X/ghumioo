# Phase 5C.2R.4 implementation and verification

The default isolated demo implements automatic anonymous quotation publication for Hotels & Stays, Transport, Bus Rentals and Tours & Experiences. The four categories share the existing request, matching, notification, supplier submission, immutable version and authorized oversight systems. The customer follows one four-step request wizard and compares current anonymous offers separately by service. Shortlisting remains private and non-binding.

## Repository and compatibility

The migration audit found 019 as the last applied schema change and no published rental quotation policy. The rental proposal was superseded. All 14 category routes, catalogue discovery and the independent agency scope were retained. Existing checkout readiness stays as documented by category.

Migration 020 adds the tour policy and stored arithmetic, validates new consumer scope in PostgreSQL, suppresses unfinished excluded matching jobs and prevents further excluded delivery. It preserves existing requests and related records. Historical excluded quotations can be read through the restricted staff archive. New request revisions, grants and notifications require one of the four eligible categories. An existing mixed request can still use its eligible services. There is no legacy automatic-publication backfill.

The protected PostgreSQL copy was migrated and compared before upgrading the running demo. The 25 fingerprints for retained account, organization, request, consent, opportunity, quotation, preference, decision and notification data matched after accounting for intended workflow status changes. Credential and settings fingerprints matched. The persistent demo upgrade verified the same invariants and reported 20 applied migrations. The demo contains a preserved excluded-category request and no excluded quotation rows or unfinished matching jobs. The historical quotation page therefore has an empty state in these fixtures.

## Authorization evidence

- The browser wizard and direct entry use the centralized category registry. Draft, submission, replacement, consent, matching, notification, grant and quotation code applies the registry again on the server.
- PostgreSQL integration tests independently enforce the policy for direct writes and server calls. Geographic matching and publishing recheck exact scope and live consent. Customer comparison queries accept current authorized anonymous snapshots.
- The tour projection uses the verified coarse meeting locality, controlled terms and exact price arithmetic. An unsafe or materially unrepresentable new version stays internal and supersedes the prior customer-visible version.
- Supplier actions are scoped to their own active organization and opportunity. Administrative access requires explicit internal read access and has separate exception and suspension capabilities. The read-only archive cannot release excluded records. Generic platform access gives no internal quotation permission.

The browser checks inspected protected HTML and RSC, native server-action responses, current offer URLs and forbidden links. The customer responses and preference changes used `Cache-Control: no-store`. The checked application logs contained none of the scanned fixture credentials, protected request or source references, or held identifying terms.

## Checks

| Check | Result |
| --- | --- |
| ESLint and TypeScript | Passed |
| Production Webpack build | Passed |
| Unit tests | 198 passed |
| PostgreSQL integration and runtime privileges | 60 passed |
| Storefront Chromium | 146 passed |
| Foundation Chromium | 17 passed. |
| Persistent demo single-service | Hotel-only, Transport, Bus Rentals and local Tours & Experiences passed |
| Excluded categories | The browser rejected all ten altered save payloads. The canonical deep link discarded an excluded preselection and a subsequent valid save succeeded. |
| Entry points | All four category banners opened the expected preselected wizard. Homepage rendered the four eligible entry cards. |
| Combined request | Passed. Pokhara stay and tour, Kathmandu pickup and boarding, scoped notifications, four automatic anonymous publications and four independently saved preferences. The hotel and tour accounts could not open each other’s opportunity. |
| Tour revision and held exception | Passed. Group price plus a per-person charge totaled NPR 4,300. An improved version invalidated the earlier detail. The identifying version stayed in staff management and the customer dashboard showed that the prior offer was unavailable. |
| App and PostgreSQL restart | Passed. The database process changed. The traveller reopened all four offers and retained the four preferences. On touch, the tour preference was removed and restored through the native server action. Staff reopened the same held tour version. |
| Responsive and accessibility | 70 captures across 14 states and five viewports. All captured states had zero axe WCAG A/AA violations and no horizontal document overflow. |

Browser review used the existing marketplace layout, typography and task controls. Public quotation entry stays adjacent to the catalogue experience. The wizard and comparison stack on phones and use the existing focus behavior. Staff management retains the compact operations layout. The walkthrough drove the app through ordinary roles and launch routes, including recovery through a replacement draft.

The demo verifies the four-category workflow with synthetic suppliers, local SMTP and simulated SMS. The default options do not activate external delivery. One itinerary date window and party count currently cover the combined request. Separately approved terms are still required for exact-offer acceptance, advance and full payment, refunds, independent verification and contact disclosure.

[Category and Tours contract](150_CONSUMER_QUOTATION_SCOPE_AND_TOURS.md) · [UX and next checkpoint](151_CONSUMER_QUOTATION_EXPERIENCE.md) · [Owner walkthrough](153_PHASE_5C2R4_OWNER_TESTING.md) · [Screenshots](phase-5c2r4-evidence/README.md)
