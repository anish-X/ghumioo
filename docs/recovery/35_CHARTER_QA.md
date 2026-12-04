# Bus Rentals verification

Verified on 4 December 2026 using the Webpack production build and Chromium. The browser profile uses English and Asia/Kathmandu. The 390 × 844 and 360 × 800 profiles use touch emulation. The captured journey plans Kathmandu to Pokhara with 20 passengers and 15 bags, then shows the 35-seat coach review and the quotation path at 36 passengers. Both 20 and 30 passengers retain the NPR 49,000 example fare.

## Screens

| CSS viewport | Landing and controls | Results | Detail and review |
| --- | --- | --- | --- |
| 1440 × 900 | [Landing](../../references/recovery/charters/landing-1440x900.jpg) · [Route selector](../../references/recovery/charters/route-selector-1440x900.jpg) · [Calendar](../../references/recovery/charters/departure-calendar-1440x900.jpg) · [Group and luggage](../../references/recovery/charters/group-controls-1440x900.jpg) | [Results](../../references/recovery/charters/results-1440x900.jpg) · [Filters](../../references/recovery/charters/filters-1440x900.jpg) · [Edit search](../../references/recovery/charters/edit-search-1440x900.jpg) · [Empty](../../references/recovery/charters/empty-results-1440x900.jpg) | [Detail](../../references/recovery/charters/detail-1440x900.jpg) · [Selection](../../references/recovery/charters/selection-1440x900.jpg) · [Review](../../references/recovery/charters/review-1440x900.jpg) · [Capacity](../../references/recovery/charters/capacity-1440x900.jpg) · [Travel Bidding](../../references/recovery/charters/travel-bidding-1440x900.jpg) |
| 1280 × 800 | [Landing](../../references/recovery/charters/landing-1280x800.jpg) · [Route selector](../../references/recovery/charters/route-selector-1280x800.jpg) · [Calendar](../../references/recovery/charters/departure-calendar-1280x800.jpg) · [Group and luggage](../../references/recovery/charters/group-controls-1280x800.jpg) | [Results](../../references/recovery/charters/results-1280x800.jpg) · [Filters](../../references/recovery/charters/filters-1280x800.jpg) · [Edit search](../../references/recovery/charters/edit-search-1280x800.jpg) · [Empty](../../references/recovery/charters/empty-results-1280x800.jpg) | [Detail](../../references/recovery/charters/detail-1280x800.jpg) · [Selection](../../references/recovery/charters/selection-1280x800.jpg) · [Review](../../references/recovery/charters/review-1280x800.jpg) · [Capacity](../../references/recovery/charters/capacity-1280x800.jpg) · [Travel Bidding](../../references/recovery/charters/travel-bidding-1280x800.jpg) |
| 768 × 1024 | [Landing](../../references/recovery/charters/landing-768x1024.jpg) · [Route selector](../../references/recovery/charters/route-selector-768x1024.jpg) · [Calendar](../../references/recovery/charters/departure-calendar-768x1024.jpg) · [Group and luggage](../../references/recovery/charters/group-controls-768x1024.jpg) | [Results](../../references/recovery/charters/results-768x1024.jpg) · [Filters](../../references/recovery/charters/filters-768x1024.jpg) · [Edit search](../../references/recovery/charters/edit-search-768x1024.jpg) · [Empty](../../references/recovery/charters/empty-results-768x1024.jpg) | [Detail](../../references/recovery/charters/detail-768x1024.jpg) · [Selection](../../references/recovery/charters/selection-768x1024.jpg) · [Review](../../references/recovery/charters/review-768x1024.jpg) · [Capacity](../../references/recovery/charters/capacity-768x1024.jpg) · [Travel Bidding](../../references/recovery/charters/travel-bidding-768x1024.jpg) |
| 390 × 844 touch | [Landing](../../references/recovery/charters/landing-390x844-touch.jpg) · [Route selector](../../references/recovery/charters/route-selector-390x844-touch.jpg) · [Calendar](../../references/recovery/charters/departure-calendar-390x844-touch.jpg) · [Group and luggage](../../references/recovery/charters/group-controls-390x844-touch.jpg) | [Results](../../references/recovery/charters/results-390x844-touch.jpg) · [Filters](../../references/recovery/charters/filters-390x844-touch.jpg) · [Edit search](../../references/recovery/charters/edit-search-390x844-touch.jpg) · [Empty](../../references/recovery/charters/empty-results-390x844-touch.jpg) | [Detail](../../references/recovery/charters/detail-390x844-touch.jpg) · [Selection](../../references/recovery/charters/selection-390x844-touch.jpg) · [Review](../../references/recovery/charters/review-390x844-touch.jpg) · [Capacity](../../references/recovery/charters/capacity-390x844-touch.jpg) · [Travel Bidding](../../references/recovery/charters/travel-bidding-390x844-touch.jpg) |
| 360 × 800 touch | [Landing](../../references/recovery/charters/landing-360x800-touch.jpg) · [Route selector](../../references/recovery/charters/route-selector-360x800-touch.jpg) · [Calendar](../../references/recovery/charters/departure-calendar-360x800-touch.jpg) · [Group and luggage](../../references/recovery/charters/group-controls-360x800-touch.jpg) | [Results](../../references/recovery/charters/results-360x800-touch.jpg) · [Filters](../../references/recovery/charters/filters-360x800-touch.jpg) · [Edit search](../../references/recovery/charters/edit-search-360x800-touch.jpg) · [Empty](../../references/recovery/charters/empty-results-360x800-touch.jpg) | [Detail](../../references/recovery/charters/detail-360x800-touch.jpg) · [Selection](../../references/recovery/charters/selection-360x800-touch.jpg) · [Review](../../references/recovery/charters/review-360x800-touch.jpg) · [Capacity](../../references/recovery/charters/capacity-360x800-touch.jpg) · [Travel Bidding](../../references/recovery/charters/travel-bidding-360x800-touch.jpg) |

## Coverage

The charter browser cases exercise normal navigation, searchable stops, allowed reversal, Nepal-local date and time, group and luggage, example pricing, capacity errors, unsuitable directions, filters, sort, URL restoration and history, canonical metadata, stale redirects, unknown IDs, legacy previews, global suggestions and submitted search, destination links and the existing Travel Bidding entry.

The available Klook evidence supports a wide transport photo, an overlapping white search panel and a paired, directed route control. The charter comparison row, filter and search sheets, single-vehicle detail and review, and quotation state follow the established Ghumioo patterns. Their same-role Klook measurements are unavailable. Physical phones, other browser engines and screen-reader sessions remain unverified. [Reference assessment](33_CHARTER_ARCHITECTURE.md#reference-evidence)

| CSS viewport | Hero height | Search panel width | Calendar grid width |
| --- | ---: | ---: | ---: |
| 1440 × 900 | 272 px | 1200 px | 308 px |
| 1280 × 800 | 272 px | 1200 px | 308 px |
| 768 × 1024 | 272 px | 720 px | 308 px |
| 390 × 844 touch | 192 px | 358 px | 308 px |
| 360 × 800 touch | 192 px | 328 px | 304 px |

Across 65 captures, the checks found zero horizontal overflows, clipped control values, broken visible images or browser errors. Sixty axe WCAG A/AA scans of rendered states reported zero violations. Axe flagged photograph contrast and Radix focus guards for manual review. The hero uses a 55% black scrim under white text. The review dialog kept focus inside on repeated Tab presses and restored focus to its opener on Escape at all five viewport sizes. The search editor also restored focus on Escape. The phone filter closes on Apply and restores focus to its trigger. The coach has a clearly labelled illustrative exterior. [Measurements](../../references/recovery/charters/measurements.json) · [Axe results](../../references/recovery/charters/accessibility.json) · [Browser errors](../../references/recovery/charters/browser-errors.json)

## Commands

| Command | Result |
| --- | --- |
| `pnpm lint` | Passed |
| `pnpm typecheck` | Passed |
| `pnpm test` | 52 passed, including six charter cases |
| `pnpm build --webpack` | Passed with build workers permitted |
| `pnpm exec playwright test --workers=3` | 114 passed, including five charter cases and the updated legacy capacity case |
| Local `21st review` | No findings in the charter files. The shared search file has three existing optional autofocus findings. |

The earlier Turbopack sandbox restriction prevented the CSS worker from binding a socket. This milestone’s production verification uses Webpack. [Recorded Turbopack baseline](20_TICKET_FAMILY_QA.md)
