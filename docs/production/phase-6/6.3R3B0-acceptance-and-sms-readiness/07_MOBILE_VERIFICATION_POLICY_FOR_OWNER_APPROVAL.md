# Mobile verification policy for owner approval

Recommendations apply only after the underlying feature receives its separate release approval. This checkpoint changes no action policy.

| Action | Current implementation | Recommended owner policy |
| --- | --- | --- |
| Public catalogue browsing | Anonymous fixture/informational discovery on 14 routes | Anonymous. |
| Registration initiation | Email and mobile mandatory. General staging registration closed. | Collect both. Apply rate limits and documentation of contact use. |
| Email verification | Current single-use email link and exact challenge | Require proof of mailbox. Preserve separate mobile state. |
| Password creation | Completion of email-first challenge and policy checks | Require email proof, accept mobile as provided and unverified. |
| Sign-in | Verified email and credential, with active identity. No mandatory SMS. | Preserve email sign-in and recovery. Use step-up for higher-risk actions only after approval. |
| Profile management | Signed in. Mobile verification and change have dedicated methods. | Permit ordinary profile edits for active email-verified accounts. Require reauthentication for security-sensitive changes. |
| Save travel preferences | Personal/draft preference flows under ownership. Some saved/trips entry points are placeholders. | Permit signed-in email-verified users to save nonbinding preferences. |
| Save supplier application draft | Private to applicant and permitted with email verification alone | Keep private drafts available before the mobile check. |
| Submit supplier application | Existing contact check on binding submission and hosted intake switch closed | Both verified, explicit application permission. Supplier approval follows submission. |
| Submit travel bid | Existing contact and ownership checks. Public intake closed. | Both verified, exact allowed category, ownership and existing consent. |
| Submit supplier quotation | Both contacts in current binding path, eligible member and exact live opportunity scope. Commercial publication closed. | Preserve both verified contacts, approved supplier membership and exact grant. |
| Publish supplier catalogue listing | Product requires listing creation/management across authorized categories. No complete durable publication workflow evidenced in the current route map. | Permit eligible team members to prepare private listings. For future public publication, require both contacts, approved supplier membership and category/inventory entitlement. Preserve separate catalogue and bidding eligibility. |
| Booking and payment | Isolated fixture checkout and exact-offer checks. Commercial booking/payment closed. | Both verified, valid offer/booking authority, verified payment and existing fulfilment/disclosure gates. |
| Mobile change | Active email identity, password reauth for verified replacement, challenge to new number, old stays until success. | Preserve current workflow. Approve recovery for loss/reassignment and decide a risk-based hold and notification policy. |
| Administrator/operator | Existing capability and current/recent WebAuthn checks in supported local execution. Hosted enrollment/access closed. | Require active verified email, phishing-resistant WebAuthn and named capabilities. Propose verified mobile as an accountable contact for enabled operators subject to owner review. Keep recovery independent of SMS alone. |

Approve the action matrix, supported destination countries, verified-number ownership and reassignment, recovery and risk hold, consent per purpose, threshold and privacy retention, and the operator enrollment/recovery policy before enforcement.
