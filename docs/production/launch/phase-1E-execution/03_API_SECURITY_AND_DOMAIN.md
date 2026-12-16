# API security and production domain

## Application controls

Sign-in keeps 10 requests per IP and per email per minute. Five credential failures within a 15-minute bucket throttle the exact normalized email and source IP pair. Successful attempts do not increment that bucket. Existing and unknown accounts use the same credential failure response. Parallel requests can cross the failure threshold before earlier responses are recorded, with both pre-verification burst limits still applying. A successful sign-in from a different source can proceed subject to the short destination burst limit. Observe shared-network behavior in staging before adjusting limits.

Registration retains verified ingress, origin, JSON and body checks and mandatory email/mobile collection. Existing lifecycle checks enforce durable per-email and canonical E.164 mobile limits. Added a hosted project-wide registration/resend admission bucket of 120 per minute before expensive work. Password recovery stays at three per destination per hour. Existing OTP expiry, resend, maximum incorrect entries and durable caps are preserved. Cloudflare proxying and trusted client IP behavior must be verified before assuming source IP represents a handset or unique person.

Prepare Turnstile for registration and a future enquiry form with distinct action names. Verify a bounded-size token using an HTTPS POST to Siteverify with a short server-side deadline. Require success and exact configured hostname/action. Treat missing, expired, duplicate or unverifiable tokens like server-side rejection and present a retry/reset control that is keyboard and screen-reader accessible. Verify cross-action rejection, deadline failure, expired/single-use token, and both assisted and shared-network testing. Start the CSP change in report-only mode, allowing the Turnstile script and frame host while preserving assets and Next.js rendering. Confirm legitimate workflows before enforcing. No widget, Siteverify traffic or hosted secret was installed. [Turnstile validation](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/) · [Turnstile CSP](https://developers.cloudflare.com/turnstile/reference/content-security-policy/)

## Firewall draft and publish boundary

The active API reported the default Vercel firewall before and after preparing this draft. The CLI diff contains exactly three enabled draft rules in `prj_dqznzDyew3zKTwnZpEAh6aMO2nq4`. All conditions match host `staging.ghumioo.com`, method POST and the exact path. Counters use client IP and log on exceedance.

| Path | Fixed window |
| --- | --- |
| `/api/auth/sign-up/email` | 10 per 600 seconds |
| `/api/auth/request-password-reset` | 15 per 600 seconds |
| `/api/auth/sign-in/email` | 30 per 60 seconds |

Vercel rejected noninteractive publication with a required human confirmation of the exact effects. In the Vercel project → Firewall → Rules, review and publish these three changes only. The equivalent CLI receipt prescribed `vercel firewall publish --project prj_dqznzDyew3zKTwnZpEAh6aMO2nq4 --scope ghumioo --confirm-name ghumioo --effects-digest 17e0957da10cb255`. Reinspect if the draft changes. Log mode does not deny requests and can incur metered rate-limit usage. Verify the protected auth surface with a permitted session and observe log events before expanding scope. Verification links, sign-out, session reads and internal workers are outside the rule match. Revert an unpublished draft with `vercel firewall discard --project prj_dqznzDyew3zKTwnZpEAh6aMO2nq4 --scope ghumioo` after checking it contains only these rules. If published, disable or remove the three named rules and publish the reversal. [Vercel rate limiting](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting) · [Firewall pricing](https://vercel.com/docs/vercel-firewall/vercel-waf/usage-and-pricing)

## Canonical domain

Vercel verified ownership and attached `ghumioo.com` to the existing production project, with `www.ghumioo.com` redirecting to the apex with status 308. The READY production deployment `dpl_BP2aXW9AsCt6rEFx95ZmZjpMavNj` remains the production storefront in `iad1`. Staging still maps to its separate protected environment and anonymous HTTPS returned 302 to Vercel Authentication. Public resolution for the apex and www failed and Vercel marked both misconfigured. There was no available authorized Cloudflare DNS connection.

In Cloudflare → Websites → **ghumioo.com** → DNS → Records, add these **DNS only** records using Vercel's rank-one project recommendations. Recheck Vercel → Ghumioo → Settings → Domains for any provider changes before applying. Leave the Cloudflare nameservers, staging, Zoho MX, SPF, DKIM, DMARC and Resend records in place.

| Type | Name | Content |
| --- | --- | --- |
| A | `@` | `216.150.1.1` |
| A | `@` | `216.150.16.1` |
| CNAME | `www` | `1cead9b5bf86472d.vercel-dns-016.com` |

Verify authoritative responses and certificate chains, apex storefront content, www 308 including path preservation, and unchanged staging protection. Roll back by removing only the records added in this step and, if required, the corresponding two newly created Vercel project mappings. No registrar, nameserver or project scope change is needed. [Vercel domain configuration](https://vercel.com/docs/domains/working-with-domains/add-a-domain) · [Cloudflare proxy status](https://developers.cloudflare.com/dns/proxy-status/)
