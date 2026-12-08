# Phase 5B.2 owner testing

For everyday browser access, use the [Phase 5B owner quick start](116_PHASE_5B_OWNER_QUICK_START.md). The steps below describe the earlier isolated browser harness.

From the repository root, apply migration 009 and runtime grants, build, and run the isolated quotation browser suite. It creates disposable traveller, operator and supplier accounts through local SMTP. It provisions submitted request and approved supplier fixtures and performs consent and grant issuance through the browser. Both public intake settings are off in this harness.

```sh
bash scripts/setup-local.sh
pnpm exec next build --webpack
pnpm test:foundation:browser quotations.spec.ts
```

Add `--headed` to watch in Chromium. Use `-g '390 × 844'` for the phone-focused hotel journey, or `-g 'flexible charter'` to see conditional availability. The optional `GHUMIOO_QA_EVIDENCE` environment variable changes the screenshot directory.

For manual interaction, run the phone case with the Playwright Inspector. Step through fixture setup and grant creation, then pause at the supplier workspace navigation. Use the merchant tab for the steps below while the isolated server is running. Run a fresh automated case to verify assertions after manual edits.

```sh
pnpm test:foundation:browser quotations.spec.ts -g '390 × 844' --debug
```

In an isolated fixture session, follow **Supplier workspace → Opportunities → Hotels & Stays → Open quotation**. Create a private draft. Enter two family rooms, three guests per room, two nights and breakfast. Use the first day in the shared exact window. Confirm availability, enter `3250.50` per room and a `250.25` charge labelled “Room setup”, then enter check-in and check-out conditions. Save and reload to verify persistence. Review should show an NPR 6,751.25 total and a Nepal-time validity deadline. Submit the test version, expand it in **Quotation history**, and create a revision draft to verify that confirmation must be given again. Submit the revised version, inspect the superseded one, then withdraw the current version. Revoking the opportunity in Operations should remove access to the quotation URL and its history.

For a flexible charter, verify that the composer asks for date conditions and confirms conditional availability on review. In regular development, the opportunity list remains closed to test disclosure and the quotation URL shows the unavailable response. Do not enable gates on a real dataset for this review.

```sh
pnpm test
pnpm test:integration
pnpm test:foundation:browser
pnpm exec playwright test
pnpm typecheck
pnpm lint
git diff --check
```

[UX and capture index](113_PHASE_5B2_UX_AUDIT_AND_SCREENSHOTS.md) · [Completion and exact test outcomes](114_PHASE_5B2_COMPLETION_REPORT.md)
