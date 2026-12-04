# Homepage product-owner review

**Status: Awaiting product-owner approval.** The homepage visual correction was implemented and verified locally on 3 December 2026, Nepal time. [Implementation, evidence and measurements](08_HOMEPAGE_FINAL_CORRECTIONS.md)

## Review captures

| Review item | Captures |
| --- | --- |
| Opening, lockup and photography | [Desktop reference comparison](../../references/recovery/homepage/final/comparisons/desktop-opening.webp) · [1440px full page](../../references/recovery/homepage/final/after/1440x900-full.jpg) |
| Responsive opening | [1920px](../../references/recovery/homepage/final/comparisons/ghumioo-1920x1080.webp) · [1440px](../../references/recovery/homepage/final/comparisons/ghumioo-1440x900.webp) · [1280px](../../references/recovery/homepage/final/comparisons/ghumioo-1280x800.webp) · [768px](../../references/recovery/homepage/final/comparisons/ghumioo-768x1024.webp) · [390px touch](../../references/recovery/homepage/final/comparisons/ghumioo-390x844-touch.webp) · [360px touch](../../references/recovery/homepage/final/comparisons/ghumioo-360x800-touch.webp) |
| Navigation and search | [Desktop directory](../../references/recovery/homepage/final/comparisons/desktop-categories.webp) · [Keyboard search](../../references/recovery/homepage/final/after/1440x900-search-keyboard.jpg) · [Phone directory](../../references/recovery/homepage/final/after/390x844-touch-categories.jpg) · [Phone traveller menu](../../references/recovery/homepage/final/after/390x844-touch-mobile-menu.jpg) |
| Discovery and campaigns | [Destination comparison](../../references/recovery/homepage/final/comparisons/desktop-destinations.webp) · [Experience comparison](../../references/recovery/homepage/final/comparisons/desktop-experiences.webp) · [Stay rail](../../references/recovery/homepage/final/after/1440x900-stays.jpg) · [Phone campaign swipe](../../references/recovery/homepage/final/after/390x844-touch-campaign-swipe.jpg) · [390px full page](../../references/recovery/homepage/final/after/390x844-touch-full.jpg) |

## Verification

| Check | Result |
| --- | --- |
| `pnpm lint` and `pnpm typecheck` | Passed. |
| `pnpm test` | 7 passed. |
| `pnpm build --webpack` | Passed as a local production build. The sandboxed attempt could not read TypeScript’s CLI output. Running the same command with approved local execution succeeded. |
| `pnpm exec playwright test --workers=3` | 62 passed on Chromium against the Webpack build, including the approved Attractions pilot. The existing desktop homepage breakpoint test also covers the 1280px navigation alignment regression found in this pass. |
| `pnpm build` | Turbopack failed in the sandbox during PostCSS worker port binding with `EPERM`. The browser evidence comes from Webpack. |

- The browser suite opened all 14 category landings, canonical Bhaktapur and other destination links, canonical tour details, and the selected accommodation and adventure previews. It exercised typed suggestions, the empty result state, arrow and touch carousel controls, grouped hover and keyboard navigation, history, mobile navigation, Travel Bidding and Become a Supplier.
- The directory kept keyboard focus inside through repeated tabbing and returned focus to its trigger on Escape at 1440, 390 and 360px. Actual Chromium touch swipes moved the trip-idea rail on both phones. Tapping Heritage days opened `/destinations/bhaktapur` and browser back and forward returned to the expected URLs. [Supplemental journeys](../../references/recovery/homepage/final/after/journeys.json)
- The six viewport captures showed zero document-width overflow and zero page exceptions or console errors. All 28 homepage content images decoded at each size. [Viewport measurements](../../references/recovery/homepage/final/after/measurements.json)
- Eight axe scans reported zero violations across the opening page, hero search, a directory or traveller menu, and empty search at desktop and touch widths. Axe flagged image contrast and focus containment for manual review. The keyboard checks confirmed modal focus handling. Rendered pixel sampling across the six captured viewports measured at least 4.13:1 under sampled large display text and 4.96:1 under sampled smaller over-image text. The Search button label measures 6.27:1 in its default state, 7.56:1 on hover and 5.51:1 when pressed. The button border measures 7.08:1 against white and the blue focus outline 7.19:1 against white. [Axe results](../../references/recovery/homepage/final/after/accessibility.json) · [Contrast measurements](../../references/recovery/homepage/final/after/contrast.json)

## Approval decisions and limits

- Review the Pokhara photographic composition and crop, the transparent horizontal lockup, the orange actions, the illustrated shortcuts and the card density. The desktop comparison applies saved marketplace patterns with original Ghumioo branding and content. The source CSS viewport and market are unknown.
- Review the compact phone and tablet layouts as Ghumioo adaptations. Visual fidelity to a same-role Klook mobile or tablet homepage remains unverified. The verification covers Chromium with emulated phone touch. Physical devices, Safari, Firefox and screen readers remain outside this run.
- Review the three trip ideas as editorial campaigns while offers are in development. Real rooms and activity photographs are still needed for several fixture cards. Example pricing and preview links remain disclosed. [Media inventory and requests](10_IMAGE_REQUIREMENTS.md)

The recovery Markdown, tracker and approved Attraction Tickets design contract are eligible for version control through narrow ignore exceptions. The screenshot and comparison archive stays local under `references/recovery/homepage/final/`.
