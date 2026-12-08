# Phase 5C.2R synthetic demo owner testing

Historical trip-origin walkthrough. For the current default launcher and category-specific matching, use the [Phase 5C.2R.1 owner walkthrough](141_PHASE_5C2R1_OWNER_TESTING.md).

Use the existing isolated demo. In a private terminal, apply migrations and the reviewed synthetic geography, then read the fixture credentials. Start the demo on loopback.

```sh
pnpm demo:migrate
pnpm demo:geography
pnpm demo:credentials
GHUMIOO_GEO_FIXTURES=automatic pnpm demo:start
```

Open [Demo sign-in](http://127.0.0.1:3105/login). Use separate browser sessions for the verified traveller, Demo Valley Transfers supplier, Demo Lakeside hotel supplier and fixture operator. The command `demo:geography` is repeatable. Use `demo:init` when provisioning a new isolated demo. [Existing demo prerequisites](116_PHASE_5B_OWNER_QUICK_START.md)

## Match, bid and publish

1. From **My profile → Start a new travel request**, select Kathmandu as the origin and Pokhara as a destination. Add **Transport** and **Hotels & Stays** with the relevant service locations from the request. Complete the party, quantities and dates or flexibility, submit and grant sharing consent. Use **Refresh matching status** if the worker is still processing. The Transport branch near Kathmandu is eligible and the Pokhara hotel is beyond the origin radius. Confirm there are zero customer offers.
2. As Demo Valley Transfers, open **Supplier workspaces**, then **Operating locations** to see the approved branches and category scope. Open **Notifications** to find the new in-app alert and mark it read. **Open opportunity** uses the authorization of the supplier workspace. The opportunity contains generalized places, requirements and the deadline. The same link is unavailable to the hotel supplier.
3. Open the [local mailbox](http://127.0.0.1:8026/). The new email body points to the supplier portal and contains generic opportunity wording. In **Platform operations → Geographic matching**, inspect the run, opportunity count and channel status. Email can show **accepted** and the fake SMS can show **delivered**. The operator can inspect the Pokhara shadow result and the unresolved-location or no-match reason.
4. As the transport supplier, open **Open quotation**, fill the relevant vehicle, route and capacity, confirm units and add pricing and approved material terms such as “Pickup time to be agreed.” Review and submit. The traveller’s comparison still shows zero offers.
5. Assign the existing explicit reviewer to the current Transport line, using the request UUID from the traveller’s request URL. Open **Platform operations → Fixture offer review** and publish the anonymous version. Use `bus-rentals` with a matching Bus Rentals line to exercise the other approved publication category.

   ```sh
   pnpm demo:reviewer <request-uuid> transport
   ```

6. As the traveller, open **Compare quotations**, view the authorized anonymous offer and save a private preference. Return to the request to see **Offers available** for Transport.
7. Create a second eligible request. From its request page withdraw sharing consent after an opportunity appears. Confirm the old supplier link gives a generic unavailable state and the notification no longer offers an active link. The PostgreSQL regression also pauses matching and delivery between worker steps to verify queued suppression deterministically.
8. Stop the demo app with Ctrl+C in its terminal. Stop its database and launch the same configuration. Sign in again and verify the first offer and preference, the match state and the inaccessible second opportunity.

   ```sh
   pnpm demo:stop-db
   GHUMIOO_GEO_FIXTURES=automatic pnpm demo:start
   ```

## Repeatable automated checks

From another terminal, run the first browser test against the active automatic demo. It creates synthetic requests and records the URLs privately for the restart test. Restart the app and database between commands.

```sh
GHUMIOO_GEO_DEMO=true pnpm exec playwright test --config playwright.demo.config.ts --grep 'synthetic geographic demo matches'
GHUMIOO_GEO_DEMO_RESTART=true pnpm exec playwright test --config playwright.demo.config.ts --grep 'geographic demo records survive'
```

Set `GHUMIOO_DEMO_EVIDENCE` to a private local directory to save five responsive sizes for each captured screen. Use `GHUMIOO_GEO_FIXTURES=shadow pnpm demo:start` after stopping the automatic demo app to examine a new consented request with shadow diagnostics only. The automatic and shadow modes share the isolated fixture storage and use separate job modes. The PostgreSQL integration suite verifies repeated worker execution, alternate anchors, rate-safe retry outcomes and scope closure. [Implementation and verified boundaries](138_PHASE_5C2R_IMPLEMENTATION_REPORT.md)
