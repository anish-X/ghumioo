# Phase 5A.1 transactional email operations

## Dispatch and states

Ghumioo uses Nodemailer via one SMTP integration. The local setup uses the loopback catcher. Production uses authenticated SMTPS with certificate verification. Registration, password reset, email change and organization invitation queue mail in the same transaction as their authorization record. Each message has branded HTML and plain text. Security notices are queued when credentials or the sign-in address change.

The Node server starts a five-second outbox worker. A PostgreSQL lease using `FOR UPDATE SKIP LOCKED` coordinates workers across app instances using the same origin. Each claim has a 45-second lease, a bounded retry schedule, and a stable Message-ID. The Resend transport also sends its documented SMTP idempotency header. Generic SMTP remains at-least-once when a receiver accepts mail just before a process or connection fails. Superseded or redeemed challenges can no longer be used even if a send was already in flight. [Resend SMTP settings and idempotency](https://resend.com/docs/send-with-smtp)

| State | Meaning |
|---|---|
| Queued | An encrypted message is waiting for delivery or retry. |
| Accepted | The SMTP service accepted the envelope. The application has no evidence of inbox placement from this state. |
| Failed | The outbox reached expiry or its retry cap, or received a permanent SMTP failure. |
| Cancelled | The underlying invitation or challenge was superseded or consumed before dispatch completed. |
| Delivered to recipient server, bounced, complained, suppressed | Provider-side outcomes visible in Resend’s dashboard. Delivered means the recipient server accepted it. Inbox placement and mailbox-owner proof are separate. The app does not ingest these events. |

AES-256-GCM encrypts the recipient, action URL and invitation code with a per-message scope. A separate production key protects queued payloads. Acceptance, failure, expiry and cancellation erase ciphertext. Status rows are retained for 30 days. The worker logs opaque IDs, kind, attempt count and terminal status. Secrets, SMTP responses, recipient addresses and action URLs stay out of log messages. Keep auth bodies, response cookies, token-bearing email content and legacy token URLs out of proxy logs, session replay tools and support exports.

## Resend deployment checklist

1. Add a sending subdomain under a domain Ghumioo owns. Add the exact SPF and DKIM records supplied by Resend, including the provider’s return-path DNS records. Verify the domain in Resend. Publish an aligned DMARC record and configure a reports mailbox you control. Observe reports before increasing enforcement to quarantine or reject. Disable click and open tracking for identity emails. [Resend verified domains](https://resend.com/docs/dashboard/domains/introduction)
2. Set `BETTER_AUTH_URL` to the bare public HTTPS origin. Set `DATABASE_URL` with `sslmode=verify-full` and restricted runtime credentials. Configure `AUTH_TRUSTED_IP_HEADER` at the ingress and strip and overwrite it on every request. Keep the app inaccessible directly from public networks and verify HSTS at the HTTPS ingress.
3. Provision separate secrets for `BETTER_AUTH_SECRET` and `AUTH_MAIL_KEY` using independent `openssl rand -hex 32` values. Store them in the hosting secret manager. Store `SMTP_URL=smtps://resend:<sending-key>@smtp.resend.com:465` there and URL-encode special characters in the credentials. Set `AUTH_FROM_EMAIL` under the verified domain. Use `AUTH_VERIFICATION_MINUTES` only if overriding the 60-minute default.
4. Apply migrations 005 and 006 and refresh grants before accepting traffic. Run the app on a long-lived Node host with at least one warm instance so the worker keeps polling without browser traffic. Confirm reachability to the SMTP provider and the HTTPS Pwned Passwords range endpoint from that host. Monitor queue age and failed sends, provider bounces and complaints, and verified-account completion rates. Drain queued mail before changing the canonical origin or encryption key. Use separate credentials and databases for staging.
5. Send real staging verification, reset, change and invitation messages to controlled mailboxes and inspect authentication results and delivery status. Check the provider’s suppression handling for hard bounces and complaints. The application consumes no public webhook. If delivery outcomes are later ingested, verify the provider’s signature over the raw body, enforce signed timestamp freshness, deduplicate by event ID and gate state transitions against replay and out-of-order events. [Resend event types](https://resend.com/docs/webhooks/event-types) · [Resend webhook verification](https://resend.com/docs/webhooks/verify-webhooks-requests)

Production credentials, DNS configuration, real provider delivery and monitoring remain deployment work. Mailing links are not a privileged MFA factor. Public platform operations remain unavailable until phishing-resistant administrator MFA and recovery are in place.
