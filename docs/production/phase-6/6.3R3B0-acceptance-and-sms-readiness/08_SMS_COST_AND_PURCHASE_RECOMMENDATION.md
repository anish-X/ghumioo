# SMS cost and purchase recommendation

## Procurement verdict

**READY TO CONTACT AAKASH SMS. Purchase remains NO-GO.** Ask for the advertised five-message demo with explicitly API-enabled transactional OTP on NTC and Ncell. After the owner separately authorizes spend, choose the smallest nonrenewing transactional/API test top-up that covers a **25-segment ceiling** if trial credits are insufficient. At the advertised first API tier, 25 segments illustrate NPR 50 before taxes or fees if available at that quantity. The actual minimum, VAT rate and sender charges are unconfirmed. A dedicated sender is pending carrier confirmation. Choose a provider-approved shared transactional sender for canary if one is available. Request the exact company documents and invoice privately before spending. [Public rate card](https://aakashsms.com/our-pricing/) · [Provider FAQ](https://aakashsms.com/faq/) · [Written questions](05_AAKASH_SMS_PROVIDER_ASSESSMENT.md#written-confirmation-required)

Before the first real SMS obtain separate approval for the carrier test recipients, sender/template, hosting and pause authority, per-purpose and monetary caps and one-time dispatch mechanism. Configure the approved purpose on a restricted staging worker, simulated contract and timeout coverage, audited recipient allowlist and durable budget, one-segment encoding checks, monitoring and reconciliation. Future credentials are a dedicated dashboard API token and separate report or signed callback credentials only if actually supported. The owner stores those and the independent OTP secret in private, environment-scoped server configuration. Use no browser variables, repo files, logs or shared chat for values.

## Illustrative monthly steady-state demand

Scale context is 2,000–4,000 registered users, 500–1,000 DAU, around 100 simultaneous users and peaks of 300–500. Simultaneous users size the app and burst checks. OTP demand comes from verification events and number changes. Ordinary sign-in generates zero SMS in this model.

| Demand driver | Low | Expected | High |
| --- | ---: | ---: | ---: |
| Verified-registration OTP starts | 100 | 300 | 800 |
| User-initiated OTP resends | 10 | 60 | 240 |
| Mobile change OTP starts | 8 | 24 | 80 |
| Account security SMS, if approved | 12 | 45 | 150 |
| Supplier opportunity SMS, if approved | 20 | 160 | 1,200 |
| Total logical messages | 150 | 589 | 2,470 |
| Budgeted segments including multipart and retry reserve | 150 | 628 | 3,033 |
| Illustrative NPR before tax at NPR 2/segment | 300 | 1,256 | 6,066 |

Supplier counts model 20/80/250 issued travel requests × 2/4/8 matched organizations per request × 50%/50%/60% eligible consented-primary rate, after geography and commercial eligibility. Quiet hours, expiry and dedup can lower actual delivery. The proposal uses one segment for OTP and budgets an extra segment on 0%/10%/25% of security and opportunity notices. Apply a 0%/3%/8% reserve for additional billable attempts after a confirmed safely retryable outcome or deliberate new request above the explicit resend row. The original metered attempt is budgeted even when delivery fails. Uncertain attempts are counted with no blind retry.

For rollout planning, replacement budget = ceiling of adjusted billable segments × quoted per-segment rate + written fees and taxes. Model a one-time onboarding backlog separately. If all 2,000–4,000 existing accounts eventually verify one mobile, initial verification alone can require 2,000–4,000 segments plus resends. Phase spend was zero.
