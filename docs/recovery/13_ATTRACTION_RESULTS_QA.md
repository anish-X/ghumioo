# Attraction Tickets results QA

Verified on 3 December 2026, Nepal time, against the Webpack production build in Playwright Chromium. Both pre-change and reconstructed results were captured with the same four fixtures. The desktop contexts use mouse and keyboard input. The 390 and 360 px contexts use Chromium mobile and touch emulation.

## Responsive measurements and captures

Measurements use CSS pixels. Card position is the top outer edge from the document origin. The before-and-after links show the viewport opening at the same scroll position. [Before measurements](../../references/recovery/attraction-results/before/measurements.json) · [After measurements](../../references/recovery/attraction-results/after/measurements.json)

| Viewport | First card y before → after | Card tracks before → after | Captures |
| --- | ---: | --- | --- |
| 1920 × 1080 desktop | 700 → 460 | 3 × 293.33 → 3 × 275 px | [Before and after](../../references/recovery/attraction-results/comparisons/before-after-1920x1080.webp) |
| 1440 × 900 desktop | 700 → 460 | 3 × 293.33 → 3 × 275 px | [Before and after](../../references/recovery/attraction-results/comparisons/before-after-1440x900.webp) · [Reference](../../references/recovery/attraction-results/comparisons/reference-1440x900.webp) · [Full page](../../references/recovery/attraction-results/after/1440x900-full.jpg) |
| 1280 × 800 desktop | 700 → 460 | 3 × 293.33 → 3 × 275 px | [Before and after](../../references/recovery/attraction-results/comparisons/before-after-1280x800.webp) · [Reference](../../references/recovery/attraction-results/comparisons/reference-1280x800.webp) |
| 768 × 1024 tablet-size | 693 → 411 | 2 × 350 → 2 × 350 px | [Before and after](../../references/recovery/attraction-results/comparisons/before-after-768x1024.webp) · [Reference overflow and local reflow](../../references/recovery/attraction-results/comparisons/reference-768x1024.webp) |
| 390 × 844 touch | 765 → 271 | 2 × 173 → 1 × 350 px | [Before and after](../../references/recovery/attraction-results/comparisons/before-after-390x844-touch.webp) · [Reference](../../references/recovery/attraction-results/comparisons/reference-390x844-touch.webp) · [Full page](../../references/recovery/attraction-results/after/390x844-touch-full.jpg) |
| 360 × 800 touch | 821 → 291 | 2 × 158 → 1 × 320 px | [Before and after](../../references/recovery/attraction-results/comparisons/before-after-360x800-touch.webp) |

- The 1440 and 1280 px views render a 1160 px grid, 274 px sidebar, 21 px sidebar gap and 865 px result column. The previous sidebar was 256 px. The reconstructed desktop cards have a 273 × 170.63 px, 8:5 image inside the 275 px bordered card. The body starts with a 16/24 px, 600-weight title, uses a 16 px side inset and is 172 px high in the first row. The reference body measures 275 × 183 px and includes review, booking and campaign fields.
- Ghumioo's existing desktop shell measures 122 px against the reference utility header's 60 px. The 132 px title banner and 56 px breadcrumb row bring the sidebar to y330 against the reference y272. The first image begins at y461 against approximately y404 in Klook. After accounting for the 62 px shell difference, the local image starts about 5 px earlier. The previous 800 × 206 px search form is now behind a 603 × 44 px query trigger beside the sort control at the measured desktop widths. The toolbar is 110 px high against the reference 112 px.
- Both phones retain the 57 px shell. The query editor trigger is 350 × 44 px at 390 and 320 × 44 px at 360. The four controls have 44 px hit targets inside a 46 px row with top and bottom borders. At 390 the tracks match the reference 97.5 px width. The first card starts 494 px earlier at 390 and 530 px earlier at 360. Its title and price are readable above the fold on both phones. The mobile body starts at y489.5 at 390 against the measured reference y467.84. Card borders and insets, Ghumioo's local title and query controls, and fixture disclosures account for the different opening. At 360 the disclosure wraps below the count.
- The 390 px Ghumioo filter sheet measures 555 px high and contains only the supported filter groups. The reference uses a taller sheet with a calendar and price slider. At 390 × 500, a Chromium touch swipe scrolled the sheet body 130 px while the underlying document scroll position stayed at zero and the close and Apply controls stayed in view. Both requested phone widths returned focus to Filters on Escape. [390 sheet comparison](../../references/recovery/attraction-results/comparisons/reference-390x844-touch-filters.webp) · [Ghumioo sheet before and after](../../references/recovery/attraction-results/comparisons/before-after-390x844-touch-filters.webp) · [360 sheet](../../references/recovery/attraction-results/after/360x800-touch-filters.jpg) · [Short viewport](../../references/recovery/attraction-results/after/390x500-touch-sheet-scroll.jpg)

No horizontal document overflow, uncaught page exceptions or console errors were recorded across the six opening captures. The 768 px capture uses a two-track Ghumioo layout because the saved Klook desktop document overflows at that viewport. Same-role evidence is unavailable at 1920 and 360 px. Filtered, empty, editing and preview states were checked against the Ghumioo journey. [Reference scope](11_ATTRACTION_RESULTS_REFERENCE.md)

## Functional and accessibility verification

| Check | Result |
| --- | --- |
| Normal entry and criteria | Homepage shortcut → Attraction Tickets landing → Browse all. Opened the editor by keyboard, chose Kathmandu, set three tickets and submitted a keyword. Existing landing tests also exercised destination search, date preference and focus return. |
| Filter and sort behavior | Desktop destination and entry rules produced both a one-item and empty result. Removing a chip restored the matching card and moved focus to the count. Clear all filters preserved price sort. At 390 and 360 px, touch selection and apply updated the URL, Escape discarded a draft, and the cheapest ticket sorted first. |
| URL and recovery | Refresh restored criteria and inventory. Back and forward restored the preceding and edited URL. Invalid date and unsupported destination were handled by the existing validation. Clear search recovered the four examples. |
| Example interaction | Activated cards by keyboard and touch. The shareable preview provided admission terms and NPR price basis, preserved the query, and showed the estimate for three tickets. The close action returned to the inventory anchor. |
| Pending update | A held response kept the previous four cards visible, showed “Updating results…” and marked the inventory busy. Releasing it rendered the two timed-entry examples. |
| Accessibility | Ten axe scans across desktop, tablet and touch openings and sampled editor, filter and empty states reported zero violations. The 65% black banner overlay gives white text a conservative minimum contrast of 6.89:1 over the brightest possible image pixel. Tab and Shift+Tab stayed inside the query editor at 1440, 390 and 360 px, and Escape restored focus. A 100-character query fit without horizontal overflow. Touch-sheet tests covered focus containment and return at both phone widths. |

[Browser spec](../../tests/browser/attraction-results.spec.ts) · [Axe results](../../references/recovery/attraction-results/after/accessibility.json) · [Interaction measurements](../../references/recovery/attraction-results/after/interaction-checks.json)

| Result state | Captures |
| --- | --- |
| Query editor | [1440 desktop](../../references/recovery/attraction-results/after/1440x900-edit-search.jpg) · [390 touch](../../references/recovery/attraction-results/after/390x844-touch-edit-search.jpg) |
| Active criteria | [1440 desktop](../../references/recovery/attraction-results/after/1440x900-filtered.jpg) · [390 touch](../../references/recovery/attraction-results/after/390x844-touch-filtered.jpg) |
| Empty and pending | [390 touch empty](../../references/recovery/attraction-results/after/390x844-touch-empty.jpg) · [1440 pending](../../references/recovery/attraction-results/after/1440x900-pending.jpg) |
| Ticket example | [1440 desktop](../../references/recovery/attraction-results/after/1440x900-preview.jpg) · [390 touch](../../references/recovery/attraction-results/after/390x844-touch-preview.jpg) |

## Regression results and limits

| Command | Result |
| --- | --- |
| `pnpm lint` | Passed |
| `pnpm typecheck` | Passed |
| `pnpm test` | 7 passed |
| `pnpm build --webpack` | Passed |
| `pnpm exec playwright test --workers=3` | 66 passed, including the homepage, approved Attractions landing and all 14 category route checks |
| `pnpm build` with Turbopack | The existing sandbox restriction persisted. Its CSS worker failed to bind a socket with `Operation not permitted`. The browser run used the passing Webpack build. |

Verification used Chromium with emulated touch and keyboard. Physical devices, Safari, Firefox and screen readers were outside this run. The inventory, entry conditions and pricing are fixture examples. Canonical attraction product details and real availability remain the product gap. [Implementation and next slice](12_ATTRACTION_RESULTS_IMPLEMENTATION.md)
