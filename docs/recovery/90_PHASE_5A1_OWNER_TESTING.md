# Phase 5A.1 owner testing

## Start the normal development app

From the project root, use a supported Node version and the repository’s pinned pnpm. The provided setup expects PostgreSQL client/server binaries and OpenSSL.

**Terminal 1**

```sh
pnpm install --frozen-lockfile
pnpm dev:setup
pnpm dev:mail
```

**Terminal 2**

```sh
pnpm dev --hostname localhost
```

**Terminal 3**

```sh
pnpm dev:diagnose
```

- Registration is at [http://localhost:3000/register](http://localhost:3000/register).
- The mailbox is at [http://127.0.0.1:8025/](http://127.0.0.1:8025/). It catches mail from SMTP at `127.0.0.1:1025`. Refresh to read new messages. A restart clears the inbox.
- Use `localhost:3000` for app links. The app origin must match `BETTER_AUTH_URL`, including hostname and port. The setup script migrates the existing project-owned databases and leaves the system PostgreSQL cluster alone.
- The readiness command checks runtime grants, required tables, sender syntax, SMTP connectivity, inbox reachability and the canonical sign-in page. For an outage, start the catcher and refresh the inbox. Queued attempts retry automatically. Use **Resend verification** after the cooldown when you need a fresh link.

## Exercise each role

1. **Customer.** Use a fresh address such as `owner-customer@example.test`. Enter a display name and email, then select **Send verification link**. The pending screen displays the address. If you entered it incorrectly, choose **Change email address** and submit the correction. Open the latest message in the local inbox, confirm your display name, choose a password of at least 15 characters and sign in. You will reach [My profile](http://localhost:3000/account). Complete these steps again with fresh addresses for the other roles below.
2. **Travel Bidding.** Start from [Travel Bidding](http://localhost:3000/custom-trips) or [Start a private trip plan](http://localhost:3000/account/travel-requests/new). Select **Create private draft**. Reopen the draft from [My travel requests](http://localhost:3000/account/travel-requests). Normal development keeps submission closed.
3. **Supplier applicant.** In a separate browser profile, open [Become a Supplier](http://localhost:3000/partners). Select **Apply to become a supplier**, then **Sign in to apply** and **Create an account**. Verify a fresh address such as `owner-supplier@example.test` and sign in. The return destination is [the supplier application entry](http://localhost:3000/partners/apply). Start the application and use **Save and continue**. Reopen it from the same entry to check the saved draft.
4. **Local reviewer.** Register and verify a fresh account such as `owner-reviewer@example.test`. Run the command below using the exact verified address, then sign in at [Platform operations](http://localhost:3000/operations/foundation). Open **Supplier applications** to inspect the protected review queue. The local grant checks the project-owned development database, rejects production execution and requires an active verified identity.
5. **Existing approved supplier fixture.** In Platform operations, use **Create a supplier organization** with the verified supplier’s email. Create two disposable organizations if you want to test switching. Set **Verification** to **verified** and **Eligibility** to **eligible**, then select **Save supplier review**. This provisions a local workspace through normal operator authorization. It leaves applicant submission closed. Sign out of the supplier browser, return to [Become a Supplier](http://localhost:3000/partners) and use **Partner sign in**. Open an organization, navigate to **Team**, and switch organizations. Invite a third verified local account to test the role and team access. Its invite arrives in the local inbox. Redeem the code in [Organizations](http://localhost:3000/account/organizations) using the invited account. Try the first organization’s URL using a customer account to confirm the tenant boundary.
6. **Submission and application approval.** Use the isolated supplier suite below for submitted → under review → corrections → submitted → approval → workspace. It runs against the separate `ghumioo_test` database with supplier submission explicitly enabled and Travel Bidding submission closed. The test figures and records are fixtures.

```sh
pnpm db:grant-admin --local owner-reviewer@example.test
pnpm build --webpack
pnpm test:supplier:browser
```

Keep passwords in the browser or a password manager. The reviewer command takes the verified email only. Authentication and verification use the same production application code on the disposable loopback test server. Never copy fixture credentials or local configuration to a public deployment.

## Recovery checks

Use [Forgot password](http://localhost:3000/forgot-password) and follow the latest inbox message. Choose a new password and sign in again. A separate previously signed-in browser should be signed out on its next protected request. Use [Account security](http://localhost:3000/account/security) to test a verified email change. The current address remains active until the link to the new address is confirmed. The old mailbox gets a change notice and existing sessions are revoked after confirmation.

For an SMTP outage drill, stop only the mailbox process, submit registration and confirm that the pending screen reports the offline inbox. Restart `pnpm dev:mail` without changing database records. Refresh the inbox and allow time for the backoff worker. Open the received link and complete sign-in. A consumed or expired sign-in recovery link offers a path back to sign-in or to request another link.
