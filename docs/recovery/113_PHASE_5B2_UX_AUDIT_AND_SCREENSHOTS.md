# Phase 5B.2 UX audit and screenshots

## Reference evidence

**Observed in public documentation on 5 December 2026, Nepal time.** Klook publicly describes merchant activity and booking management and distinguishes supplier availability from final booking confirmation. Airbnb's host guide documents date and quantity changes, a price for the full stay, additional fees and an expiring special offer. Booking.com's public training describes availability, stay policies and rate plans as distinct tasks. These documents establish workflow concepts. [Klook Merchant Portal](https://merchant.klook.com/introduction) · [Klook reservation confirmation](https://www.klook.com/faq/category-29-question-1079/) · [Airbnb host special offers](https://www.airbnb.com/help/article/35) · [Booking.com rates and availability training](https://www.youtube.com/watch?v=jJ4Rm7G4FFw)

**Inferred for Ghumioo.** A small service-context area next to an editable offer, visible price components and an explicit review give suppliers a way to verify their terms. The retained layout comes from the Phase 5B.1 workspace and uses Ghumioo's navy, white, orange and Geist. Authenticated competitor quotation screens and their measured layouts were unavailable. The merchant editor uses the repository's field, input, button, summary, status and confirmation patterns. The 21st catalog package was unavailable in the offline cache. [Phase 5A.2 design](93_PHASE_5A2_AUTHENTICATED_DESIGN_CONTRACT.md) · [Phase 5B.1 visual baseline](104_PHASE_5B1_UX_AND_SCREENSHOTS.md)

## Rendered layout

Desktop places the requested service beside the composer. Tablet and phones put a compact two-column service summary above the single-column editing flow. The price, terms and actions follow the form in document order. The review shows the saved price components and deadline. History uses keyboard-accessible disclosures and a confirmation dialog for withdrawal.

Visual inspection compared the Phase 5B.1 opportunity detail at the same viewport widths and reviewed labels, wrapping, control density, error text, price rows, focus indicators and the unavailable page. The initial 320-pixel review wrapped the status under the heading and the tall service summary delayed the first input. The final composition shortens the summary and uses the saved-draft timestamp on review. [Desktop baseline pair](../../references/recovery/phase-5b2/comparisons/opportunity-1440.png) · [Phone baseline pair](../../references/recovery/phase-5b2/comparisons/opportunity-390.png)

## Capture index

Chromium captured the isolated traveller and supplier fixture journey on 5 December 2026. Width suffixes map to **1440 × 900**, **1280 × 800**, **768 × 1024**, **390 × 844**, and **320 × 568** CSS pixels. Each hotel state was recorded at all five sizes. The flexible charter states use phone touch emulation at 390 × 844. Files are local under the repository's ignored `references/` archive.

| State | Desktop example | Small phone example |
|---|---|---|
| Opportunity with quotation action | [1440](../../references/recovery/phase-5b2/quotations/opportunity-1440.png) | [320](../../references/recovery/phase-5b2/quotations/opportunity-320.png) |
| Empty quotation | [1440](../../references/recovery/phase-5b2/quotations/empty-1440.png) | [320](../../references/recovery/phase-5b2/quotations/empty-320.png) |
| Draft and room fields | [1440](../../references/recovery/phase-5b2/quotations/draft-1440.png) | [320](../../references/recovery/phase-5b2/quotations/draft-320.png) |
| Validation feedback | [1440](../../references/recovery/phase-5b2/quotations/validation-1440.png) | [320](../../references/recovery/phase-5b2/quotations/validation-320.png) |
| Filled draft and price breakdown | [1440](../../references/recovery/phase-5b2/quotations/pricing-1440.png) | [320](../../references/recovery/phase-5b2/quotations/pricing-320.png) |
| Saved offer preview | [1440](../../references/recovery/phase-5b2/quotations/review-1440.png) | [320](../../references/recovery/phase-5b2/quotations/review-320.png) |
| Successful submission | [1440](../../references/recovery/phase-5b2/quotations/submitted-1440.png) | [320](../../references/recovery/phase-5b2/quotations/submitted-320.png) |
| History with a superseded version | [1440](../../references/recovery/phase-5b2/quotations/history-1440.png) | [320](../../references/recovery/phase-5b2/quotations/history-320.png) |
| Withdrawn version | [1440](../../references/recovery/phase-5b2/quotations/withdrawn-1440.png) | [320](../../references/recovery/phase-5b2/quotations/withdrawn-320.png) |
| Revoked grant and unavailable quotation | [1440](../../references/recovery/phase-5b2/quotations/revoked-1440.png) | [320](../../references/recovery/phase-5b2/quotations/revoked-320.png) |
| Flexible charter fields and review | [All captures](../../references/recovery/phase-5b2/quotations/) | [Draft](../../references/recovery/phase-5b2/quotations/conditional-charter-390.png) · [Review](../../references/recovery/phase-5b2/quotations/conditional-review-390.png) |

The focused captures include 52 WCAG 2.0/2.1 A and AA axe scans and document overflow checks. Browser cases exercise keyboard activation and focus, error and review focus, native field controls, touch interaction and Escape with focus return. Physical devices and assistive technology remain open for owner review. [Executable cases](../../tests/foundation-browser/quotations.spec.ts)
