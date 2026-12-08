# Phase 5A.1 completion report

## Normal-development verification

On 5 December 2026, Chromium exercised `pnpm dev` at `http://localhost:3000`, the regular project-owned PostgreSQL database and the loopback mailbox at `http://127.0.0.1:8025/`. The records used disposable `example.test` addresses and locally provisioned roles.

- The normal registration page worked while the inbox was offline. The pending page presented the entered address, resend cooldown and recovery instructions. The worker retried after SMTP startup. The message appeared in the inbox and its link opened the explicit confirmation screen in a separate browser context. Password creation verified the address and normal sign-in opened My profile. A second run checked the typo suggestion, allowed the full resend cooldown to elapse, received the replacement message and showed the expired-or-used error for the superseded link. A separate password reset run received the reset link in the local inbox, revoked the previous browser session, rejected the old password and accepted the new one.
- The supplier registration started at **Become a Supplier**, corrected the pending address on touch, received the new message and carried intent through verification and sign-in. The supplier saved a draft in the normal environment. A customer created a private Travel Bidding draft in the same environment.
- A separately verified reviewer signed in through the normal flow after an audited local role grant. The reviewer opened the protected queue and provisioned eligible local supplier organizations. The supplier entered through **Partner sign in**, chose a workspace, switched organizations and opened the team area. Another customer received a 404 before membership, then redeemed a real SMTP invitation from the mailbox.
- Normal development maintained its independent closed submission gates. Successfully submitted supplier requests, corrections, approvals and workspaces use the separate PostgreSQL/browser test environment with the explicit supplier gate. Matching and quotations remain gated on acceptance of Phase 5A.1.

## Browser evidence

The local review checked registration at 1440, 768, 390 and 320 CSS pixels, keyboard order and touch navigation. Targeted WCAG 2.0/2.1 A/AA axe scans of the normal pending correction, private draft, review queue, supplier workspace and team screen reported zero violations. The account UI reuses the existing layout and brand tokens. Saved references did not contain same-role measurements for authentication. Phone and tablet checks use Chromium viewport and touch emulation.

| Journey | Captures |
|---|---|
| Registration and outage | [Desktop registration](../../references/recovery/authentication-recovery/01-register-1440.png), [pending with SMTP offline](../../references/recovery/authentication-recovery/02-pending-mail-offline-1440.png), [redacted inbox after retry](../../references/recovery/authentication-recovery/03-delivered-local-inbox-redacted.png) |
| Confirmation and sign-in | [Cross-device confirmation](../../references/recovery/authentication-recovery/04-confirm-cross-device.png), [verified sign-in](../../references/recovery/authentication-recovery/05-verified-sign-in.png), [customer profile](../../references/recovery/authentication-recovery/06-customer-dashboard.png) |
| Responsive registration | [768 px](../../references/recovery/authentication-recovery/07-register-768.png), [390 px](../../references/recovery/authentication-recovery/07-register-390.png), [320 px with keyboard focus](../../references/recovery/authentication-recovery/07-register-320.png), [320 px pending](../../references/recovery/authentication-recovery/14-pending-320.png), [tablet reset](../../references/recovery/authentication-recovery/15-tablet-reset-password.png) |
| Partner and customer handoffs | [Address correction](../../references/recovery/authentication-recovery/08-change-pending-address-390.png), [supplier draft](../../references/recovery/authentication-recovery/09-supplier-application-390.png), [private travel draft](../../references/recovery/authentication-recovery/10-private-travel-draft-768.png) |
| Platform and supplier | [Review queue](../../references/recovery/authentication-recovery/11-review-queue-1440.png), [eligible workspace](../../references/recovery/authentication-recovery/12-supplier-workspace-390.png), [team](../../references/recovery/authentication-recovery/13-supplier-team-390.png) |

The inbox capture masks the message body. The other captures use disposable labels and omit entered passwords, authentication secrets and link fragments.

## Regression results

| Command | Result |
|---|---|
| `pnpm lint` | Passed |
| `pnpm typecheck` | Passed |
| `pnpm test` | 61 passed |
| `pnpm build --webpack` | Passed |
| `pnpm test:integration` | 20 passed across three persisted integration suites |
| `pnpm test:foundation:browser` | 9 passed across foundation, customer bidding and supplier suites |
| `pnpm exec playwright test --workers=4` | 146 passed with the anonymous storefront server |

The persisted checks exercised pending records, duplicate requests, discarded pre-proof credentials, scanner-safe GETs, concurrent confirmation, replay, expired and replaced tokens, email change, reset and session revocation, invalid credentials, suspension, PostgreSQL rate limiting, authorization and tenant separation. An isolated supplier run verified submitted applications, corrections and approval through the normal reviewer interface. The regression harness uses a unique supplier display name per run so persisted fixtures do not collide. Stays regression assertions wait for search clearing and select the route-specific streamed description.

## Release dependencies

The normal owner journey uses actual local email and persisted identities. Public rollout still requires a verified sending domain, production SMTP and DNS configuration, provider-side bounce and complaint monitoring, a long-running worker, real delivery checks and administrator MFA. The production operations gate remains closed until MFA enforcement is available. Production HTTPS and trusted ingress behavior need verification in the deployed environment.

[Owner testing guide](90_PHASE_5A1_OWNER_TESTING.md) · [Authentication architecture and threat model](89_PHASE_5A1_AUTHENTICATION_RECOVERY.md) · [Production email checklist](91_PHASE_5A1_TRANSACTIONAL_EMAIL.md)
