# Phase 5B.1 owner testing

For the persistent owner-operated application, use the [Phase 5B owner quick start](116_PHASE_5B_OWNER_QUICK_START.md). The steps below describe the earlier isolated browser harness.

Run the local database setup from the repository root to apply migration 008 and runtime grants. Build with the established Webpack path, then run the focused authenticated browser suite. The test harness creates verified fixture identities, submitted fixture requests and approved supplier fixtures in the isolated database and uses a private loopback SMTP server.

```sh
bash scripts/setup-local.sh
pnpm exec next build --webpack
pnpm test:foundation:browser opportunities.spec.ts
```

The suite opens the supplier workspace through its own navigation, verifies the empty state, and opens the operator queue from Platform operations. Matching initially shows consent required. A traveller agrees to sharing on the submitted request. The operator selects Hotels & Stays, reviews the projection and creates the test grant. The supplier sees the room count and Pokhara details. The operator can switch to Bus Rentals and see its distinct Kathmandu scope. A different supplier workspace and an unknown opportunity ID both receive an unavailable response. Revoking the hotel grant returns the supplier to the empty state. The traveller can then withdraw consent on the submitted request.

Run `pnpm test:integration` for concurrent issuance, exact revision binding, role and membership checks, suspended organizations, expiry, environmental gating and database privileges. In normal development, open a supplier workspace as an owner or admin and check the Opportunities empty state. The operator matching page explains that review is available in the isolated environment. Customer and supplier intake retain their existing closed settings.

The harness can write screenshots to a designated local path via `GHUMIOO_QA_EVIDENCE`. Its data is disposable. [UX and screenshot index](104_PHASE_5B1_UX_AND_SCREENSHOTS.md)
