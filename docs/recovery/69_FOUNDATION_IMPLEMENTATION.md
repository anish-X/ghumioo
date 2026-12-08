# Phase 4A marketplace foundation implementation

**4 December 2026, Nepal time.** The storefront remains open to anonymous visitors. The account menu uses a session-aware state on desktop and in the mobile navigation sheet. Login, registration, verification resend, password recovery, profile editing and sign-out use the existing Ghumioo controls. Registration requires verification and signing in uses a seven-day database session with no session-cache shortcut. Password recovery revokes existing sessions. The web process needs its restricted PostgreSQL connection and SMTP configuration, while anonymous storefront operation can run without account configuration.

The platform operator creates a supplier with a verified owner. That owner can issue invitations for organization administrators and members, update those roles and revoke access. Organization administrators can manage members within their own organization. Invitation codes are displayed once to the issuer for private sharing and expire after 48 hours. The intended recipient enters the code while signed in to the matching verified email. Platform verification, eligibility, organization status and customer account status are separate actions with audit entries. Supplier onboarding, ownership transfer, agency operations and commercial workflows remain future milestones.

Bus Rentals and the Travel Bidding entry continue to use the existing charter serializer and server catalogue. A validated return path carries known stops, Nepal-local date and time, group and luggage counts, vehicle class, itinerary intent and optional canonical charter ID. The destination is rebuilt before auth and validated again on the returned route. Unknown or repeated fields, invalid catalogue IDs and unsupported values cannot introduce private notes or contact fields. The Travel Bidding status page continues to show that request submission is unavailable. No trip request or quotation is persisted.

## Batch checkpoints

| Batch | Checkpoint |
| --- | --- |
| A | Stack selection, module boundary, identity and tenancy policy documented. |
| B | Provider and marketplace migrations, least-privilege runtime grants, bootstrap and dedicated test setup. |
| C | Account entry, verified email, database sessions, profile and password recovery wired. |
| D | Supplier creation, invitations, role and status changes, and audit implemented under transactional authorization. |
| E | Charter return validation, completed database and browser checks, local evidence and the Phase 4B plan. |

[Architecture](66_MARKETPLACE_FOUNDATION_ARCHITECTURE.md) · [Database and setup](67_DATABASE_SCHEMA_AND_MIGRATIONS.md) · [Authorization matrix](68_AUTHORIZATION_AND_TENANCY_CONTRACT.md) · [Verification](70_FOUNDATION_SECURITY_AND_QA.md) · [Phase 4B plan](71_PHASE_4B_CUSTOMER_BIDDING_PLAN.md)
