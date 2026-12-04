# Swimming Pools and Spa & Wellness QA

The fixture journeys were exercised on 4 December 2026, Nepal time, with the Webpack production build in Chromium. The two phone profiles used touch emulation, and each profile used the Asia/Kathmandu timezone. [Full capture directory](../../references/recovery/leisure-wellness/) · [Measurements](../../references/recovery/leisure-wellness/measurements.json)

| CSS viewport | Swimming Pools | Spa & Wellness |
| --- | --- | --- |
| 1440 × 900 | [Landing](../../references/recovery/leisure-wellness/pool-landing-1440x900.jpg) · [Results](../../references/recovery/leisure-wellness/pool-results-1440x900.jpg) · [Detail](../../references/recovery/leisure-wellness/pool-detail-1440x900.jpg) · [Review](../../references/recovery/leisure-wellness/pool-review-1440x900.jpg) | [Landing](../../references/recovery/leisure-wellness/wellness-landing-1440x900.jpg) · [Results](../../references/recovery/leisure-wellness/wellness-results-1440x900.jpg) · [Detail](../../references/recovery/leisure-wellness/wellness-detail-1440x900.jpg) · [Review](../../references/recovery/leisure-wellness/wellness-review-1440x900.jpg) |
| 1280 × 800 | [Landing](../../references/recovery/leisure-wellness/pool-landing-1280x800.jpg) · [Results](../../references/recovery/leisure-wellness/pool-results-1280x800.jpg) · [Calendar](../../references/recovery/leisure-wellness/pool-calendar-1280x800.jpg) | [Landing](../../references/recovery/leisure-wellness/wellness-landing-1280x800.jpg) · [Results](../../references/recovery/leisure-wellness/wellness-results-1280x800.jpg) · [Calendar](../../references/recovery/leisure-wellness/wellness-calendar-1280x800.jpg) |
| 768 × 1024 | [Landing](../../references/recovery/leisure-wellness/pool-landing-768x1024.jpg) · [Results](../../references/recovery/leisure-wellness/pool-results-768x1024.jpg) · [Detail](../../references/recovery/leisure-wellness/pool-detail-768x1024.jpg) | [Landing](../../references/recovery/leisure-wellness/wellness-landing-768x1024.jpg) · [Results](../../references/recovery/leisure-wellness/wellness-results-768x1024.jpg) · [Detail](../../references/recovery/leisure-wellness/wellness-detail-768x1024.jpg) |
| 390 × 844 touch | [Landing](../../references/recovery/leisure-wellness/pool-landing-390x844-touch.jpg) · [Search](../../references/recovery/leisure-wellness/pool-search-390x844-touch.jpg) · [Selection](../../references/recovery/leisure-wellness/pool-selection-390x844-touch.jpg) · [Review](../../references/recovery/leisure-wellness/pool-review-390x844-touch.jpg) | [Landing](../../references/recovery/leisure-wellness/wellness-landing-390x844-touch.jpg) · [Search](../../references/recovery/leisure-wellness/wellness-search-390x844-touch.jpg) · [Selection](../../references/recovery/leisure-wellness/wellness-selection-390x844-touch.jpg) · [Review](../../references/recovery/leisure-wellness/wellness-review-390x844-touch.jpg) |
| 360 × 800 touch | [Results](../../references/recovery/leisure-wellness/pool-results-360x800-touch.jpg) · [Validation](../../references/recovery/leisure-wellness/pool-validation-360x800-touch.jpg) · [Empty](../../references/recovery/leisure-wellness/pool-empty-360x800-touch.jpg) | [Results](../../references/recovery/leisure-wellness/wellness-results-360x800-touch.jpg) · [Validation](../../references/recovery/leisure-wellness/wellness-validation-360x800-touch.jpg) · [Empty](../../references/recovery/leisure-wellness/wellness-empty-360x800-touch.jpg) |

## Reference comparison

The saved Tours & Experiences landing shows a photo-led hero and compact search. The two Ghumioo landings use the same discovery order, with a separate white search surface for the destination and visit or session controls. Ghumioo uses a 256 px desktop and 184 px phone hero. Against the saved water-park results and Theme Parks touch reference, the adaptation retains desktop sidebar filters, three desktop comparison columns, and a single phone feed with top controls. Tablet uses two result columns. Cards begin at y480 at both desktop widths, y411 at 768 px, and between y443 and y473 at the phone widths. The saved desktop admission detail supports the heading, media and package sequence. Ghumioo uses one supplied photo per example and adds a narrow mobile price and review action. These are local measurements and adaptations. Matching pool and wellness reference pages, appointment interactions and physical phone evidence remain unavailable. [Reference assessment](37_LEISURE_WELLNESS_ARCHITECTURE.md#reference-evidence)

## Functional and accessibility coverage

The browser journeys cover both landings, normal search and filtering, sort, history and reload, the eight canonical detail URLs, fixture metadata, stale redirects, 404, legacy previews, the shared search index, destination links, package membership and date validation. The pool review shows two adults and one child at NPR 3,100. The spa review shows two participants at NPR 9,800, a 90-minute service and a 14:30 Nepal-time preference. The full regression suite includes all 14 category routes and the existing Bus Rentals quotation handoff. [Browser cases](../../tests/browser/leisure-categories.spec.ts) · [Unit cases](../../tests/unit/leisure-selection.test.ts)

The responsive pass recorded 62 screenshots across 94 checked states. It found zero horizontal document overflows, clipped control labels, broken visible images or browser errors. All 82 scoped axe WCAG A/AA scans reported zero violations. Axe flagged image contrast and Radix focus guards for manual review. [Browser errors](../../references/recovery/leisure-wellness/browser-errors.json)

Touch checks covered the two phone widths, filter Apply, and the sticky review action. Keyboard checks covered focus return after the search editor and review, Tab containment, and validation focus. The visual pass caught the collapsed pool card photos caused by an Attractions-scoped size token. Pool cards now use the shared activity image ratio, with a browser assertion that every representative category card has a nonzero media height. Automated accessibility review does not cover physical devices, other browser engines or assistive-technology sessions. Manual Chromium inspection covered photograph text legibility, focus rings, and focus behavior on the Radix overlays. [Interaction checks](../../references/recovery/leisure-wellness/interaction-checks.json) · [Axe results](../../references/recovery/leisure-wellness/accessibility.json)

The capture pass recorded 62 screenshots and measured 94 rendered states across the five profiles. Scoped axe reported zero violations in 82 WCAG A/AA scans. No document-width overflow, clipped control labels, broken visible images or browser errors were detected. Axe left photo contrast and overlay focus guards for manual review. [Measurements](../../references/recovery/leisure-wellness/measurements.json) · [Axe results](../../references/recovery/leisure-wellness/accessibility.json) · [Browser errors](../../references/recovery/leisure-wellness/browser-errors.json)

## Test results

| Check | Result |
| --- | --- |
| `pnpm lint` | Passed |
| `pnpm typecheck` | Passed |
| `pnpm test` | 61 passed, including 9 new unit cases |
| `pnpm build --webpack` | Passed |
| `pnpm exec playwright test --workers=3` | 121 Chromium cases passed, including 7 new cases |

## Environment

The existing Turbopack CSS worker socket restriction is a separate baseline issue. The Webpack build here initially received empty output from its TypeScript subprocess under the workspace sandbox. With normal local subprocess access, Webpack compiled and type-checked successfully. The Chromium checks used local loopback access. [Recorded Turbopack baseline](20_TICKET_FAMILY_QA.md)
