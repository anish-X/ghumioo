# Attraction Tickets results reference

The results route is `/categories/attraction-tickets/search`. Klook's Theme Parks listing is the same-role reference, captured on 3 December 2026, Nepal time. The signed-out Chromium session used light mode, the `en-US` browser locale and the Asia/Kathmandu timezone. The visible storefront used English and USD. A country-specific market assignment was unavailable. The 390 × 844 capture used iPhone 13 touch emulation in Chromium. [Theme Parks listing](https://www.klook.com/attractions/theme-water-parks/cate3/) · [Audit provenance](../audit/03_KLOOK_LIVE_REFERENCE_AUDIT.md) · [Measurement dataset](../audit/klook-design-measurements.json)

## Reviewed evidence

| State | Saved evidence |
| --- | --- |
| Feature listing at 1440 × 900 | [Raw Theme Parks listing](../../references/audit/klook/theme-parks-1440x900.png) · [Earlier Ghumioo comparison](../../references/audit/comparisons/theme-parks-results-1440.webp) |
| Listing at 1280 × 800 and 768 × 1024 | [1280 desktop](../../references/audit/klook/theme-parks-1280x800.png) · [768 desktop context](../../references/audit/klook/theme-parks-768x1024.png) |
| Listing at 390 × 844, touch | [Raw touch listing](../../references/audit/klook/theme-parks-390x844.png) · [Earlier Ghumioo comparison](../../references/audit/comparisons/theme-parks-results-phone.webp) |
| Filters open at 390 × 844, touch | [Raw filter sheet](../../references/audit/klook/theme-parks-390x844-filters.png) · [Earlier sheet comparison](../../references/audit/comparisons/theme-parks-filters-phone.webp) |

## Results geometry and scope

| Evidence | Finding | Ghumioo application |
| --- | --- | --- |
| Measured desktop frame | Utility header 60 px. Short title banner spans about y60–192 in the screenshot. Breadcrumb width is 1160 px and height is 56 px. Sidebar starts at x140, y272, measures 274 px wide and sits 21 px from the 865 px result region at 1440. | Use a full-width 132 px Nepal photo banner, a 56 px breadcrumb row, and a 1160 px frame with the measured filter and listing split. Retain Ghumioo's utility and category rows. |
| Measured desktop toolbar and cards | Toolbar y272–384. Date and price controls measure 150 × 36 px. Three tracks span 275 px each with approximately 20 px gaps. The first card body is 275 × 183 at y575.88, with 16 px sides and 16/24 px, 600-weight title. Photo geometry is inferred from the screenshot at approximately 275 × 172 px, or 8:5. | Put count and catalogue disclosure above a single query editor and sort. Use 44 px controls, an 8:5 photo and a 16/24 px title. The lightly bordered surface uses actual admission metadata and example NPR pricing. |
| Measured touch frame | The 114 px top area includes 65 px of app promotion. A 390 × 44 row has four 97.5 px control tracks. The first image starts around y249 by screenshot inspection. The first card body starts at y467.84, spans 350 px, and has a 16/24 px, 600-weight title. | Keep four full-width control tracks and a 350 px feed at 390 px. Ghumioo provides its own compact header, title and query editor. At 360 px the same control row and feed reflow with 20 px card gutters. |
| Observed filter sheet | The touch sheet opens over the listing with a close control, availability presets, calendar, price range and Confirm. The URL stayed stable on open. No filter was applied in the sampled reference. | Use the existing accessible bottom-sheet primitive, with draft attraction types and entry validity. The query editor retains visit-date preferences. The fixture catalogue exposes price sorting and entry conditions. Dates do not represent inventory availability. |
| Observed presentation | Desktop QR promotion and cookie notice occlude part of the reference, and the phone app promotion shifts the feed. Reference tiles include review counts, bookings and campaign pricing. | Ghumioo uses its licensed illustrative photos, original palette, Nepal taxonomy and real fixture attributes. Promotion, review and booking surfaces require their own applicable data. |

At 768 px the saved reference had a 1280 px desktop document, so Ghumioo's two-column reflow is an intentional adaptation. Same-role reference states are unavailable at 1920 px and 360 px and for Ghumioo's query editor, active filters, empty results, preview, and pending updates. The observed opening and open sheet support structural comparisons. Filter application, sorting behavior, sticky behavior and exact fidelity in unsampled states remain unverified. [Design contract](../audit/11_REVISED_DESIGN_CONTRACT.md)
