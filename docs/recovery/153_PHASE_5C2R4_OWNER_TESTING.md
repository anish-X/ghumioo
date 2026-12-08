# Phase 5C.2R.4 owner walkthrough

Sign in with the synthetic demo accounts. Run `pnpm demo:credentials` in a private terminal to retrieve them and `pnpm demo:start` to start the isolated app and worker. Use separate browser profiles for each role. The persistent demo uses local mail and simulated SMS. [Open the demo](http://127.0.0.1:3105/login)

## Start a request

1. On the homepage, find **Get custom travel quotes**. The four category cards and matching category banners each open the wizard with their own service preselected. Choose **Create private draft**. You can also start from **My profile → Start a new travel request**.
2. In **Services**, choose **Hotels & Stays**, **Transport**, **Bus Rentals** or **Tours & Experiences**. For a combined request, choose all four.
3. In **Requirements**, set **Overnight stay location** and **Tour meeting location** to Pokhara. Set **Service pickup location** and **First boarding location** to Kathmandu and add Pokhara as another stop. Use two rooms and include all three travellers in the tour.
4. In **Trip details**, enter three adults and choose four flexible days. Leave **Starting location (optional)** empty for hotel-only and tour-only requests. To check independent matching in the combined request, set it to Kathmandu.
5. In **Review and submit**, verify the locations, requirements and privacy notice. Choose **Submit quote request**. Then choose to share the submitted revision and select **Save sharing consent**.
6. The request dashboard should show each service independently. The Pokhara stay and tour match around Pokhara. Transport and Bus Rentals match around their Kathmandu pickup or boarding location. Offers appear when suppliers submit valid quotations.

## Submit sample quotations

Sign in as **hotel-lakeside** or **hotel-foothills** for Hotels & Stays, **transport** for Transport and Bus Rentals, and **experiences** for Tours & Experiences. Open **Supplier workspaces**, open the matching workspace and choose **Notifications** or **Opportunities**. Open the matching service, then **Open quotation → Create quotation draft**. For the hotel room-night walkthrough, use the sample values from the prior guide with the current wizard labels and **Shortlist offer**. [Hotel example](148_PHASE_5C2R3_OWNER_TESTING.md#hotel-only-request) · [Transport and Bus Rentals examples](145_PHASE_5C2R2_OWNER_TESTING.md)

For a Pokhara tour, use the following example.

| Field | Value |
| --- | --- |
| Experience type and itinerary | Guided sightseeing and Guided sightseeing with local stops |
| Duration and group | 4 hours, Private group, maximum six participants |
| Guide | Included, Local guide |
| Availability | Conditional using the standard reconfirmation text for flexible dates |
| Rate | NPR 4,000 Per group |
| Entry ticket and fee | Excluded from base rate, Entry fee, NPR 100 Per person |
| Other material conditions | Standard tour conditions |

Check the capability confirmation, choose **Review quotation**, and verify that the three-person total is NPR 4,300. Choose **Submit quotation**. A valid quotation shows **Submitted and available to customer**.

As **traveller**, open **My profile → My travel requests → View request → Compare offers**. Open the tour's anonymous offer and **Shortlist offer**. The other services have separate shortlist controls. Take note of the selection and total. A shortlist creates no reservation or payment obligation.

## Revised and held quotations

As **experiences**, open the same quotation from **Quotations** and choose **Create revision draft**. Change the tour rate to NPR 4,300 and submit. The traveller now sees **Review updated offer**, NPR 4,600 and a prompt to review the current version before shortlisting again. The original offer URL no longer shows the prior price.

Create a third revision. Enter the synthetic business name in **Other material conditions**, then review and submit. The supplier should see **Submitted and under review**. The tour offer should no longer be visible to the traveller. The operator can inspect the exact version in **My profile → Platform operations → Quotation management** using the request reference, **Tours & Experiences** and **Held for review**. **View historical quotations** opens the separate read-only path for excluded categories.

## Restart

Stop the app in its terminal, run `pnpm demo:stop-db` and start again with `pnpm demo:start`. Sign in and verify the combined request's four offer groups, their saved shortlist choices and the operator's held tour record. Existing requests and accounts should also be available.

[Phase report](152_PHASE_5C2R4_COMPLETION_REPORT.md) · [Screenshots](phase-5c2r4-evidence/README.md) · [Acceptance and payment readiness](151_CONSUMER_QUOTATION_EXPERIENCE.md#readiness-for-a-separate-acceptance-checkpoint)
