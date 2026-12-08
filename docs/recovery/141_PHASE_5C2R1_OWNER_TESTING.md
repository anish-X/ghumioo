# Phase 5C.2R.1 owner walkthrough

> Phase 5C.2R.2 is the current default demo. Follow its [owner guide](145_PHASE_5C2R2_OWNER_TESTING.md) for automatic publication. For the historical walkthrough below, launch with `GHUMIOO_AUTO_QUOTATION_FIXTURES=false pnpm demo:start`.

This guide exercises the current manual-publication fixture. The owner has since directed automatic publication for routine valid offers. See the [corrective plan](143_AUTOMATIC_ANONYMOUS_QUOTATION_PLAN.md) for the pending implementation.

Use the persistent local demo. It has its own fixture accounts, PostgreSQL database and mailbox.

## Start or restart

In a private terminal, stop any old demo launcher with Ctrl+C in the terminal where it is running. Then run these commands from the repository. The launcher applies missing migrations, checks runtime privileges, loads or confirms the synthetic operating branches and starts automatic matching. Existing accounts, passwords, requests and offers stay in place.

```sh
pnpm demo:credentials
pnpm demo:start
```

If provisioning a new isolated demo, run `pnpm demo:init` first. The existing project demo already has its own accounts. The launcher prints **Demo mode automatic** and the address. [Demo sign-in](http://127.0.0.1:3105/login) · [Local mailbox](http://127.0.0.1:8026/)

Use separate browser profiles or private windows for the customer, supplier and operator so each keeps its own session. Read the credentials only in your terminal.

| Account key | Workspace |
| --- | --- |
| `traveller` or `other-traveller` | My profile and travel requests |
| `transport` | Demo Valley Transfers, including Transport and Bus Rentals |
| `hotel-lakeside` | Demo Lakeside Hotel |
| `experiences` | Demo Pokhara Guides |
| `operator` | Geographic matching and exact assigned offer review |

## Create a request and watch it match

1. Sign in as `traveller`. Choose **My profile → Start a new travel request → Create private draft**. Enter **Kathmandu** as the optional starting location and **Pokhara** as the primary destination. Choose **Flexible dates**, **4** days and **3** adults. Select locations from the suggestions to use their verified locality.
2. Under **Requested services**, add **Transport** and **Hotels & Stays**. Use **Kathmandu** as **Service pickup location**. Choose **Add other service stop** and select **Pokhara**. For the hotel choose **Pokhara** as **Overnight stay location** and **2** rooms. Keep the other service fields at their defaults.
3. Continue through the itinerary, enter **55,000** as the budget and review the request. Choose **Submit travel request**. In **Demo supplier sharing**, check the consent and choose **Save sharing consent**.
4. In **Matching by service**, use **Refresh matching status**. Expect Kathmandu for Transport and Pokhara for Hotels & Stays, each followed by **Suppliers notified · awaiting quotations**. **Compare quotations** initially shows **0 current offers**.

## Open the supplier opportunity and submit a quotation

1. Sign in as `transport`. Choose **Supplier workspaces → Open workspace for Demo Valley Transfers**. On a narrow screen, expand the workspace menu at the top. Under **Operating locations**, check Kathmandu and Bhaktapur and their approved categories, localities and capacities.
2. Open **Notifications**. The new notification is labelled **New travel opportunity**. Select **Mark as read**, then **Open opportunity**. You can also open **Opportunities → View opportunity** in the matching Transport row. The opportunity shows the service locations, party, travel window and deadline.
3. Choose **Open quotation → Create quotation draft**. Select **Van**, **6** seats, **One way**, and **Included** for driver and fuel. Use “Pickup time to be agreed.” for pickup and drop-off and “Subject to reconfirmation when dates are selected.” for flexible dates. Confirm that you can provide the service and enter a unit price such as **11,200.25** without the comma.
4. Choose **Review quotation**, then **Submit quotation**. Open **Quotations** in the workspace menu and verify **Submitted**. The traveller still sees **0 current offers**.

## Review, publish and save

1. Sign in as `operator`. From **My profile → Platform operations → Geographic matching**, open **View match run details** for the new Transport run. Expect **Service pickup location · Kathmandu**, one eligible supplier and one grant issued. The in-app notice shows delivered. The local SMTP record shows **accepted**, and fake SMS shows **delivered** after its receipt. Check the live email body at the local mailbox.
2. Assign the operator to the exact submitted line in a private terminal. Copy the request UUID from the traveller’s request URL. Run `pnpm demo:reviewer <request-uuid> transport`. For a bus request, use `bus-rentals`. The command assigns review for that line and revision.
3. Open **Platform operations → Fixture offer review**, identify the request by its reference and choose **Open review → Publish anonymous offer**. As the traveller, choose **Compare quotations → View offer → Save preference**. You should see **Remove preference** and the request should show **Offers available**. The offer uses an anonymous reference.

## Try other locations and recovery states

| Request | Values to enter | Expected result |
| --- | --- | --- |
| Pokhara hotel only | Leave starting location blank. Primary destination and overnight stay both Pokhara. Two rooms, three adults. | Approved Pokhara hotels receive private opportunities. Sign in as `hotel-lakeside` to submit a Twin room quotation for two guests per room and two nights. The traveller sees the private-quotation status and zero published offers. |
| Kathmandu bus to Pokhara | First boarding location Kathmandu. Add Pokhara as another service stop. | Demo Valley Transfers receives a Bus Rentals opportunity. Use Coach and 24 seats for the quotation and assign the operator to `bus-rentals` before publication. |
| Local Pokhara tour | Tour meeting location Pokhara. The trip starting location can be Kathmandu or blank. | Demo Pokhara Guides receives an opportunity. Submit Guided sightseeing, four hours, Private group and a guide included. The supplier sees Submitted and the traveller sees the private-quotation status. |
| Unverified location | For the hotel use a custom value such as “Unverified lakeside guesthouse” and select its custom suggestion. | Location verification required. Use **Update your service location → Edit travel request** to create a replacement, select a verified locality and grant fresh consent. |
| Kathmandu supplier outside radius | Choose Pokhara as Transport pickup. Leave other service stops empty. | The approved Kathmandu-area carrier receives zero opportunities for that line, even though its service coverage includes Pokhara. |
| Withdraw consent | Create a second Kathmandu pickup request. Wait for the supplier notification, then choose **Withdraw sharing consent** on the request. | The old opportunity closes. Its in-app notice shows **Opportunity closed** and has no offer link. |

To check persistence, stop the app with Ctrl+C, run `pnpm demo:stop-db`, then `pnpm demo:start`. Sign in again and open **My travel requests** and the supplier **Notifications** page. The saved preference, completed match record and closed notification persist.

## If something is missing

- Check **Local demo · Disposable data** at the top. Ordinary development at [localhost:3000](http://localhost:3000/) has a separate database and closed supplier sharing.
- Run `pnpm demo:status` in a second terminal. Expect sign-in and mailbox HTTP 200, the service location migration present, six approved branches and one active fixture operator in the supplied fixture set.
- If the launcher says the mailbox is already running, stop the previous demo first. If it prints **shadow** or **legacy**, remove the override and restart in the default automatic mode. Shadow records diagnostics without issuing opportunities.
- If a service reports no eligible suppliers, verify its labelled service location, any additional stops, capacity and request consent. Historic consent stays on its original policy. Use a replacement revision for new matching terms.
- If Geographic matching is missing for the verified `operator` account, check `pnpm demo:status`. The owner can refresh the synthetic operating-location fixtures and fixture operator capability with `pnpm demo:geography`. If Fixture offer review is empty, check the exact request revision and category assigned by `demo:reviewer`.
- If the inbox is empty, check the role and workspace, then view the associated match run. A failed channel can coexist with a valid opportunity. Local email and fake SMS preferences are under **Notifications**.

[Completion report](140_PHASE_5C2R1_COMPLETION_REPORT.md) · [Responsive evidence](phase-5c2r1-evidence/README.md)

## Repeat in Chromium

With the automatic demo already running, run the journeys in another terminal. Each run creates only synthetic demo requests. The browser verification saves the protected test URLs under the private demo directory for the restart check.

```sh
GHUMIOO_GEO_DEMO=true pnpm exec playwright test --config playwright.demo.config.ts --grep 'synthetic geographic demo matches|service-specific'
```

Stop the app and PostgreSQL and start the demo again before running the next command. The restart check signs in again, follows the ordinary portal links and submits a fresh hotel-only request.

```sh
GHUMIOO_GEO_DEMO_RESTART=true pnpm exec playwright test --config playwright.demo.config.ts --grep 'geographic demo records survive'
```
