# Phase 5UX.8 final polish and production performance

The review uses the persistent synthetic demo and the approved workspace, storefront and acceptance designs. The loopback production preview uses a separate port, build directory and session cookie. This checkpoint preserves existing commercial scope and data. Payment development remains paused for owner review. [Phase 5UX verification](161_PHASE_5UX_VERIFICATION.md) · [Visual review](phase-5ux8-evidence/README.md)

## Product critique and changes

| Surface | Observed in the production baseline | Refinement |
|---|---|---|
| Customer comparison | At 390 px the empty shortlist showed an estimate of zero, a budget and a blank difference ahead of the offers. Shortlisting competed visually with inspecting an offer. | Compact empty state, earlier offer cards and one primary action per card. Actual shortlist totals and budget differences remain available after saving an offer. |
| Travel request | The granted consent panel came before the next step even when current offers were ready. | Consent leads while action is required. After consent, comparison and trip review take priority. The previous consent record and withdrawal action remain available below progress. |
| Offer detail | The first phone viewport emphasized metadata and the service description. The exact price required scrolling through those details. | Place the price breakdown first on the narrow traveller offer page. Keep wide service-and-price columns. Retain exact version, pricing units, terms and validity. |
| Supplier workspace | On a phone, the complete filter form occupied most of the opportunity viewport. The dashboard displayed a full availability panel when the inbox had nothing to confirm. | A touch-sized filter disclosure leaves results visible by default. The dashboard places actual availability requests ahead of counts when action is required. |
| Operations | The compact header wrapped at 390 px. Geographic matching appeared twice in the overview. Mobile quotation filtering pushed the queue down, and long IDs compressed request titles in the table. | Keep a single phone account row, one geographic queue action, an on-demand quotation filter disclosure, and readable request references with the exact link and accessible ID. |
| Storefront, wizard, quotation editing and acceptance | The existing photo hierarchy, wizard progress, scoped draft and exact acceptance layouts had sensible entry points. | Preserve their existing interaction and brand roles. Verify them against current persisted records and fresh workflows. |

Public Klook Attractions gives inventory a clear place in the hierarchy. Airbnb's public comparison guide groups comparable terms by listing. Shopify's administrator guide shows explicit task sections and organization switching. Linear's documentation explains URL-addressable queue filters. Those patterns inform earlier prices, stable queues and explicit scope in Ghumioo. The review used public product pages and documentation. [Klook Attractions](https://www.klook.com/attractions/) · [Airbnb comparison](https://www.airbnb.com/help/article/4274) · [Shopify admin](https://help.shopify.com/en/manual/shopify-admin/shopify-admin-overview) · [Linear filters](https://linear.app/docs/filters)

## Safe production preview

1. Keep the normal persistent demo running on `http://127.0.0.1:3105` for its existing worker and mailbox.
2. Run `pnpm demo:build-preview` then `pnpm demo:preview` from the repository. [Open the production preview](http://127.0.0.1:3106/login)
3. Sign in with the same synthetic profiles from `pnpm demo:credentials` in a private terminal.

The launcher fixes the origin and binding to loopback and uses the unchanged synthetic database and runtime role. Production preview requires both explicit demo flags, the exact preview origin, and the existing loopback mail configuration. The guard rejects regular development and fixture test databases. The run keeps its own Next build directory and preview cookie and uses the existing demo workers. Benchmark-only timing instrumentation stays outside application runtime and records durations and counts. No schema migration or reseeding is needed for the preview.

## PostgreSQL optimization

The baseline supplier dashboard, opportunity queue, and notification inbox issued 91, 79, and 247 PostgreSQL calls per document respectively. The opportunity queue loaded each request's scope and service lines serially after its grant query. The inbox independently walked each notice through the detailed quotation authorization path.

The queue now reads the exact service-line projection inputs in the same statement that checks the current request revision, grant, caller membership, approved application, active consent and geographic provenance. The same projection parser still validates the stored supplier-safe values. The inbox intersects the actor's own notice IDs with this bounded read projection. Opening or mutating a quotation retains its independent live authorization, detailed locks and validation. Results stay private and uncached across requests.

## Production measurements

Measured on the loopback preview with Chromium at 1440 × 900 and the same persisted synthetic records. Each value is the median of three cold and three subsequent warm navigations per route and build. Cold clears the browser HTTP cache. Warm reuses the same browser context and connection. The process and PostgreSQL stayed online throughout each sample. Initial paints and layout shifts were observed through 550 ms after load. These are local page-load measurements for owner review. Network, hardware, geography and data volume will differ in public deployment.

| Route | TTFB before → after, cold / warm (ms) | FCP before → after, cold / warm (ms) | LCP before → after, cold / warm (ms) | Cold JS before → after (kB) |
|---|---:|---:|---:|---:|
| Storefront | 9 → 9 / 5 → 5 | 124 → 116 / 144 → 140 | 160 → 116 / 144 → 140 | 342 → 342 |
| Travel request | 78 → 77 / 71 → 75 | 148 → 152 / 172 → 156 | 148 → 152 / 172 → 156 | 363 → 363 |
| Offer comparison | 58 → 58 / 59 → 53 | 140 → 132 / 152 → 152 | 140 → 132 / 152 → 152 | 364 → 364 |
| Trip review | 58 → 91 / 66 → 62 | 128 → 188 / 164 → 156 | 128 → 188 / 164 → 156 | 364 → 364 |
| Supplier dashboard | 133 → 99 / 132 → 72 | 200 → 156 / 220 → 156 | 200 → 156 / 220 → 156 | 320 → 321 |
| Supplier opportunities | 123 → 71 / 115 → 66 | 208 → 160 / 220 → 176 | 208 → 160 / 220 → 176 | 320 → 321 |
| Supplier notifications | 319 → 69 / 313 → 73 | 392 → 136 / 408 → 188 | 392 → 136 / 408 → 188 | 323 → 323 |
| Operations overview | 31 → 36 / 31 → 30 | 96 → 108 / 104 → 92 | 96 → 108 / 104 → 92 | 287 → 286 |

The median startup CLS was 0 on all eight routes. The median warm transfer of Next.js JavaScript assets was 0 kB and the cold routes fetched 17–31 script resources in the final build. A separate final-build Chromium sample used three fresh pages for each measured route. Median script execution was 84 ms on the supplier dashboard, 78 ms on opportunities, 94 ms on notifications, 79 ms on operations, 102 ms on comparison and 108 ms on trip review. Main-thread task time for those samples ranged from 211 to 276 ms by route median. This CPU sample includes startup and excludes ongoing interaction. The prior development transfer figures of 4.7–7.7 MB came from a different build mode. The route transfer and query traces pointed to database calls as the measurable supplier bottleneck. The phone filter disclosure added about 0.8 kB on the two supplier entry routes. The trip review cold sample was slower with the same script and query counts. Three cold samples give limited confidence in that change.

| Document | PostgreSQL statements before → after | PostgreSQL summed duration before → after (ms) | Session statements and summed duration before → after |
|---|---:|---:|---|
| Supplier dashboard | 91 → 25 | 130 → 80 | 7, 4.6 ms → 7, 5.5 ms |
| Supplier opportunities | 79 → 13 | 108 → 50 | 4, 2.5 ms → 4, 3.0 ms |
| Supplier notifications | 247 → 20 | 313 → 102 | 6, 3.6 ms → 6, 4.2 ms |
| Operations overview | 23 → 23 | 29 → 29 | 4, 2.6 ms → 4, 2.7 ms |
| Travel request | 40 → 40 | 119 → 117 | 8, 6.7 ms → 8, 6.1 ms |
| Offer comparison | 12 → 12 | 38 → 34 | 3, 2.2 ms → 3, 2.0 ms |
| Trip review | 12 → 12 | 38 → 41 | 3, 3.7 ms → 3, 2.0 ms |

Query durations are the sum of timings at the PostgreSQL client across all six documents per route, reported as medians. Parallel statements can sum to more than elapsed request time. The session column covers SQL that reads or joins the session table. It includes live session verification and omits framework CPU and authorization work embedded in business queries. The supplier profile, organization and capability checks remain part of the authorized read path. Private document responses returned `private, no-store`.

The final build's standalone account session endpoint took a median 4.7 ms of server time for signed-out requests and 13.1 ms for signed-in requests, across six sequential requests per state. Signed-in requests used five SQL statements, two of which read or joined the session table. The signed-out requests used zero SQL statements. Browser fetch elapsed time was 16.4 ms and 15.6 ms respectively. Both responses carried `private, no-store`.

## Portal and browser verification

| Portal entry from My profile | Median click to visible destination, before → after (ms) |
|---|---|
| Supplier workspaces | Cold 146 → 137 · warm 180 → 123 |
| Platform operations | Cold 220 → 178 · warm 207 → 167 |

Each of the 12 measured transitions in each build requested one destination document, with zero cross-portal requests. The three production-preview navigation tests held the requested document, checked immediate feedback and issued two repeat activations while it was pending. They checked one main landmark before and after navigation, keyboard or touch entry, reload, deep-link isolation and browser history. A same-profile sign-out affected a second tab on its protected reload. A separate traveller context retained its own session. Expiring the browser cookie simulated an expired client session and redirected a protected entry to sign-in. The preview supplier exchanged the business context for the workspace picker and reopened it. The isolated foundation suite exercises the two-organization case. The original simultaneous-rendering report remains unreproduced.

At 390 px, additional portal entries used Chromium throttling with 300 ms of latency, 128 KiB/s download and 96 KiB/s upload. The supplier picker became visible in 477 ms and operations in 490 ms after touch, each with one destination document. Seven repeated taps per phone filter measured a median 31 ms from the click event through the expanded-state update and the next paint opportunity. This is a local control measurement.

The production browser walkthrough created a fresh tour, submitted requirements, granted matching consent, and submitted and automatically published an eligible supplier quotation. Saving a private shortlist left the service choice independent. The supplier followed the pending action from the dashboard to the inbox and confirmed proposed dates. The traveller accepted the exact NPR 5,100.00 terms and staff could read the decision through oversight. An unrelated traveller could open neither the private review nor the supplier or staff records. A separate four-service production walkthrough verified independent schedules and party sizes, competing hotel choices, concurrent acceptance of the same exact hotel version and a partial total for two accepted services. Existing staff screens continued to expose internal versions and exception controls only in the authorized workspace.

The responsive sweep captured 61 route and viewport pairs, including every primary interface at 1440 × 900 and 390 × 844. The supplier dashboard, opportunities, operations, comparison and trip review also ran at 1920 × 1080, 1280 × 800, 1024 × 768, 768 × 1024 and 320 × 568. All 36 desktop and phone axe scans returned zero violations with the selected WCAG A and AA tags. No swept screen had horizontal document overflow. Additional browser checks covered a touch-opened supplier filter, keyboard focus order in staff filters, a long Nepali supplier search, empty results, invalid staff reference recovery and valid reference filtering. The browser evidence uses Chromium and simulated touch. [Screens and owner routes](phase-5ux8-evidence/README.md)

The regular and preview production builds, TypeScript and ESLint passed. The regression run passed 208 unit cases, 60 PostgreSQL cases, 146 storefront Chromium cases and 17 foundation Chromium cases. The first foundation run found a conflict between the preview and the supplier-onboarding test server on port 3106. The isolated test server moved to port 3198 and the full rerun passed with the preview running. The clean preview also passed all three portal cases and the fresh tour walkthrough. The independent four-service walkthrough passed in production mode.

## Commercial readiness

The preview and its worker use synthetic accounts, fixtures and a local mailbox. SMS remains simulated. Exact terms acceptance saves the authorized version and terms. The demo has no payment, inventory hold, booking confirmation or contact release. Payment development remains paused for the owner's decision. Agency RFQs, settlement, and the remaining catalogue business logic are separate milestones.
