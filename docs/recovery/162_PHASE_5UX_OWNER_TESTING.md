# Phase 5UX owner walkthrough

Use the existing persistent synthetic demo on loopback. If the app is stopped, run `pnpm demo:start` from the repository. Use `pnpm demo:credentials` in a private terminal. Open separate browser profiles for the traveller, suppliers and operator. Two tabs in the same browser profile share the sign-in cookie. [Open the demo](http://127.0.0.1:3105/login)

For Phase 5UX.8, the same walkthrough works in the separate production preview. It uses the same synthetic profiles and asks you to sign in again. [Open the production preview](http://127.0.0.1:3106/login) · [Production screenshots and exact routes](phase-5ux8-evidence/README.md)

## Portal transitions

1. As **transport**, choose **Supplier workspaces** from **My profile** once, then open **Demo Valley Transfers**. Under browser network throttling, a pending indicator should appear beside the selected entry. Only the selected workspace should open.
2. Use **Opportunities**, **Quotations**, **Notifications** and **Business profile and coverage** from the supplier menu. On a narrow screen, open the menu with a single tap or the Enter key. Use **All workspaces** to leave the business context. Reload an existing opportunity and try browser Back and Forward.
3. As **operator**, choose **Platform operations** once. The overview gives access to review queues and capability-scoped quotation work. Open a held quotation, inspect its version, then return. For a different browser profile signed in as **traveller**, opening that private URL should fail closed.
4. Open two tabs in the supplier's browser profile. Sign out in one. A protected reload in the other should ask for sign-in. A traveller in a separate browser profile should stay signed in.

## Request, publish and accept

1. As **traveller**, start a private travel request. Choose a single service or all four. In **Requirements**, choose whether the service follows trip dates and party or uses its own. Check the schedule, time and party in **Review**, then submit. Give sharing consent from the top of the request dashboard.
2. As **hotel-lakeside**, **transport**, or **experiences**, open the relevant opportunity. Find it by category, locality or reference. Check the requested schedule, quantity and party before drafting. Enter the service pricing and availability, save, and open **Review quotation** to confirm the validated totals and expiry. Submit through its existing final action.
3. As **traveller**, open **Compare offers**. Compare price, dates and availability inside each service. Verify **Shortlist offer** leaves the choice independent. Open an exact offer version and choose it. Open **Review your trip** and check whether the total is partial.
4. For a flexible service, enter the proposed dates, request confirmation, and open it as the matching supplier in **Notifications → Availability requests**. Confirm the exact available dates and terms. Refresh the traveller review and choose **Accept these terms**. Verify the date, amount, version, and accepted status. Acceptance saves the exact terms without a payment, inventory hold or booking.
5. As **operator**, use **Quotation management → Offer selection oversight** and search by request reference. Open the decision history and exact-price breakdown. Use **Accepted selections** as the traveller to verify the selected history.

## Repeat the browser checks

Run the portal checks with `pnpm exec playwright test --config playwright.demo.config.ts phase-5ux-navigation.spec.ts`. To run the tour acceptance journey on a fresh request, set `GHUMIOO_ACCEPTANCE_DEMO=true` and `GHUMIOO_ACCEPTANCE_FRESH_TOUR=true`, choose a temporary `GHUMIOO_ACCEPTANCE_STATE` prefix and `GHUMIOO_DEMO_EVIDENCE` folder, then run the same demo configuration with `phase-5b.spec.ts --grep 'acceptance tour confirms anonymous dates'`. The fresh run uses the demo's normal forms and writes its test references under the chosen prefix.

Set `GHUMIOO_TEST_DEMO_PREVIEW=true` for either browser check to use the production preview.

[Service-by-service demo instructions](158_PHASE_5C3R_OWNER_TESTING.md) · [Before and after](phase-5ux-evidence/README.md) · [Phase 5UX verification](161_PHASE_5UX_VERIFICATION.md)
