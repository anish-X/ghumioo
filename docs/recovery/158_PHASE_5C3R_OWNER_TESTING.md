# Phase 5C.3R owner walkthrough

Use the persistent synthetic demo. From the repository, run `pnpm demo:credentials` in a private terminal for the local credentials. With the app stopped, `pnpm demo:start` starts the default demo, worker and mailbox. Open separate browser sessions as **traveller**, **transport**, **hotel-lakeside** or **hotel-foothills**, **experiences**, and **operator**. [Open the demo](http://127.0.0.1:3105/login)

## Request independent service schedules

1. Choose **Get custom travel quotes** on the homepage or **Start a new travel request** from your profile. Create a private draft.
2. Choose the four services. In **Requirements**, open each service and choose **Service dates**. For a January example, set Pokhara Hotels & Stays from January 12 to 15 with two rooms and three guests. Set Transport in Kathmandu on January 11 at 09:15 for six passengers. Set Bus Rentals in Kathmandu on January 14 at 08:00 for eight passengers. Set Tours & Experiences in Pokhara for four participants and four hours. Use future dates appropriate for the current date.
3. Set the default itinerary and party in **Trip details**. Review the individual locations, dates, quantities and party sizes, submit, then grant sharing consent from the dashboard.
4. Use each supplier’s **Notifications** or **Opportunities** to open its quotation. Verify that each supplier receives its own service schedule and participant count.

## Choose and accept

1. Publish valid quotes through the existing supplier review and submit flow. The hotel walkthrough supplies sample nightly rates and fees. For dated Transport and Bus Rentals, use the requested service dates and enough seats for that service. [Hotel example](148_PHASE_5C2R3_OWNER_TESTING.md#hotel-only-request)
2. As **traveller**, choose **Compare offers**, open a current offer, then choose **Choose this offer**. The private **Shortlist offer** control is independent.
3. **Review your trip** shows the exact quoted price and availability. Choose **Accept these terms**, then **Accept exact terms** for a ready service. It should read **Accepted · payment not available**. Choose and accept only the services you want. Selecting two out of four shows a partial trip total.
4. For a conditional tour, choose a current offer and enter a future date. Send **Request availability confirmation**. As **experiences**, open **Supplier workspaces → Notifications → Availability requests → Review availability request**. Confirm the exact dates and terms. Return to the traveller review, refresh and accept the exact terms. The provider can also decline or require revised terms. A new version requires a fresh review and selection.
5. To replace an accepted choice, use **Cancel accepted selection** first. Visit **Accepted selections** to see the preserved original terms.
6. As **operator**, open **Platform operations → Quotation management → Offer selection oversight**. Filter by the request reference and inspect the exact terms, availability result and source version. Other customers and suppliers cannot open these records.

To verify persistence, stop the app, run `pnpm demo:stop-db`, then `pnpm demo:start`. Reopen the same trip review and check the saved selections and price. This demo creates no payment obligation, inventory hold, booking confirmation or contact access.

[Phase report](157_PHASE_5C3R_COMPLETION_REPORT.md) · [Screenshots](phase-5c3r-evidence/README.md) · [Payment readiness](156_PHASE_5C3R_CUSTOMER_EXPERIENCE_AND_PAYMENT_READINESS.md)
