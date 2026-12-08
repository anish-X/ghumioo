# Phase 5C.4.1 owner walkthrough

Use the persistent synthetic demo from this repository. If the demo has never been initialized, run `pnpm demo:init` once. Open credentials in a private terminal and leave the regular demo running for the worker and mailbox.

```sh
pnpm demo:credentials
pnpm demo:start
```

[Open the local demo](http://127.0.0.1:3105/login). The launcher applies the forward migrations and provisions the demo policies and reviewer capability without reseeding existing data. For production-mode testing, run these commands in another terminal while the regular demo is running.

```sh
pnpm demo:build-preview
pnpm demo:preview
```

[Open the production preview](http://127.0.0.1:3106/login). This loopback build shares the synthetic database and uses a separate session cookie.

1. Sign in as **traveller**. Open **My travel requests → View request → Compare offers**. Choose a current anonymous offer, then select **Review your trip → Accept these terms → Accept exact terms**. If dates require confirmation, use **Request availability confirmation** and confirm them first in the matching supplier’s **Notifications**. [Acceptance walkthrough](158_PHASE_5C3R_OWNER_TESTING.md)
2. Choose **Proceed to checkout** in the trip review summary. The route is `/account/travel-requests/<requestId>/checkout`. Review the selected service cards, open their accepted terms, select one or more services, and choose the displayed demo option per service. Check the exact payable amount and remaining balance. The summary updates with every selection.
3. Choose **Save payment order**. The route is `/account/travel-requests/<requestId>/checkout/<orderId>`. Check the saved line allocations and expiry. **Back to checkout → Saved payment orders** reopens the same order. **Close payment order → Close order** preserves the saved terms and releases the allocations for another checkout.
4. In a separate profile, sign in as **operator**. Select **Platform operations → Payment orders** or open [Payment orders](http://127.0.0.1:3105/operations/foundation/payment-orders). Expand **Service allocations** to inspect policy versions and amounts. An unrelated traveller or supplier lacks access to that view and to another traveller’s order URL.
5. For persistence verification, stop the preview and the regular app in their own terminals. Run `pnpm demo:stop-db`, then `pnpm demo:start`. Restart the preview with `pnpm demo:preview` if needed. Sign in again and reopen the same saved and closed orders.

To run the browser journey using the production preview and the persistent demo database, keep both servers running.

```sh
GHUMIOO_TEST_DEMO_PREVIEW=true GHUMIOO_CHECKOUT_DEMO=true \
  pnpm exec playwright test --config playwright.demo.config.ts --grep 'checkout saves individual'

GHUMIOO_TEST_DEMO_PREVIEW=true GHUMIOO_CHECKOUT_DEMO_RESTART=true \
  pnpm exec playwright test --config playwright.demo.config.ts --grep 'checkout order and allocation history'
```

## Phase 5C.4.2 proposed handoff

Authorize a synthetic provider contract and immutable attempt model separately. Introduce a provider-neutral attempt referencing exactly one eligible, open order and its allocations. Recheck acceptance, order expiry, policy and overlapping obligations under lock. Exclusively reserve attempts before dispatch and preserve a stable idempotency reference across uncertain outcomes.

Use an isolated simulator with independent server-side verification evidence, pending and terminal responses, replay and amount guards, a durable attempt/verification queue and retryable test cases. Define how closing and expiry work once an initiated attempt can produce a late result. Add receipt and ledger posting invariants before any phase can recognize money or enable downstream effects. Keep booking, disclosure, refunds and settlement under their separate approval gates. Live merchant onboarding and Nepal legal/accounting decisions remain open. [Provider and regulatory research](167_PHASE_5C4_NEPAL_PAYMENT_RESEARCH.md)
