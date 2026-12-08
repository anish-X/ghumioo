# Account and organization interfaces

Accounts use a focused Geist layout with the official Ghumioo lockup, help navigation and a 448 px desktop form. Sign-in, account creation, verification resend, password recovery and reset go through Better Auth. Inputs provide native validation and password visibility, and forms announce loading, success and server errors. Account security exposes verified-email recovery, sign-out and revocation of other sessions.

The authenticated workspace has a compact desktop sidebar and a stacked phone layout. It links to profile editing, Travel Bidding, organizations and security. My Trips and Saved experiences retain honest availability pages. Organization members reach their workspaces from their scoped list. Owner and administrator screens display organization status, permitted supplier information and roster controls. Addressed verified invitations can be redeemed from the list. Operations uses the existing platform-admin boundary and audited supplier and customer actions.

## Local verification

Testing at the normal `localhost:3000` application registered and verified a disposable traveller, supplier owner and operator through the loopback mailbox. The traveller signed in, restored a 36-person charter with its Nepal-local time, edited their profile and confirmed the saved name after signing out and back in. The operator was granted platform authority through `pnpm db:grant-admin` and created a supplier with a verified owner. Independent browser contexts tested invitation redemption, role changes, restricted controls, denied workspace access and membership revocation. Account Security signed out a second verified browser session. The operator updated supplier verification and eligibility, suspended and reinstated the organization, and suspended and reinstated the disposable customer. A separate controlled Next development process used the same persisted development account and retained its profile and session after a restart.

[Desktop and phone screenshots and verification log](../../references/recovery/account-recovery/)
