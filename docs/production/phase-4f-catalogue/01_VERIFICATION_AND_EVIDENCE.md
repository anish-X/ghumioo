# Phase 4F verification and evidence

Verification used the existing clean-copy Phase 4B harness, Node 26.8.2 and PostgreSQL 18.6. The harness loaded a synthetic database through the ordered migration ledger, applied existing runtime grants, ran the production build and loopback server, and disposed of its local clusters. No production credentials or hosted jobs were used. [Harness](../../../scripts/verify-phase4b.sh)

## Commands

```bash
{ git diff --name-only -z; git ls-files --others --exclude-standard -z; } \
  | rg -a --null-data '\.(tsx?|mjs)$' \
  | xargs -0 node node_modules/eslint/bin/eslint.js
node node_modules/next/dist/bin/next typegen
node node_modules/typescript/bin/tsc --noEmit
node node_modules/vitest/vitest.mjs run tests/unit/supplier-listings.test.ts
git diff --check

PHASE4B_WEBSITE_CONTENT_FIXTURES=true bash scripts/verify-phase4b.sh integration \
  tests/integration/catalogue-acceptance.test.ts tests/integration/release-migrations.test.ts \
  tests/integration/supplier-documents.test.ts tests/integration/website-content.test.ts

PHASE4B_WEBSITE_CONTENT_FIXTURES=true bash scripts/verify-phase4b.sh browser \
  supplier-listing-publication.spec.ts

bash scripts/verify-phase4b.sh integration tests/integration/catalogue-acceptance.test.ts
```

## Results

| Check | Evidence |
| --- | --- |
| Static checks and unit tests | Scoped ESLint, Next route type generation, TypeScript and whitespace checks passed. All **16** existing supplier listing unit assertions passed. [Unit suite](../../../tests/unit/supplier-listings.test.ts) |
| Fixture builds and integration | Webpack generated **130** static pages. The combined PostgreSQL run passed **10** tests across the catalogue, migration, supplier document and website editorial suites. It checked the fresh 001–042 ledger and repeatable upgrade through 042. Integration build ID `rEI5tZ2YNAxUkf0otesRb`. [Integration log](/tmp/ghumioo-phase4b-evidence.aZYnKb/integration.log) |
| Chromium | **1** scenario passed with two representative listings, a Kathmandu stay and Pokhara attraction ticket. The supplier exercised the existing form, review and canonical page flows. Checks covered sample separation, destination scope, category and global search, stale slug redirect, feature flag closure, suspension, independent operator moderation and withdrawal history. CSS viewport overflow checks ran at 390, 768 and 1440. Touch and visible focus were exercised at 390. Axe covered the mobile destination supplier section and both representative details. Browser build ID `h8HSRH_v27VncOWmNIOXO`. [Browser log](/tmp/ghumioo-phase4b-evidence.B5485i/playwright.log) · [Destination supplier card](evidence/destination-supplier-390.png) · [Attraction supplier section](evidence/attraction-tickets-landing-390.png) |
| Final default build and catalogue tests | Webpack passed with editorial and supplier listing flags closed at build time. `/` and `/help` prerendered. All **3** catalogue tests then passed with synthetic supplier listings enabled on loopback. The run checked a date earlier than today on an otherwise current listing and verified both price and name continuation. Final build ID `oKlQ820D3FT_kYrfHEURy`. [Final build log](/tmp/ghumioo-phase4b-evidence.FI8RBa/build.log) · [Final catalogue log](/tmp/ghumioo-phase4b-evidence.FI8RBa/integration.log) |

The published test business names, photos and prices in these captures are synthetic journey data. Existing imagery was reused from a local fixture. The navigated pages were compared with the accepted card and destination layouts. The new supplier section uses the existing results card and separates the destination’s example collections with a sample label.

The 31-row synthetic workload established that one supplier scope returned 24 listings on page one and seven on page two with no duplicates. Production database latency, load and plan costs remain unmeasured. The complete `/tmp` logs are temporary. Counts, build IDs and the two reviewed captures are retained here.

The focused runs recorded no test failures. Production CDN behavior, genuine supplier data, real capacity or reservations, production query plans, historical public archives, unexercised browser combinations and physical devices remain outside the verification scope. The compatibility tests exercise the existing local Phase 4D and 4E boundaries. No hosted rollout was requested.
