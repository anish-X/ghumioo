# Ghumioo Engineering and Design Constitution

## Project

Ghumioo is a Nepal-first multi-category travel marketplace connecting travellers, suppliers and travel agencies.

The product scope includes direct booking, customer travel bidding, Become a Supplier, supplier management, B2B quotations and a commission-plus-subscription revenue model. Preserve these requirements and all 14 dedicated category routes as the marketplace grows.

Option B is approved. Reconstruct the storefront presentation in scoped stages within the existing architecture.

## Instruction hierarchy

1. Follow the user's approved scope and Ghumioo's product, brand and accessibility requirements. Preserve the existing architecture, Nepal-focused content, original implementation and licensed imagery.
2. Use observed public Klook marketplace patterns as the primary visual reference for the customer-facing page role. Apply the approved [Attractions pilot contract](docs/audit/11_REVISED_DESIGN_CONTRACT.md) for its documented Ghumioo adaptations.
3. Use the [design system](docs/DESIGN_SYSTEM.md) and [component inventory](docs/COMPONENT_INVENTORY.md) for current primitives and provisional choices. A shared token or previously shipped layout does not establish visual approval.
4. Use generic frontend-design skills and library defaults for craft within the approved layout, hierarchy and density.

Read the relevant [product requirements](docs/PRODUCT_REQUIREMENTS.md), [route map](docs/ROUTE_MAP.md) and [recovery tracker](docs/RECOVERY_PROGRESS.md). The original prototype and brochures under `references/product/` inform product intent.

## Design Rules

- White-first, photography-driven travel marketplace.
- Use Ghumioo's orange, navy, blue, yellow and pink brand palette.
- Use restrained accent colours.
- Maintain strong visual hierarchy and generous whitespace.
- Do not overcrowd screens.
- No unnecessary gradients, decorative badges or floating cards.
- No glassmorphism, excessive shadows or unnecessary animations.
- No generic SaaS dashboard styling on customer-facing pages.
- Do not use emoji as primary navigation icons.
- All 14 categories must have dedicated landing pages.
- Category pages must use appropriate search and booking controls.
- Mobile layouts must be intentionally designed, not merely scaled down desktop layouts.

## Engineering Rules

- Next.js App Router, TypeScript, React and Tailwind CSS.
- Use accessible UI primitives where appropriate.
- Prefer server components unless client interaction requires otherwise.
- Reuse shared components and design tokens.
- Separate domain logic from presentation.
- Use a modular monolith architecture.
- Avoid premature abstractions and unnecessary dependencies.
- Validate all untrusted input.
- Enforce authorization and supplier data isolation server-side.
- Never fabricate reviews, scarcity, discounts or availability.
- Keep development fixtures explicitly labelled and separate from production data and workflows. A fixture-backed route does not establish production readiness.
- Destination, category and product cards link to their respective canonical routes with the intended entity. A preview may supplement that link. An inline panel, modal, anchor or category fallback does not complete a destination or product journey. If the canonical route is missing, mark the gap and preserve working preview behavior within scope. Keep new canonical routes in their own authorized work.

## Implementation Workflow

1. Identify the scoped route, page role, user journey and current behavior. Read the applicable contract and evidence.
2. Implement only the authorized milestone. Use scoped component variants when a shared change would affect unrelated routes.
3. Run type checks, linting and relevant tests for application changes.
4. Verify each implementation milestone in the browser. Exercise the intended journey from its normal entry point, including destination URLs, keyboard and touch, focus and relevant empty or invalid states. Capture the affected layouts and interaction states at relevant desktop, tablet and phone sizes with Playwright.
5. Review the visuals against the same-role baseline and record screenshots, functional results, intentional adaptations and remaining gaps in the [recovery tracker](docs/RECOVERY_PROGRESS.md).

## Reference Fidelity

- Use saved captures in [references/klook](references/klook/) and [references/audit/klook](references/audit/klook/), the [live audit](docs/audit/03_KLOOK_LIVE_REFERENCE_AUDIT.md), [measurements](docs/audit/04_KLOOK_DESIGN_MEASUREMENTS.md) and user-provided screenshots. Record the role, route, UI state, date, market and viewport when known. Match CSS viewport and input context for comparisons.
- Label reference findings as measured, observed, inferred or unavailable. Record provisional design decisions and approved Ghumioo adaptations separately. An indexed page or screenshot can support visible structure within its limits. Computed values and interaction claims require corresponding evidence.
- Keep Attractions measurements scoped to the evidenced landing and component roles. Homepage, hotels, rentals, product details and other roles require their own evidence. If a reference is inaccessible, document the gap and use saved or user-provided evidence where available. Closest-pattern adaptations stay provisional unless explicitly approved for that role.
- Preserve approved presentation and working interactions outside the current milestone. Maintain Ghumioo's original design expression while applying evidenced marketplace patterns.

## Token Efficiency

- Do not repeatedly read the original brochures.
- Never load embedded Base64 images into model context.
- Do not repeatedly investigate the same external reference pages.
- Use saved reference documentation and screenshots.
- Load only relevant skills and files.
- Avoid unnecessary subagents and MCP calls.
- Keep responses concise and focused on changes, tests and blockers.
- Do not implement unrelated features.
- Update project documentation after approved architectural decisions.

## Definition of Done

A milestone is complete when both its functional browser checks and visual verification are recorded, with responsive behaviour, accessibility and relevant tests verified. State the actual scope reached, including fixture-only, preview-only or unverified behavior.

Do not mark placeholders, mock payments or simulated booking confirmations as production-ready functionality.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
