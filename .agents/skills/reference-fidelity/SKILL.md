---
name: reference-fidelity
description: Implement or visually verify a Ghumioo screen against approved Klook screenshots when the task requests reference fidelity or names a screenshot as its visual baseline.
---

# Reference fidelity

1. Identify the target route, page role and UI state. Read the [live audit](../../../docs/audit/03_KLOOK_LIVE_REFERENCE_AUDIT.md) and open the relevant [live captures](../../../references/audit/klook/), [approved captures](../../../references/klook/) or user-provided screenshots. Record provenance, date, market, CSS viewport, input mode and visible state where known.
2. Let observed public Klook patterns guide storefront hierarchy, alignment, density, media ratios and interaction structure. Apply the documented Ghumioo product, brand and accessibility adaptations. Refer to the [approved Attractions contract](../../../docs/audit/11_REVISED_DESIGN_CONTRACT.md) for that pilot. Use the [instruction hierarchy](../../../AGENTS.md#instruction-hierarchy) when a local default or generic skill points elsewhere.
3. Distinguish measured geometry, visual observations, inferences, unavailable evidence and intentional adaptations. Label local guesses provisional. Attractions measurements apply only to the evidenced roles. If a comparable role is inaccessible, use saved evidence or user screenshots if available. A closest-pattern analogy needs explicit approval for a fidelity claim on another role. Report missing measurements or states as unverified.
4. For implementation milestones, use [Playwright CLI](../playwright-cli/SKILL.md) or repository Playwright tests to verify the normal route and every affected journey, including primary card links where applicable. Capture corresponding states at the contract's desktop, tablet and phone sizes. Match touch emulation for the 390 px touch baseline and account for campaign or content differences.
5. Compare landmarks and responsive behavior side by side, record both visual and functional results in the [recovery tracker](../../../docs/RECOVERY_PROGRESS.md), and report unverified areas. For review-only tasks, record findings within the review scope.
