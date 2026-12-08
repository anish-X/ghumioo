# Phase 5B.1 architecture

Phase 5B.1 connects submitted Travel Bidding revisions to individual supplier opportunities in the isolated PostgreSQL test environment. A request can have up to fourteen canonical service lines. Every grant authorizes one line, one supplier organization and one exact revision. A hotel grant and a transport grant from the same request can have different destinations, quantities and recipients.

- Domain policy and the projection schema live in [opportunity contract](../../src/features/opportunities/contract.ts).
- [Opportunity services](../../src/server/opportunities/) read the submitted request and approved supplier revisions, evaluate matching, record consent, and enforce issuance and access.
- [Migration 008](../../db/migrations/008_travel_opportunities.sql) adds two tables and three operation keys. [Runtime privileges](../../db/runtime-grants.sql) allow inserts and narrowly scoped updates to withdrawal and revocation fields. Existing request and application records and legacy scope remain readable.
- Customer consent appears on the submitted request detail in the isolated harness. Operators reach matching through Platform operations. Authorized supplier owners and admins reach Opportunities through their workspace. Routes and ownership are recorded in the [route map](../ROUTE_MAP.md).
- The customer and supplier wizards share compact category selection and in-flow actions. The service location editor now accepts an explicit destination per category in the existing service-line format.

The traveller and supplier brochures and original prototype describe customer offer requests and supplier participation. The Phase 5A.1 authentication and Phase 5A.2 data contracts govern how those roles access this milestone. The Phase 5B plan remains the roadmap for the separate quotation and availability stages. [Product requirements](../PRODUCT_REQUIREMENTS.md) · [Phase 5B plan](88_PHASE_5B_MATCHING_AND_QUOTATIONS_PLAN.md)

The test policy uses exact catalogue IDs, an explicit consent decision, a short grant window and owner/admin recipient roles. These defaults require owner review before any public activation. The installed 21st catalog CLI was unavailable in the offline environment. The screens reuse the existing Ghumioo workspace, navigation, forms and typography.
