# Launch Phase 1E execution status

16 December 2026, Nepal time. Intake was clean at `b40ec9c`, which already contains the Phase 1 recovery-recipient limit and 30-second auth/session function limits. Local changes in this checkpoint are independent of the protected staging candidate `4a58f562a14ff17fd5aed1d14a42336a44b53be8`, tree `e1c01b17d82521c85b2a9241d8baf5d2a8f7de9e`.

| Track | Status | Outcome |
| --- | --- | --- |
| A · Neon compute, retention, branch protection | Executed and verified | Project and staging 0.25–0.5 CU, production 0.25–1 CU, 252,000 CU-seconds retained, seven days configured, both branches protected. |
| A · Vercel budget | Executed and verified | Ghumioo project $5 with pause at 100%. Team budget $200, pause off. |
| A · Neon organization MFA | Owner action | Sole project owner/admin access confirmed through membership. Personal enrollment and independent recovery are unconfirmed. |
| B · Recovery rehearsal | Externally blocked | Live SQL preflight passed. No provider-selected PITR point or pre-compute isolation attestation. Zero temporary branches, computes or cleanup actions. |
| C · API controls | Implemented locally | Durable sign-in failure limiting, hosted registration global admission, existing IP and recipient policies, future Turnstile plan. |
| C · Vercel Firewall | Ready for Vercel's separate publish confirmation | Three staging-host log-only rate rules are staged. Active custom configuration remains absent. |
| D · Production domain | Executed on Vercel, Cloudflare action pending | Verified Vercel apex project attachment and verified 308 www entry. Public DNS and TLS are pending. Staging still resolves and requires Vercel Authentication. |
| E · Staging migration | Approval packet held | Candidate identities, four hashes and live 001–034 baseline verified. Execute rehearsal before requesting staging migration and grant approval. |
| F · Production accounts and finite email | Implemented locally and planned | Production setup procedure recorded. Separate, bounded production canary mode implemented. |
| G · Administrator authentication | Implemented locally | Canonical production WebAuthn opt-in and guarded offline enrollment/recovery. No hosted activation or role grant. |
| H · Supplier operations | Verified locally | Existing owner application and independent review remain the path for assisted onboarding. Restricted the legacy direct-organization helper to local use. |
| I · Limited contact policy | Verified locally | Existing gates retain independent email/mobile proof and allow drafts. |
| J · Tours & Experiences | Planned at product checkpoint | Supplier listing implementation resumes from the authorization, revision and media contract. Storefront inventory is still fixture-backed. |

Hosted database migrations, runtime grant changes, staging and production deploys, credential installation, administrator account or privilege provisioning, real email delivery, Sparrow calls, Sparrow token-file access, SMS delivery and public registration activation all had zero actions. No Git push. See the [infrastructure record](01_APPLIED_INFRASTRUCTURE_CONTROLS.md), [recovery gate](02_RECOVERY_AND_STAGING_APPROVAL.md), [DNS and firewall owner actions](03_API_SECURITY_AND_DOMAIN.md), [production activation sequence](04_PRODUCTION_ACCOUNT_ACTIVATION_PLAN.md) and [product checkpoint](05_ADMIN_SUPPLIER_AND_TOUR_PROGRESS.md).

Sparrow acceptance of the submitted IPv4 allowlist remains unverified. Ghumioo's database limits constrain its own workers. A stolen unrestricted provider token can make direct calls outside those controls. Continue the dedicated-token, prepaid limit, sender, carrier, pricing, MFA, alerts and revocation checks independently from the product work. [Provider checklist](../phase-1-infrastructure-and-accounts/02_SPARROW_DYNAMIC_IP_SECURITY.md)
