# Attraction Tickets detail QA

Verification on 3 December 2026, Nepal time, used the Webpack production build in Chromium. Desktop and tablet-size captures use mouse and keyboard. The two phone contexts use Chromium touch emulation with the stated CSS viewport. The lead record is the Bhaktapur heritage square pass. The digital photos are attributed destination illustrations. [Reference evidence and limits](14_ATTRACTION_DETAIL_REFERENCE.md)

## Responsive captures

| Viewport | Detail opening | Additional views |
| --- | --- | --- |
| 1920 × 1080 | [Desktop](../../references/recovery/attraction-details/1920x1080.jpg) | |
| 1440 × 900 | [Desktop](../../references/recovery/attraction-details/1440x900.jpg) | [Full page](../../references/recovery/attraction-details/1440x900-full.jpg) |
| 1280 × 800 | [Desktop](../../references/recovery/attraction-details/1280x800.jpg) | |
| 768 × 1024 | [Tablet-size](../../references/recovery/attraction-details/768x1024.jpg) | |
| 390 × 844 | [Phone with sticky action](../../references/recovery/attraction-details/390x844-touch.jpg) | [Full page](../../references/recovery/attraction-details/390x844-touch-full.jpg) |
| 360 × 800 | [Phone with sticky action](../../references/recovery/attraction-details/360x800-touch.jpg) | [Package section](../../references/recovery/attraction-details/360x800-touch-package.jpg) |

The three desktop openings use a 1160 × 346.27 px gallery, an 808 px detail column and a 320 px summary. The summary and title both start at y576.27. The price and Choose tickets action are visible at 1280 × 800. The 768 px layout uses a 720 px single column. Phone galleries measure 350 × 196.88 px and 320 × 180 px. Both phones fit all four section links in a 50 px row and use a 61 px bottom action in the sampled safe-area context. All six opening captures had viewport-width documents and no console errors or page exceptions. [CSS measurements](../../references/recovery/attraction-details/measurements.json)

The saved desktop reference and local comparison share the gallery-first reading order, title beside the commerce rail and a dedicated package region. Ghumioo uses a single image, original branding, its own section links and one priced admission option. The saved images have unknown CSS viewports, so the visual comparison is structural. An ordinary Klook visit at 390 px touch returned HTTP 403. [Opening comparison](../../references/recovery/attraction-details/comparisons/desktop-opening.webp) · [Package comparison](../../references/recovery/attraction-details/comparisons/desktop-packages.webp) · [Reference provenance](14_ATTRACTION_DETAIL_REFERENCE.md)

| Interaction state | Desktop | 390 px touch |
| --- | --- | --- |
| Gallery open | [Gallery](../../references/recovery/attraction-details/1440x900-gallery.jpg) | [Gallery](../../references/recovery/attraction-details/390x844-touch-gallery.jpg) |
| Package and date | [Package](../../references/recovery/attraction-details/1440x900-package.jpg) · [Calendar](../../references/recovery/attraction-details/1440x900-date-picker.jpg) | [Package](../../references/recovery/attraction-details/390x844-touch-package.jpg) · [Calendar](../../references/recovery/attraction-details/390x844-touch-date-picker.jpg) |
| Multiple tickets and review | [Three tickets](../../references/recovery/attraction-details/1440x900-multiple-tickets.jpg) · [Review](../../references/recovery/attraction-details/1440x900-summary.jpg) | [Three tickets](../../references/recovery/attraction-details/390x844-touch-multiple-tickets.jpg) · [Review](../../references/recovery/attraction-details/390x844-touch-summary.jpg) |
| Validation | [Invalid link](../../references/recovery/attraction-details/1440x900-invalid-link.jpg) · [Date required](../../references/recovery/attraction-details/1440x900-invalid-selection.jpg) | [Invalid link](../../references/recovery/attraction-details/390x844-touch-invalid-link.jpg) · [Date required](../../references/recovery/attraction-details/390x844-touch-invalid-selection.jpg) |

## Mobile landing correction

The old 36 px square mark rendered at both widths. The separate 83.5 px text wordmark rendered at 390 px and was hidden at 360 px. Both now show the approved 120 px horizontal lockup as one linked image. The first destination card’s 4:5 aspect ratio transferred its stretched height to its width. Its 205.30 px box overflowed the 163 px slide by 42.30 px and encroached 30.30 px into the next item. The corrected 163 px card fits the slide with a 12 px gap. Playwright reported a document width equal to the viewport at both sizes. Actual touch swipes moved the rail, and its next arrow still exposed later cards.

| Viewport | Header | Attraction ideas rail |
| --- | --- | --- |
| 390 × 844 touch | [Before](../../references/recovery/attraction-details/landing/before-390-header.jpg) · [After](../../references/recovery/attraction-details/landing/after-390-header.jpg) | [Before](../../references/recovery/attraction-details/landing/before-390-rail.jpg) · [After](../../references/recovery/attraction-details/landing/after-390-rail.jpg) · [Scrolled](../../references/recovery/attraction-details/landing/after-390-rail-scrolled.jpg) |
| 360 × 800 touch | [Before](../../references/recovery/attraction-details/landing/before-360-header.jpg) · [After](../../references/recovery/attraction-details/landing/after-360-header.jpg) | [Before](../../references/recovery/attraction-details/landing/before-360-rail.jpg) · [After](../../references/recovery/attraction-details/landing/after-360-rail.jpg) · [Scrolled](../../references/recovery/attraction-details/landing/after-360-rail-scrolled.jpg) |

[Before geometry](../../references/recovery/attraction-details/landing/before-geometry.json) · [After geometry](../../references/recovery/attraction-details/landing/after-geometry.json)

## Functional and accessibility verification

| Check | Result |
| --- | --- |
| Discovery and browser history | Homepage shortcut → Attraction Tickets landing → results → canonical product. Verified featured cards, filtered results, destination links, typed and submitted global search, and related attractions. Refresh and back/forward restored the URL and expected criteria. Old preview links still opened the inline example. |
| Product identity | All four canonical routes resolved directly, with titles, descriptions, destination links and fixture robots metadata. Unknown ID returned 404. Known ID with an old slug returned 308 with validated date and quantity. |
| Ticket selection | Day selection worked with keyboard and touch. Quantity changes updated both summaries. Three Bhaktapur tickets totalled NPR 2,550 and four totalled NPR 3,400. Quantity stopped at one and eight. The review showed the preferred date, actual fixture tier, per-ticket price and example total. Reset restored one ticket and cleared the date. |
| Invalid input | A past date, impossible date, unknown package, fractional or excessive quantity, and repeated URL keys fell back with feedback. Trying to review without a valid date showed an error and kept the review closed. |
| Focus and sticky behavior | The gallery and review supported keyboard operation and Escape focus return. Calendar day labels include their visible numbers. Package and Entry & terms links focused their sections. After scrolling, the desktop summary held at y16 and the phone action stayed at the viewport bottom while reading terms. |
| Accessibility | Twelve axe scans across desktop, tablet-size and touch openings plus overlay and invalid states reported zero violations. Axe flagged contrast in areas partly covered by sticky or modal layers and Radix focus guards for manual verification. The computed contrast for secondary text on white was 7.49:1, primary button text 5.77:1 and warning text 6.15:1. Keyboard focus stayed inside the gallery and review dialogs, and activated controls regained focus on close. |

[Browser tests](../../tests/browser/attraction-detail.spec.ts) · [Axe results](../../references/recovery/attraction-details/accessibility.json) · [Focus and sticky measurements](../../references/recovery/attraction-details/interaction-checks.json)

| Command | Result |
| --- | --- |
| `pnpm lint` | Passed |
| `pnpm typecheck` | Passed |
| `pnpm test` | 7 passed |
| `pnpm build --webpack` | Passed |
| `pnpm exec playwright test --workers=3` | 74 passed, including the original 66 cases and eight added detail and mobile cases |
| `pnpm build` with Turbopack in the sandbox | The CSS worker again failed to bind a port with `Operation not permitted`. The browser run used Webpack. |

Physical devices, Safari, Firefox and screen readers were outside this verification. Ticket prices and terms are fixture examples. Supplier-backed prices, policies, availability and fulfilment require the booking handoff. [Implementation](15_ATTRACTION_DETAIL_IMPLEMENTATION.md) · [Booking handoff](17_BOOKING_HANDOFF_CONTRACT.md)
