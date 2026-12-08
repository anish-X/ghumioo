# Phase 4A authorization and tenancy contract

For the current customer bidding publication, administrative oversight and payment-gated contact authorization policy, see the [automatic anonymous quotation architecture](142_AUTOMATIC_ANONYMOUS_QUOTATION_ARCHITECTURE.md#authorization-policy).

A user can edit their customer profile and hold memberships in multiple organizations. A platform administrator grant is a separate database record provisioned through the migration credential after verifying the account and operator identity. Public registration accepts name, email and password. A supplier owner starts with a pending supplier profile. Eligibility depends on active organization status, verification and an explicit eligibility decision.

| Operation | Customer | Active member | Organization admin | Organization owner | Platform administrator |
| --- | --- | --- | --- | --- | --- |
| Read or edit personal profile | Self | Self | Self | Self | Self |
| List organizations and read private workspace | Active memberships | Own workspace | Own workspace | Own workspace | Only via membership |
| Redeem invitation | Verified email must match an unexpired, pending invitation | Same | Same | Same | Same |
| View and manage the member roster and invitations | Denied | Denied | Member-level only | Member and admin | Only via permitted membership |
| Change organization roles | Denied | Denied | Denied | Promote or demote member/admin | Only via ownership |
| Revoke owner or transfer ownership | Denied | Denied | Denied | Denied | Denied |
| Create supplier with a verified owner | Denied | Denied | Denied | Denied | Allowed and audited |
| Review supplier verification and commercial eligibility | Denied | Denied | Denied | Denied | Allowed and audited |
| Suspend or reinstate organization | Denied | Denied | Denied | Denied | Allowed and audited |
| Suspend or reinstate customer account | Denied | Denied | Denied | Denied | Allowed and audited for non-platform accounts |
| Read platform supplier directory | Denied | Denied | Denied | Denied | Allowed and audited |

Services resolve the session from its signed cookie with Better Auth, then check PostgreSQL session expiry, account status and email verification under row locks. The actor owns only their profile. Privileged operations lock the organization before checking scope and writing related rows. An inactive organization or revoked membership denies direct reads and writes. Invitation acceptance is scoped to the signed-in account's verified email, serialized with organization mutations and committed with the membership and audit event. Revoked membership blocks tenant access immediately after commit. Account suspension revokes sessions and blocks new ones at the database boundary. Supplier reinstatement restores organization access but eligibility remains ineligible until reviewed.

Server Actions use the App Router's same-origin protection and repeat resource-level checks. Approved auth endpoints additionally check the canonical Origin on POST and restrict accepted paths and callbacks. Auth throttling is database-backed and uses the IP header overwritten by a trusted ingress. Invitation attempts are limited per authenticated account. Protected profile responses are private and uncached. Workspace and platform routes require live authorization even when their URLs are entered directly.

| Route | Access |
| --- | --- |
| `/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password` | Public entry, verification instruction and password recovery |
| `/account` | Active, verified account; self-owned profile |
| `/account/organizations` | Active, verified account; scoped list and code redemption |
| `/account/organizations/[id]` | Active membership in that active organization |
| `/operations/foundation` | Explicit platform administrator |
| `/api/account/session` | Private, uncached authentication boolean; anonymous response supported |
| `/custom-trips`, `/trips`, `/account/saved` | Public entry or availability status |

Audit entries store stable IDs, event timestamps, action and constrained status/role metadata. The runtime role can append events and cannot read, update, truncate or delete them. The database also rejects ordinary updates, deletes and truncation. Operational reads require a separate read-only access grant and should be tracked outside the application. Set retention, protected archive procedures and deletion exceptions with the data owner before accepting real suppliers or applicants.
