# Phase 5C.2R.3 owner testing

From the repository, run `pnpm demo:credentials` in a private terminal, then `pnpm demo:start`. Use a different browser profile or private session for **traveller**, **hotel-lakeside**, **hotel-foothills**, **operator** and, for the combined trip, **transport**. The demo starts with hotel and mobility publication enabled. [Open the demo](http://127.0.0.1:3105/login)

## Hotel-only request

1. As **traveller**, open **My profile → Start a new travel request → Create private draft**. Leave **Starting location (optional)** empty. Choose Pokhara as **Primary destination**. Under **Fixed dates**, pick a future three-night range such as the 12th to the 15th of next month. Set **Adults** to 3.
2. Under **Requested services**, add **Hotels & Stays**, enter 2 **Rooms** and set **Overnight stay location** to Pokhara. Finish **Review → Submit travel request**. On the request page, grant consent using **Save sharing consent**. The hotel line in **Matching by service** should report **Matched around Pokhara** and **Suppliers notified**.
3. Sign in as **hotel-lakeside**. Choose **Supplier workspaces → Open workspace for Demo Lakeside Hotel → Notifications → Open opportunity → Open quotation → Create quotation draft**. Use the example below. Keep the ordinary check-in and check-out, cancellation and material conditions.

   | Field | Example |
   | --- | --- |
   | Room type, Guests per room, Nights | Twin, 2, 3 |
   | Maximum adults per room, Maximum children per room | 2, 0 |
   | Meal plan, Property classification, Amenity | Breakfast, Hotel, Wi-Fi |
   | Check-in date | First day of the requested window |
   | Room rate per night (NPR) | 2500 |
   | Additional charge (NPR), type, unit | 100, Service charge, Per room per night |
   | Mandatory tax treatment, amount, unit | Charged separately, 50, Per night |
   | Cancellation conditions | Free cancellation until 48 hours before check-in |
   | Other material conditions | Standard accommodation terms. |

4. Check **I confirm I can provide…** and choose **Review quotation**. Check NPR 15,000 accommodation, NPR 600 service charge, NPR 150 mandatory tax and NPR 15,750 total. Choose **Submit quotation**. The history should read **Submitted and available to customer**.
5. Repeat as **hotel-foothills** through **Open workspace for Demo Foothills Hotel**. Set the rate to NPR 2,600, leave the additional charge empty, and keep tax **Included in the quoted rate**. Its total should be NPR 15,600.
6. As **traveller**, choose **My profile → My travel requests → View request → Compare quotations**. Expect two anonymous offers. Choose **View offer** beside NPR 15,750, compare its terms and select **Save preference**.
7. As **operator**, choose **My profile → Platform operations → Quotation management**. Enter the request reference or its first eight characters, select **Hotels & Stays**, and choose **Apply filters**. Use **Open quotation** to inspect each source and its **Anonymous preview**.

## Combined journey and hotel revisions

- For a combined request use Kathmandu as the general starting location and **Service pickup location**. Keep Pokhara as the primary destination and **Overnight stay location**. Use four flexible trip days for a three-night conditional quote. Match the same hotel constituents and submit a routine Transport bid as **transport**. On **Compare quotations**, save a preference in each service section and confirm that both stay selected.
- As **hotel-lakeside**, reopen **Supplier workspace → Quotations → View quotation and history → Create revision draft** on the hotel-only request. Change the nightly rate to 2800 and keep all other terms. After **Review quotation → Submit quotation**, the traveller should see **Review updated offer** and a total of NPR 17,550. The old URL can no longer show Version 1.
- Create another revision and enter a named property in **Other material conditions**, for example `Confirm the reservation with Demo Lakeside Hotel before arrival.`. Submit it. The supplier should see **Submitted and under review**. The traveller continues to see the other supplier's offer. The operator can filter by **Held for review** and inspect Version 3 and **Quotation version history**. The prior version and the unsafe terms remain unavailable to the traveller.

## Restart

Stop the app in its terminal, run `pnpm demo:stop-db`, then `pnpm demo:start`. Sign in again and confirm the combined request's two matches and saved preferences, the remaining anonymous hotel offer, and the held hotel version in the staff queue.

[Hotel quotation and pricing rules](146_PHASE_5C2R3_HOTEL_QUOTATION_CONTRACT.md) · [Completion report](147_PHASE_5C2R3_COMPLETION_REPORT.md)

Use the following command to repeat the automated scenarios in file order.

```sh
GHUMIOO_HOTEL_DEMO=true pnpm exec playwright test --config playwright.demo.config.ts \
  --grep 'hotel-only demo publishes|combined demo publishes|hotel revision and unsafe version'
```

Use the next command after restarting the app and database.

```sh
GHUMIOO_HOTEL_DEMO_RESTART=true pnpm exec playwright test --config playwright.demo.config.ts \
  --grep 'hotel matching, offers and decisions survive'
```
