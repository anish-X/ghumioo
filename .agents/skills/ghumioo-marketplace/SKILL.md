---
name: ghumioo-marketplace
description: Apply Ghumioo product rules when changing category discovery, inventory, pricing, booking, supplier operations, customer bidding, or agency B2B quotations.
---

# Ghumioo marketplace

Read the relevant section of the [product requirements](../../../docs/PRODUCT_REQUIREMENTS.md). Use the [route map](../../../docs/ROUTE_MAP.md) for category labels, canonical slugs and workspace access. Use the [recovery tracker](../../../docs/RECOVERY_PROGRESS.md) for the active slice and its dependencies. Follow the [project instruction hierarchy](../../../AGENTS.md#instruction-hierarchy).

- Preserve the fourteen canonical categories and their dedicated landing routes. Use the relevant inventory and price model for each service. Validate dates, capacity, availability, eligibility, price units, totals and applicable conditions server-side before confirmation.
- Give destination, category and product cards a primary link to the canonical route for the named entity. A preview can supply additional context. If the canonical route is missing, record the gap and keep any preview explicit. Preserve current behavior and leave route delivery to the authorized slice.
- Enforce ownership, organization roles and supplier isolation server-side. Preserve listing and booking history when supplier inventory changes. Apply agreed commission, settlement and subscription rules.
- Keep direct booking, private traveller offers and agency RFQs distinct. Preserve service lines and quantities for agency awards. Scope quotes, revisions and negotiation to authorized parties. Bind acceptance to the exact valid offer version and scope, recheck availability, and make booking conversion safe to retry.
- Verify the affected flow in the browser through its normal entry points and include visual evidence as part of the milestone. Check relevant sold-out, stale price, expired offer, duplicate submission and access cases. Keep development fixtures separately sourced and labelled. Report fixture and preview coverage as such and verify real data and server guarantees before claiming production readiness.
