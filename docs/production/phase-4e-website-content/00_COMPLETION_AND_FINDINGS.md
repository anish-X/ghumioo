# Phase 4E website content management

## Objective and checkpoint

Phase 4E gives Ghumioo operators a small editorial workspace for routine copy changes within the existing operations shell. **The owner accepted the completed and verified synthetic workflow as a local-only milestone.** Production editorial permissions and hosted activation require separate authorization.

| Checkpoint | Record |
| --- | --- |
| Initial source | Clean local `main` at `d5e9d909b92650c1e932e31d2b8c7230928b9bad`. The cached `origin/main` reference matched. |
| Accepted Phase 4D | Implementation `87a31bcfa5a5212cc3326b4c62c53ccbaa96e496` and migration 041 were present. Phase 4D documentation is part of the initial source checkpoint. |
| Phase 4E implementation | `021b788a40e0715292fe3c2a76e34ee9e1b2e243`, including `042_website_content_fixtures.sql`. Evidence and build IDs are recorded separately. |

The editor covers the homepage, Help and the 14 existing category landings. It supports immutable drafts, private previews, immediate confirmed publication, publication history and restoration. Public requests use existing content until the page has a valid published revision. The implementation reuses Next.js server actions, the operations shell, Better Auth, the operator assurance flow, PostgreSQL, the audit stream and the existing marketplace rendering. [Content and security design](01_CONTENT_PUBLISHING_AND_AUTHORIZATION.md) · [Verification](02_VERIFICATION_AND_EVIDENCE.md) · [Phase 4D](../phase-4d-completion-report.md)

Editorial capabilities for hosted staff, scheduled visibility, unpublish, a separate review stage, arbitrary layout, uploads and broader informational pages are outside this local delivery. No dependency, hosted change or paid service was added. Commercial workflows and real supplier document collection retain their existing approval boundaries. [Release and owner decisions](03_RELEASE_COST_AND_OWNER_HANDOFF.md)

## File inventory

| Scope | Files |
| --- | --- |
| Schema, grant and fixture build | `db/migrations/042_website_content_fixtures.sql`, `db/runtime-grants.sql`, `.env.example`, `next.config.ts` |
| Editor routes | `src/app/(operations)/operations/foundation/website-content/page.tsx`, `src/app/(operations)/operations/foundation/website-content/[target]/page.tsx`, `src/app/(operations)/operations/foundation/website-content/[target]/preview/[revision]/page.tsx` |
| Shell and form | `src/app/(operations)/operations/foundation/layout.tsx`, `src/components/operations/navigation.tsx`, `src/components/accounts/mutation-form.tsx`, `src/components/editorial/fields.tsx`, `src/features/editorial/fields.ts` |
| Editorial service | `src/features/editorial/contract.ts`, `src/server/editorial/environment.ts`, `src/server/editorial/content.ts`, `src/server/editorial/actions.ts`, `src/server/auth/return-path.ts`, `src/server/database/audit.ts` |
| Public route entry points | `src/app/(marketplace)/page.tsx`, `src/app/(marketplace)/help/page.tsx`, `src/app/(marketplace)/categories/[category]/page.tsx` |
| Shared preview and public rendering | `src/features/editorial/home-view.tsx`, `src/features/editorial/help-view.tsx`, `src/features/editorial/category-view.tsx`, `src/components/marketplace/discovery-layout.tsx` |
| Category presentation | `src/features/catalogue/charters/pages.tsx`, `src/features/catalogue/experiences/landing.tsx`, `src/features/catalogue/leisure/pages.tsx`, `src/features/catalogue/rentals/pages.tsx`, `src/features/catalogue/stays/pages.tsx`, `src/features/catalogue/tickets/pages.tsx`, `src/features/catalogue/transport/pages.tsx` |
| Verification | `scripts/verify-phase4b.sh`, `tests/integration/release-migrations.test.ts`, `tests/integration/website-content.test.ts`, `tests/foundation-browser/website-content.spec.ts` |
| Documentation | `.gitignore`, `docs/ROUTE_MAP.md`, `docs/RECOVERY_PROGRESS.md`, this report, its three companion records and the screenshots linked from the verification record. |
