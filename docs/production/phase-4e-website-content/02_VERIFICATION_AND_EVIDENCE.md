# Local verification and evidence

The verification used the clean-copy Phase 4B harness with Node.js 26.8.2, Next.js 16.4.6, PostgreSQL 18.6 and isolated synthetic accounts. The harness built the application without workspace environment files, then provisioned disposable databases with separate migration, runtime and provisioning identities. It shut down and removed the clusters. All application and mail traffic used loopback. Automatic Playwright video, trace and failure screenshots were disabled for the authentication flow. The saved views show only the editorial workspace or public page bodies and contain synthetic text. [Harness](../../../scripts/verify-phase4b.sh) · [Browser configuration](../../../playwright.foundation.config.ts)

## Commands and results

```bash
{ git diff --name-only -z; git ls-files --others --exclude-standard -z; } \
  | rg -a --null-data '\.(tsx?|mjs)$' \
  | xargs -0 node node_modules/eslint/bin/eslint.js
node node_modules/next/dist/bin/next typegen
node node_modules/typescript/bin/tsc --noEmit
bash -n scripts/verify-phase4b.sh
git diff --check

PHASE4B_WEBSITE_CONTENT_FIXTURES=true bash scripts/verify-phase4b.sh integration \
  tests/integration/website-content.test.ts tests/integration/release-migrations.test.ts

PHASE4B_WEBSITE_CONTENT_FIXTURES=true bash scripts/verify-phase4b.sh browser \
  website-content.spec.ts supplier-listing-publication.spec.ts

PHASE4B_WEBSITE_CONTENT_FIXTURES=true bash scripts/verify-phase4b.sh browser \
  website-content.spec.ts
```

| Check | Recorded result |
| --- | --- |
| Scoped checks | ESLint, Next route type generation, TypeScript, Bash syntax and Git whitespace checks passed. |
| Fixture production build | Webpack passed and generated 130 static pages. Fixture routes `/`, `/help` and category landings use request-time rendering, with separate protected editor and preview routes. Final browser build ID `cxF4YH7ztj_kWZrw4ZQW0`. [Final build log](/tmp/ghumioo-phase4b-evidence.zOkBjv/build.log) |
| Closed production build | A temporary source copy with an empty environment and `GHUMIOO_WEBSITE_CONTENT_FIXTURES=false` ran `node node_modules/next/dist/bin/next build --webpack`. Webpack passed and generated 130 static pages. `/` and `/help` were static. Category landing rendering followed the existing catalogue path. Build ID `pmbhut1O4p42r5hIcpfKC`. [Closed build log](/tmp/ghumioo-phase4e-closed.oRtPXN/build.log) |
| PostgreSQL | **4 passed**. Two editorial cases exercised public fallback, draft denial, immutable storage, strict field validation, live grant revocation, publish and restore, stale writes and audit metadata. The two migration cases exercised fresh 001–042, ordered 039→040→041→042, repeat application, historical UTF-8 data and existing restricted runtime grants. Build ID `-3ICl16ykDkfqTNmUnO-u`. [Integration log](/tmp/ghumioo-phase4b-evidence.W0MV1a/integration.log) |
| Supplier listing Chromium | **1 passed** in the combined browser run. A supplier submitted a stay and a ticket through the existing review queue. The scenario checks moderated listing visibility, original sample labels, listing images, canonical detail, search, category discovery and withdrawal. [Combined log](/tmp/ghumioo-phase4b-evidence.obGzeF/playwright.log) · [Scenario](../../../tests/foundation-browser/supplier-listing-publication.spec.ts) |
| Editorial Chromium | **1 passed** in the final focused run. The operator opened the workspace, validated and saved Nepali copy, verified private preview and published, reverified after expired recent assurance, restored a prior homepage revision and published category and Help changes. The test verified publication in a separate viewer, all 14 category paths, Attraction Tickets metadata and search and the fixed Help link. [Final browser log](/tmp/ghumioo-phase4b-evidence.zOkBjv/playwright.log) · [Scenario](../../../tests/foundation-browser/website-content.spec.ts) |

The service tests used the existing disposable operator mode. Chromium used a localhost origin and a virtual WebAuthn authenticator to exercise the application's enrollment and verification flow. The editor used real server actions and PostgreSQL transactions. Hosted RBAC, cache and CDN behavior, physical authenticators and production traffic remain outside these results. The category browser test opens all 14 landings and publishes edits to Attraction Tickets as the representative category.

## Corrections during verification

- The sandboxed build could not obtain the TypeScript configuration subprocess output. The clean harness built successfully with local subprocess and loopback access enabled. [Initial build log](/tmp/ghumioo-phase4b-evidence.ss44YZ/build.log)
- The first PostgreSQL run found a streamed 200 for a denied preview because the segment loading boundary started sending the response before authorization finished. Removing the boundary allowed the fallback response to carry a 404. The denial assertion also checks that no draft text appears in the body. Existing private link and form pending indicators remain. [Initial integration log](/tmp/ghumioo-phase4b-evidence.WgC8V5/integration.log)
- Initial browser runs found assertions that treated the restoration label and its date as a single text node. The page already displayed the restored revision as current. The final scenario locates the publication history row and verifies the restored copy on the public homepage. Screenshot review also found a native form reset that returned selects to their first option after submission. The editor now preserves controlled values on validation and save, and the scenario checks both selections. [First browser log](/tmp/ghumioo-phase4b-evidence.obGzeF/playwright.log)

## Sanitized evidence

The editor captures were reviewed against the existing operations shell. The controls stack at 390 CSS pixels and use two columns when space permits. Keyboard focus and traversal and touch actions passed in the 390 CSS pixel flow. Scoped axe against WCAG 2 and 2.1 A/AA rules and document overflow checks passed at all three widths. The mobile homepage captures show built-in content before publication and the private preview of the long Nepali test input on the alternate approved image. [Editor 390](evidence/editor-390.png) · [Editor 768](evidence/editor-768.png) · [Editor 1440](evidence/editor-1440.png) · [Homepage baseline 390](evidence/homepage-baseline-390.png) · [Private preview 390](evidence/homepage-preview-390.png)

Extracts retained from the PostgreSQL and Chromium logs show the successful counts. The referenced `/tmp` logs remain temporary.

```text
Test Files  2 passed (2)
     Tests  4 passed (4)
✓  a supplier publishes a stay and a ticket through the shared review queue (26.9s)
✓  passkey operator edits, previews, publishes and restores synthetic website content (13.5s)
1 passed (14.1s)
```
