# Applied infrastructure controls

## Neon

Read-back for `jolly-night-27680027` in `aws-ap-southeast-1`.

| Setting | Before | After |
| --- | --- | --- |
| Defaults | 0.25–8 CU | 0.25–0.5 CU |
| Staging `ep-aged-grass-bi0yj1zd` | 0.25–8 CU | 0.25–0.5 CU |
| Production `ep-muddy-bar-bian8sh3` | 0.25–8 CU | 0.25–1 CU |
| Billing-period quota | 252,000 weighted compute seconds | 252,000 weighted compute seconds |
| History retention | 21,600 seconds | 604,800 seconds |
| Staging and production protection | Unprotected | Protected |
| Suspend timeout | 0 | 0 |

Existing endpoints explicitly retained 8 CU after the defaults update until individually updated. Neon uses 0 for the provider default, and both endpoints showed suspension approximately five minutes after last activity. Seven days is the configured maximum retention. The available historical interval remains unverified, and discarded history cannot be recovered by extending retention. The 70 CU-hour quota is shared across staging and production. Exhaustion can interrupt both, including account services. At $0.106/CU-hour its full compute component is approximately $7.42, excluding storage, history and other charges. The hourly project API reported 415 and 31 CU-seconds across the 05:00 and 06:00 UTC samples, about 0.124 CU-hours or $0.013 at the listed compute rate before any credits. These are cumulative provider samples that include ordinary usage. The invoice impact of seven-day retention is pending. [Scale to zero](https://neon.com/docs/introduction/scale-to-zero) · [Neon plans](https://neon.com/docs/introduction/plans)

Verified the sole owner as an organization and project administrator via the connector. Both branches subsequently passed SQL connection checks. The staging runtime continues to deny ledger and audit reads. Separate TLS 1.3 handshakes with hostname validation passed on staging direct and pooler and production direct. The connector role query uses its own transport and did not independently establish a pooled authenticated TLS session. Protected staging still redirects anonymous requests to Vercel Authentication. The Vercel connector denied an authenticated fetch, so a fresh Vercel-to-Neon sign-in smoke is pending. Protection occupies both Launch protection slots and blocks branch/compute deletion and reset. A later direct restore with a protected backup needs a verified plan for the two-slot limit. Protection itself grants no network isolation. [Neon protected branches](https://neon.com/docs/guides/protected-branches)

Organization MFA read-back is `require_mfa: false`. In the Neon Console, open the profile menu and the account's authentication/security settings or the linked identity provider's settings, verify MFA enrollment and test owner-controlled recovery from a second session. Then inspect the Neon organization settings for the organization-required MFA control. Keep the original logged-in session available while testing. The connector exposes neither enrollment status nor an organization MFA write, and the exact console toggle was not independently visible. Confirm the owner can still reach project branches and restore options before enforcement.

## Vercel

Project and team IDs were confirmed before the budget write. The monthly project budget is active at **$5**. CLI JSON read-back verified notifications at 50%, 75% and 100%, automatic production pause only at 100%, and no webhook. The team budget remains **$200** with pause off. Current-cycle project usage before the write was $0.22 before credits and discounts, alongside a separate $20 Pro seat charge. Vercel bills subscription, seats and separately billed items outside the metered threshold. Delayed usage reports and still-accessible previews can produce additional charges. A pause can make Ghumioo production unavailable at 100%, so recovery is to raise or disable the project pause after reviewing spend, and explicitly resume the project if paused. Verify actual recipient delivery privately in Spend Management. [Project budgets](https://vercel.com/changelog/set-budgets-for-projects-and-products-in-spend-management) · [Spend Management](https://vercel.com/docs/spend-management)
