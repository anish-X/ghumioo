# Phase 5B.2 quotation authorization and lifecycle

## Lifecycle

| State | Meaning and permitted transition |
|---|---|
| Empty | An active grant has no quotation. Creating the draft is idempotent. |
| Draft | An explicit save persists private inputs. A successful review saves a complete draft and its exact deadline. Editing and saving again clears the review and requires a fresh review. |
| Submitted | A reviewed draft becomes an immutable version and clears the draft in the same transaction. The current version can be withdrawn or used to seed a new draft. |
| Superseded | Submitting a later version supersedes the earlier unwithdrawn version. An open revision draft leaves the prior offer's status unchanged. |
| Withdrawn | A recorded event closes the current unexpired version. It remains in history. A later version may be created under the same live grant. Withdrawing a version never reactivates an earlier version. |
| Expired | The latest unwithdrawn version has reached its fixed deadline while grant access is still live. It remains visible to an authorized supplier and can seed a revision draft. |
| Unavailable | The grant or reader has lost access. Reads and writes fail closed, including direct history URLs. Stored revisions and audit records remain available for governed retention. |

A revision draft copies the prior terms and structured service details, resets the availability confirmation, and requires another server review. A repeated submit of the same reviewed edit version returns safely under live authorization. A repeated withdrawal of the same version is idempotent under live authorization. The quotation row serializes changes and its edit version rejects stale mutations. Detached reviews and forged amounts cannot replace the saved snapshot at submission.

## Live authorization

`withActor` resolves the current session and locks the active verified account and session. The service checks the isolated gate and holds shared row locks for the active supplier organization, owner/admin membership, request, grant, profile, consent and approved application. The lock order follows the grant and consent flows. Rechecking the grant, current request revision and matching scope after lock acquisition prevents writes based on a stale decision. The service checks the database clock after obtaining the quote lock. Operators continue to issue and revoke grants through Phase 5B.1.

Grant expiry or revocation, consent expiry or withdrawal, request cancellation or replacement, supplier suspension, verification or commercial changes, and loss of approved coverage close access. A member downgrade, membership revocation or invalid session denies access for that actor. An unavailable response leaves expired or invalidated history private. An operator or retention process needs its own approved access contract for closed rows. [Phase 5B.1 grant lifecycle](102_PHASE_5B1_OPPORTUNITY_AUTHORIZATION.md) · [Quotation authorization](../../src/server/quotations/authorization.ts)
