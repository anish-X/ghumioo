# Real SMS canary readiness

**NO-GO for live SMS.** Confirm the actual Sparrow demo balance. The ten owner-reported Aakash trial credits belong to the other provider. Both providers consumed **0** credits in this phase and additional spend was **NPR 0**.

## Remaining sender and carrier requirements

- Sparrow lists Nepal Telecom and Ncell connectivity and requires the assigned sender in the v2 API. Confirm whether `Demo` supports this account's OTP trial on each carrier, and obtain the approved production identity separately. The FAQ describes carrier-dependent identity submission and approval requirements. [SMS overview](https://docs.sparrowsms.com/) · [Sender approval](https://sparrowsms.com/faqs/)
- Confirm SMS transactional or OTP classification, approval of the exact Ghumioo message and code placeholder, any mandatory suffix, routing, encoding and billing. Sparrow's standard FAQ says it generally adds no text. Its published Viber template approval belongs to a different channel. The local ASCII draft fits one ordinary segment under the published limit. [SMS FAQ](https://sparrowsms.com/faqs/) · [Viber contract](https://docs.sparrowsms.com/enterprise/viber/business-message/)
- Confirm a safe correlation method for carrier reports, report lag, identifier availability and charge behavior on failed or ambiguous requests. Sparrow describes delivery reporting and notes that ordinary NTC routes may report carrier acceptance as the last status. Its terms allow charging for certain failures at the destination. Require separate handset receipt and OTP confirmation evidence. [Delivery statuses](https://sparrowsms.com/faqs/) · [Credit terms](https://sparrowsms.com/terms-and-conditions/)

Proposed one-segment template pending provider and owner approval.

> Your Ghumioo verification code is {CODE}. Valid for 5 minutes. Do not share this code with anyone.

## Finite canary after separate approval

Record the opening balance, owner-approved reserve, exact accounts and NTC/Ncell numbers, sender and approved template, activation and expiry, daily/account/recipient caps, maximum attempts and segments, and a monetary ceiling. If the approved usable credits cover both carriers and the reserve, propose one single-segment check on each carrier. Pause, check provider reporting, handset outcome and available/consumed credits, then decide on any remaining verification or expiry/replacement cases within the approved limits. If credits cannot cover the initial plan and reserve, reduce the plan or defer.

Keep an authorized pause operator and durable reservation and receipt history. Keep ambiguous reservations until evidence settles them, and never automatically replenish or expand the cap. Stop for unexpected deductions, unrecognized provider responses or unauthorized connectivity. Review sender-only, reporting-only or OTP-only scope, provider-side limits and low-balance alerts. Use conservative prepaid exposure because the app cannot cap direct misuse of a stolen token. Preserve staging protection, registration closure and the existing production gates. Revoke temporary credentials on closure and retain a redacted reconciliation summary.
