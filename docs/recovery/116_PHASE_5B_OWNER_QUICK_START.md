# Phase 5B owner quick start

This walkthrough covers historical manual matching. Use `GHUMIOO_GEO_FIXTURES=legacy pnpm demo:start` for those steps. For the current automatic demo, see the [Phase 5C.2R.1 owner walkthrough](141_PHASE_5C2R1_OWNER_TESTING.md).

The Phase 5B walkthrough below records the historical fixture workflow. Use its account and supplier onboarding pointers, and follow the current Phase 5C.1R guide for customer comparison and publication. The replacement presents reviewed anonymous offers for Transport and Bus Rentals. [Current demo owner guide](137_PHASE_5C1R_DEMO_OWNER_TESTING.md)

## Initialize and start

From the repository root, use Node 24 or a supported version from `package.json`, the pinned pnpm version, and PostgreSQL server and client binaries on your PATH (`initdb`, `pg_ctl`, and `psql`). Run as your normal operating-system user.

```sh
pnpm install --frozen-lockfile
pnpm demo:init
pnpm demo:credentials
pnpm demo:start
```

Initialize a new demo once. On an existing demo, use `pnpm demo:migrate` after pulling schema changes. It applies forward migrations and runtime grants without seeding accounts or changing credentials. Keep the terminal running for the web app and demo mailbox.

Keep the legacy Phase 5C.1a messaging gate disabled. Phase 5C.0R supersedes the direct communication design and pauses the planned 5C.1b route work. [Historical Phase 5C.1a completion report](128_PHASE_5C1A_COMPLETION_REPORT.md)

| Open | URL |
| --- | --- |
| Demo sign-in | [http://127.0.0.1:3105/login](http://127.0.0.1:3105/login) |
| Traveller account | [http://127.0.0.1:3105/account](http://127.0.0.1:3105/account) |
| My travel requests | [http://127.0.0.1:3105/account/travel-requests](http://127.0.0.1:3105/account/travel-requests) |
| Platform operations | [http://127.0.0.1:3105/operations/foundation](http://127.0.0.1:3105/operations/foundation) |
| Matching queue | [http://127.0.0.1:3105/operations/foundation/opportunities](http://127.0.0.1:3105/operations/foundation/opportunities) |
| Supplier workspaces | [http://127.0.0.1:3105/supplier](http://127.0.0.1:3105/supplier) |
| Demo mailbox | [http://127.0.0.1:8026/](http://127.0.0.1:8026/) |

Use `127.0.0.1` exactly. The account service checks the canonical origin. You can keep regular development on `localhost:3000` running alongside the demo.

## Demo identities

Run `pnpm demo:credentials` in a private terminal. It prints the generated password for each preverified local account. Use separate browser profiles or private sessions to keep roles signed in together. Suppliers share the same sign-in page. Public registration creates a normal traveller and uses the demo mailbox for verification.

| Account prefix | Role |
| --- | --- |
| `traveller` | Traveller. Owns the trip you create. |
| `other-traveller` | Second traveller. Useful for verifying that another traveller cannot open the trip. |
| `operator` | Platform administrator with access to the operations sidebar. |
| `hotel-lakeside` | Demo Lakeside Hotel owner. |
| `hotel-foothills` | Demo Foothills Hotel owner. |
| `hotel-sarangkot` | Demo Sarangkot Lodge owner. |
| `transport` | Demo Valley Transfers owner. Approved for Transport and Bus Rentals in Pokhara and Kathmandu. |
| `experiences` | Demo Pokhara Guides owner. Approved for Tours & Experiences and Attraction Tickets in Pokhara. |
| `pending` | Applicant with a submitted guesthouse application. Has no approved workspace. |
| `suspended` | Suspended, commercially ineligible hotel organization. Its owner can sign in to the personal account. |

Each prefix is followed by `@ghumioo.example.test`. Keep the credential output local. If a demo password has been changed, use **Forgot password** and the demo mailbox.

## Exercise the workflow

1. Sign in as the traveller. In **My profile → Travel Bidding**, choose **Start a new travel request** and **Create private draft**. Set the starting location to Kathmandu and primary destination to Pokhara. Select fixed dates in the future with at least three days between departure and return, or choose a four-day flexible trip.
2. Add **Hotels & Stays** with two rooms and set its service location to Pokhara. Add **Transport** with one requested service and set its service locations to Pokhara and Kathmandu. Continue through itinerary and budget. Enter a total trip budget and submit from review.
3. At the submitted request, check the supplier-sharing consent box and choose **Save sharing consent**. **Compare quotations** is available from this page and initially shows zero offers.
4. In a different browser profile, sign in as the operator. Open **My profile → Platform operations → Review matches**. Find the request by its request ID or destination. Select **Hotels & Stays**, review the proposed disclosure, then choose **Create test opportunity** for the three hotel businesses. Select **Transport** and issue an opportunity to Demo Valley Transfers. A suspended supplier should show ineligibility instead of an issuance action.
5. Sign in to each supplier in a separate session. From **My profile → Supplier workspaces**, open its workspace. Use **Opportunities → View opportunity → Open quotation**. You can also use **Open quotation** directly from an authorized opportunity list row.
6. Choose **Create quotation draft**. Complete the offered service details, availability confirmation, unit price and terms. For a hotel, the price is **per room for the whole stay**. For example, enter two twin rooms with two guests per room and two nights. For Transport, select a vehicle such as Van, enter seats, select the route scope, driver and fuel, and supply pickup conditions. Use a date within a fixed travel window, or fill flexible-date conditions. Example traveller-visible terms include “Check-in after 2 pm.”, “Breakfast included.” and “Subject to reconfirmation when dates are selected.” Select **Traveller-visible wording** in the composer to use the approved phrases. Save, reload, select **Review quotation**, and submit. **Open saved review** resumes a still-valid review after leaving the editor. **Quotations** in the supplier sidebar opens the management list.
7. Return to the traveller’s request and open **Compare quotations**. Select one hotel and one transport offer and compare **Estimated selected total** with the requested budget. Try **Switch selection** on a different hotel, then reload. **Remove selection** clears only that service. Check supplier-confirmed dates or conditional availability and exact validity in **View quotation**. Selections are private and non-binding.
8. Select the Lakeside offer. As Lakeside, open its submitted quotation, select **Create revision draft**, update the price, reconfirm availability and submit. The traveller estimate now excludes the old hotel price and shows a review message. Open the updated quotation and select it explicitly. Try withdrawal with another selected hotel and revoke a selected supplier grant from **Opportunity history**. Reload the traveller comparison to see each affected selection leave the estimate.
9. On the traveller’s submitted request, choose **Edit travel request → Create replacement draft**. Make a change. In a second tab, the original request and valid selections still work. Try **Discard replacement draft** and reopen the original. Then start another replacement, edit through the wizard and use **Submit replacement → Replace submitted request**. The previous opportunities, quotations and selections close. The replacement has its own unchecked consent form. **Cancel request** closes the current request and any private replacement draft.
10. Create a flexible-date request for **Hotels & Stays** and **Tours & Experiences** in Pokhara. Match Demo Lakeside Hotel and Demo Pokhara Guides. Create and select a conditional offer. Restart the demo and sign in again to verify the selection still shows its reconfirmation requirement.

## Stop, restart and troubleshoot

Press **Ctrl+C** in the demo terminal to stop the app and its mailbox. Stop only the separate PostgreSQL cluster with `pnpm demo:stop-db` if desired. Run `pnpm demo:start` to bring everything back. PostgreSQL retains demo records and the generated credentials. The local mail viewer keeps received messages in memory. If you stopped the demo after requesting a verification or reset message, request a fresh link on restart.

- **No demo banner or comparison link.** Confirm you opened port 3105 at `127.0.0.1` and started using `pnpm demo:start`. The regular development server and automated fixture environment have independent flags and databases.
- **Sign-in unavailable.** Check the app terminal. Ensure ports 3105, 55433, 1026 and 8026 are free for the demo. A temporary sign-in limit applies after repeated attempts, including activity across browser profiles. Wait a minute before retrying.
- **No suppliers to match.** Check that the request is submitted, consent is current, the exact service line is selected and the supplier's approved profile covers every service location. Declared rooms or fleet counts can prevent issuance where the units match. Availability is assessed through the supplier quotation.
- **No Open quotation action.** Use an active supplier owner or admin workspace. Check that the grant still belongs to that organization and exact submitted revision and that consent, grant expiry, approval and eligibility still permit access. A closed grant keeps quotation history private.
- **No offer on the traveller comparison.** The offer must be submitted, current, authorized and within its validity window. Supplier drafts and superseded versions are private. Use the exact current offer link from comparison.
- **Initialize fails.** Check PostgreSQL tools and inspect `.local-demo/postgres.log` locally. An existing development database is never a provisioning target. The demo uses the private `.local-demo/` directory, including its own database and generated secrets.

For repeatable UI verification of this same running application, install Chromium with `pnpm exec playwright install chromium`, then run the acceptance case below. It creates disposable QA trips by using the normal forms.

```sh
GHUMIOO_DEMO_EVIDENCE=references/recovery/phase-5b4 pnpm exec playwright test --config playwright.demo.config.ts --grep 'ordinary browsers|demo email'
# Stop the app, run pnpm demo:stop-db, then run pnpm demo:start. Check the same persisted selection.
GHUMIOO_DEMO_CHECK_RESTART=true pnpm exec playwright test --config playwright.demo.config.ts --grep 'persist after'
```

[Phase 5B.4 lifecycle and selection contract](120_PHASE_5B4_DECISION_CONTRACT.md) · [Recovery and verification record](117_PHASE_5B_RECOVERY_AND_VERIFICATION.md) · [Customer comparison policy](PHASE_5B3_CUSTOMER_COMPARISON.md)
