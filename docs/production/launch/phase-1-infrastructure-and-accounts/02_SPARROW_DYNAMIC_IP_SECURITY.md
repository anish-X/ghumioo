# Sparrow dynamic-IP security

**NO-GO for configuration or sends.** The owner submitted a declaration asking Sparrow to allow IPv4 `0.0.0.0/0` for token generation. Written provider acceptance and eligibility for this account remain unverified. That setting would remove source-IP restrictions for the token at Sparrow. It grants no access to Ghumioo, Neon or Vercel. The two earlier probes were refused. See the [provider closeout](../../phase-6/6.3R3B1B-closure/02_PHASE_3B1C_READINESS_AND_PROVIDER_BLOCKERS.md).

## Confirm with Sparrow before the next approval

- Dedicated integration token, available scopes, sender isolation, secure revocation and rotation, dashboard MFA and suspicious-usage alerts.
- Prepaid-only credit terms, current balance, automatic recharge off, no unauthorized postpaid exposure, and provider-enforced daily and monthly attempt or spend limits if available.
- Approved sender ID, approved exact OTP template and segments including Unicode encoding, per-segment price and fee or tax treatment, NTC and Ncell eligibility, and Nepal-only delivery restrictions if supported.
- Written confirmation of this account’s allowed-IP policy after the declaration, exact HTTPS endpoint and HTTP method, authentication and form encoding, response schema, error semantics, delivery-status evidence and any test environment.

If provider caps are unavailable, use a small explicitly approved prepaid balance and keep auto-recharge off. Ghumioo’s database budget constrains delivery admitted through its own worker. Someone holding a stolen token could contact Sparrow directly, limited only by provider/account safeguards. Rotation must revoke the old token and disable worker admission until the replacement and remaining balance are verified.

## Live delivery work retained for a later phase

Migration 037 preserves generation-bound challenges, encrypted dispatch payloads, independently granted worker functions, fenced claims, transactional reservation, immutable receipts, irreversible pause and ambiguous-outcome quarantine. The current executable is rehearsal-only. Implement the smallest hosted worker path that retains those controls, pins verified HTTPS and a fixed destination URL without redirects, enforces an end-to-end deadline and bounded response, and classifies provider outcomes without blind retry. A send requires an authorized account, approved purpose, server-canonical mobile, server-generated code, approved template and admission budget. The isolated worker environment is the only place for the live token. Exclude it from frontend, Git, URLs, logs, errors, analytics and browser-visible data.

Later approvals are separate. First request written connectivity instructions and exact probe authorization. Then approve a canary limited to named consenting synthetic recipients, one purpose/template and sender, a short hard expiry, a defined message and segment budget, a Nepal-carrier sample if approved and a named pause custodian. Record provider acceptance, carrier receipt and successful account verification as separate evidence. Keep the canary independent from registration and ordinary login. No token-file access, provider request, credit use, new credential, outbound message or provider purchase occurred in this phase. [Hosted OTP architecture](../../phase-6/6.3R3B1C1-hosted-otp-rehearsal/01_HOSTED_OTP_ARCHITECTURE_AND_AUTHORIZATION.md)
