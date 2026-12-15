# Independent Phase 6.3R.3A acceptance audit

Reviewed 15 December 2026, Nepal time. Evidence includes the ten owner-held Phase 3A reports, the accepted 2C.1 packet, the source diff from `ccfbfad`, isolated tests and fresh signed-out HTTPS and Chromium checks. Hosted browser and inbox actions below are attributed to their original observers. Test evidence is in the [verification ledger](10_REGRESSION_AND_VERIFICATION_EVIDENCE.md).

| Requirement | Evidence and disposition |
| --- | --- |
| Hosted customer and supplier registrations | Owner completed email-first registration and password creation in separate protected browser profiles. Prior database observations support creation of both email-verified test identities. The schema, registration handler and independent local tests support mandatory email and normalized mobile collection. Mobile stayed unverified in the historical record. |
| Email correction and resend controls | Independently covered with loopback mail. The hosted packet supplies code/flow coverage for correction and resend without a distinct hosted acceptance event for either. |
| Password reset, old password and original session | Owner explicitly received and consumed the fresh link, verified rejection of the old password and signed in using the new password. The previous reviewer correlated the exact original session revocation and consumed challenge in PostgreSQL. Local coverage independently exercises these transitions. |
| Email ownership change and previous email | Owner reported completion, old-address sign-in rejection and successful new-address sign-in. The original Neon observations support the ownership change and challenge consumption. The pre-change session had already ended by the observed transition, so the hosted evidence leaves the timing of that session's revocation unresolved. Source and local lifecycle tests exercise deletion of prior sessions. |
| Secure cookies and separation | Owner observed Secure, HttpOnly, SameSite=Lax, the staging domain and path `/`. Separate customer and supplier profiles accessed their own accounts. No app cookie values were collected or rechecked on hosted staging in this audit. |
| Supplier authorization | The supplier created a private draft, saw no active workspace and the customer was denied the private draft URL. Ordinary customer access to Operations Foundation was denied. Active organization membership and cross-organization hosted authorization still require two eligible organizations. Local cases cover tenant-scoped reads, ownership and capability enforcement. |
| Sign-out and registration closure | Owner reported logout and sign-in required on refresh in both profiles and saw closed registration while authenticated to Vercel. Current anonymous requests reach only the Vercel gate. Current app-level closure is based on the historical authenticated observation and the closed-config code path. |
| Sender and verification URLs | Owner confirmed the approved From, Ghumioo label, Zoho Reply-To and direct canonical staging link for the first email. Source requires HTTPS staging origin, allowed paths and bound challenge token. The packet's configuration table allows optional Reply-To in one row, while the actual configuration requires it. Use the source and current environment inventory. |
| Recipient, caps, replay and pause | Source and simulated database tests independently cover exact allowlist and challenge binding, nonce replay, capped admission and durable outcomes. Historical private dispatch returned HTTP 409 after pause and on nonce replay. The ledger snapshot reported seven accepted reservations and zero rejected or uncertain. |
| Cleanup and provider switches | Historical cleanup restored the closed staging deployment, removed the 12 variables and deleted the temporary deployment, revoked the bypass and verified its replay met Vercel Authentication. No schedules or real OTP/supplier SMS were activated in the packet. Current private re-read is limited below. |

## Seven of fifty application slots

| Message | Resend SMTP acceptance in packet | Resend delivery event available to this review | Inbox and application proof |
| --- | --- | --- | --- |
| Customer registration | Yes | Unavailable | Explicit owner receipt and completed verification |
| Fresh password reset | Yes | Unavailable | Explicit owner receipt and completed reset |
| Previous-address warning | Yes | Unavailable | Individual receipt unconfirmed. Informational link only |
| New-address confirmation | Yes | Unavailable | Owner completed the inbox link flow and ownership changed |
| Previous-address completion notice | Yes | Unavailable | Individual receipt unconfirmed. Informational link only |
| New-address completion notice | Yes | Unavailable | Individual receipt unconfirmed. Informational link only |
| Supplier registration | Yes | Unavailable | Owner completed the inbox link flow and verification |

Seven acceptances agree across the metered attempt table, cleanup ledger summary and handoff. Independent re-reading of historical records supports the recorded total. A fresh provider event export and live durable ledger read were unavailable. Acceptance means Resend took the SMTP submission. A delivery event means the receiving server accepted the message. Inbox receipt and application link consumption are distinct observations. [Resend delivery status guidance](https://resend.com/guides/email/users-never-got-login-code)

## Original expired password reset

The earlier request created an encrypted outbox message and a matching challenge that expired together at 22:57:45 NPT on 14 December. The recorded state showed zero claims and no provider reservation. The closed automatic staging email path and finite manual runner left no scheduled dispatch to observe. Evidence establishes normal 30-minute expiry without dispatch and narrows the failure to the pre-claim interval. It leaves open whether a human missed the window or any private invocation was attempted but failed before claiming. There is no evidence of SMTP rejection, a stuck claim or failure of the configured transport. A fresh owner-initiated reset subsequently reached dispatch in 5.580 seconds and SMTP acceptance took 2.129 seconds. The expired challenge was left during investigation and superseded by the normal new request. This audit neither reopened nor resent it.

## Current protected staging

- Fresh HTTPS GETs of `/`, `/register`, `/login`, `/account`, `/supplier`, `/operations/foundation` and `/api/internal/email` returned 302 to `vercel.com`. Fresh Chromium reached the Vercel login page. These requests verify the signed-out perimeter only.
- The cached Vercel credential returned HTTP 403 `forbidden` for project metadata. No current read of environment names, bypass inventory, cron inventory, deployment assignment or private application state was available through it. The saved direct Neon connection returned a missing-database diagnostic before metadata or account state could be read. The audit used no alternate database and made no bypass, dispatch, registration or auth mutation.
- Prior closure evidence identifies the closed staging deployment as `dpl_AMepqdV7rSJdjkGWwvF2r2CjaUeq` and the preserved production deployment as `dpl_BP2aXW9AsCt6rEFx95ZmZjpMavNj`. Their current assignment, the database pause and test account state still need a fresh authenticated read. Repository guards and the absence of committed schedules were verified independently.
- The existing public Vercel alias responded 200 to a read-only home request. The intended apex hostname did not resolve from the audit runner. Deployment assignment and the production auth origin require a dashboard check before a future release. No production mutation was made.
