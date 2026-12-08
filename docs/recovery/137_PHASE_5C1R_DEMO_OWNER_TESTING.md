# Phase 5C.1R local demo owner testing

Use synthetic data and the loopback demo. The approved pilot shows Transport and Bus Rentals offers only. Suppliers can continue to draft and submit within their existing scopes.

## Start the current demo

Run the migration-only command on the existing demo and start it with the documented loopback entry. Read fixture credentials only in a private terminal.

```sh
pnpm demo:migrate
pnpm demo:credentials
GHUMIOO_GEO_FIXTURES=legacy pnpm demo:start
```

Open [Demo sign-in](http://127.0.0.1:3105/login). Use the generated traveller, operator and transport supplier in separate browser sessions. Use the ordinary registered traveller and legacy supplier workflows from the existing guide where useful. [Existing account and demo prerequisites](116_PHASE_5B_OWNER_QUICK_START.md)

## Exercise the anonymous publication boundary

1. As the traveller, open **My profile → Start a new travel request**. Set Kathmandu and Pokhara, add **Transport** and **Bus Rentals** with their location and quantity, enter trip timing or flexibility and submit. Open **Compare quotations** to see the empty state. On the request, grant sharing consent for this revision.
2. As the demo operator, open **Platform operations → Review matches** and search for the request UUID from its URL. Issue an eligible test opportunity per pilot service, for example to the synthetic Demo Valley Transfers organization.
3. As the supplier, open **Supplier workspaces → Opportunities** and the authorized opportunity. Create and review a quote with structured vehicle/route/capacity fields, matching quantities and dates, price and approved terms such as “Pickup time to be agreed.” Submit each private quotation. The customer comparison still has no offer.
4. In a private terminal, explicitly assign the synthetic operator to the two current service lines using the submitted request UUID. The operator applies decisions only through that assignment. Repeating the grant command preserves the exact line scope. Use the optional `revoke` argument to remove it.

   ```sh
   pnpm demo:reviewer <request-uuid> transport
   pnpm demo:reviewer <request-uuid> bus-rentals
   ```

5. As the operator, open **Fixture offer review** in the platform sidebar. Use the request and service labels to open the correct submitted version. Review the exact anonymous terms and choose **Publish anonymous offer**. Non-allowlisted material terms block publication and can be held or rejected. A corrected bid requires a new submitted version.
6. As the traveller, reload comparison, open the offer and save a private preference. The anonymous offer shows a total, units, general area and approved service facts. Use another traveller session to confirm it cannot open the same link. Request-level budget remains private.
7. As the supplier, create a revision draft. A saved draft leaves the currently published offer available. Submit new reviewed terms. The old customer link should show a generic unavailable state. Publish the new version via Fixture offer review and confirm the traveller must review and save it again.
8. Unpublish an offer from its assignment. Refresh comparison and the detail link, and confirm the offer is unavailable. Review a different published offer and save a private preference before restart.
9. Stop the app and mailbox, run `pnpm demo:stop-db`, then run `GHUMIOO_GEO_FIXTURES=legacy pnpm demo:start`. Sign in with a fresh browser context. Verify the saved anonymous offer and preference, and check that the unpublished offer remains absent.

## Repeatable verification

```sh
GHUMIOO_DEMO_LEGACY=true pnpm exec playwright test --config playwright.demo.config.ts --grep 'ordinary browsers|demo email'
GHUMIOO_DEMO_CHECK_RESTART=true pnpm exec playwright test --config playwright.demo.config.ts --grep 'persist after'
```

The first browser command creates disposable fixture rows in the existing demo. The second uses the saved URLs from that run. A demo migration applies migrations and runtime privileges only. Run `demo:init` only when provisioning a new isolated demo.
