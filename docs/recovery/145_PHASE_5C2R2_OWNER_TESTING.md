# Phase 5C.2R.2 owner testing

## Start the persistent demo

Run these commands from the repository in your own terminal. Keep the credentials output private.

```sh
pnpm demo:credentials
pnpm demo:start
```

Use the accounts labelled **traveller**, **transport** and **operator**. Open a separate browser profile or private session for each role. The app runs on port 3105, the local mailbox on 8026 and the dedicated PostgreSQL database on 55433. A new machine with no demo state needs `pnpm demo:init` once. The launcher applies the additive migrations to the existing demo and enables both automatic geographic matching and anonymous quotation publication by default. [Open the demo](http://127.0.0.1:3105/login)

## Transport from request to anonymous offer

1. Sign in as **traveller**. On **My profile**, choose **Start a new travel request** or **My travel requests → Start a trip plan**, then choose **Create private draft**. Use Kathmandu as the starting location and Pokhara as the primary destination. Choose flexible dates, a duration of four days and three adults, then add **Transport**. Set its **Service pickup location** to Kathmandu and use **Add other service stop** to add Pokhara. Finish **Review** and select **Submit travel request**.
2. On the submitted request, check the sharing consent box and select **Save sharing consent**. In **Matching by service**, reload until Transport shows **Suppliers notified** and **Matched around Kathmandu**.
3. Sign in as **transport**. Choose **Supplier workspaces → Open workspace for [your organization] → Notifications**. Open the newest **New travel opportunity** for the service using **Open opportunity → Open quotation → Create quotation draft**. Choose **Van**, enter 6 seats, choose **One way**, and select **Included** for both driver and fuel. Use these approved fixture terms.

   | Field | Value |
   | --- | --- |
   | Pickup and drop-off conditions | Pickup time to be agreed. |
   | Flexible-date conditions | Subject to reconfirmation when dates are selected. |
   | Inclusions (optional) | Driver and fuel included. |
   | Exclusions (optional) | Meals excluded. |
   | Unit price (NPR) | 11200.25 |

4. Check **I confirm I can provide…**, select **Review quotation**, then **Submit quotation**. The supplier should see **Submitted and available to customer** on its version history.
5. As **traveller**, go to **My profile → My travel requests**, open the request and select **Compare quotations**. Select **View offer**. Verify the anonymous reference, service and location, availability, price, inclusions and exclusions, validity, and the cancellation information. Select **Save preference**. It is a private, non-binding choice. The button changes to **Remove preference**.
6. As **operator**, go to **My profile → Platform operations → Quotation management**. Enter the request reference or its first eight characters, select **Transport** and **Published**, and choose **Apply filters → Open quotation**. Verify the internal supplier organization and terms, the **Anonymous preview**, and the **Published · Automatic decision** history entry.

## Revisions and exception oversight

1. As **transport**, go to **Supplier workspace → Quotations → View quotation and history** for the original submission and use **Create revision draft → Review quotation → Submit quotation**. Change the price to 12200.25 and keep the approved terms. From **Compare quotations**, the customer can use **Review updated offer** to open Version 2 under the same anonymous reference. Version 1 becomes unavailable and the saved preference needs review.
2. Create another revision and replace the pickup and drop-off conditions with `A scenic detour fee is payable separately.` Submit it. The supplier should see **Submitted and under review**. The traveller should see **0 current offers** for this one-line request. Version 2 is unavailable.
3. In **Quotation management**, filter that request by **Held for review**, then select **Open quotation**. For Version 3, inspect the internal material term, the **Terms outside the approved disclosure policy** reason and the unavailable anonymous preview. Choose the relevant reason and **Request supplier correction** if you wish to test staff action. The supplier will see **Correction required**. The saved preference still cannot restore a superseded offer.
4. From a traveller or supplier session, the internal quotation URL returns an unavailable page. Their ordinary navigation exposes only their own request or supplier scope.

On a published current version, an authorized operator can take it out of customer visibility using **Hold for review** or **Suspend offer**. **Release anonymous offer** appears for a held version only when the same immutable version still passes the approved projection and live authority checks. Suspension is terminal for that version.

## Bus Rentals and restart

Repeat the clean flow with **Bus Rentals** and set **First boarding location** to Kathmandu and add Pokhara as the other service stop. Use **Coach**, 24 seats and NPR 8600 with the same approved terms. The **transport** account serves this category in the fixture. Save a private preference on the new offer.

Stop the application with Ctrl+C in its terminal, then run `pnpm demo:stop-db` followed by `pnpm demo:start`. Sign in again as traveller and operator. Reopen **Compare quotations** for Bus Rentals to verify the anonymous offer and preference. Use the **Held for review** or **Correction required** filter for the Transport request, depending on your earlier decision. Both roles get the same persisted results after restart.

For historical assigned review only, use `GHUMIOO_AUTO_QUOTATION_FIXTURES=false pnpm demo:start` in the isolated demo. Fixtures and permissions for live payments, contact disclosure and commercial acceptance are outside this checkpoint. [Implementation and security](144_PHASE_5C2R2_COMPLETION_REPORT.md)

## Repeat the automated browser checks

With the default demo running, execute the tests in file order. They use the normal browser controls and keep their restart references inside the private demo directory.

```sh
GHUMIOO_AUTO_QUOTE_DEMO=true pnpm exec playwright test --config playwright.demo.config.ts \
  --grep 'automatic Transport|automatic Bus Rentals'
```

Restart the app and PostgreSQL as above, then run the persistence check.

```sh
GHUMIOO_AUTO_QUOTE_DEMO_RESTART=true pnpm exec playwright test --config playwright.demo.config.ts \
  --grep 'automatic offers, private preferences and held decisions survive'
```
