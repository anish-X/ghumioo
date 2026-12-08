# Supplier onboarding schema and security

`004_supplier_onboarding.sql` adds the application, immutable revisions, canonical scope records and an immutable transition history. A deferred foreign key ties the application to its current revision. A partial unique index permits one open application per applicant. Opening an existing application returns the same ID. Review history retains submitted revisions and decision feedback. A revision and a separate optimistic version protect both edits and review decisions.

| State | Allowed next action and actor |
| --- | --- |
| Draft | Applicant saves, submits with the gate enabled, or withdraws |
| Submitted | Reviewer begins review, or applicant withdraws |
| Under review | Reviewer requests corrections, approves or rejects, or applicant withdraws |
| Action required | Applicant edits, resubmits with the gate enabled, or withdraws |
| Approved, rejected, withdrawn | Read-only history |

A verified active account holds the applicant role. Platform administrators can review submitted work other than their own. They only receive the last submitted revision while corrections are in progress. Each save and transition rechecks authorization and state. Retried transitions resolve to their already committed result for the same actor, input and version. Explicit review feedback is separate from the platform audit record. Audit metadata contains structured IDs and status/version information.

Approval locks the application and confirms the applicant is still active and verified. It provisions one supplier organization and one owner membership, links the application and appends the decisions and audit events in the same transaction. A normalized legal-name match stops approval if an organization already exists and requires operational reconciliation. The workflow does not guess an existing owner or link by name. The new organization starts pending verification and ineligible. These are separate from application approval and product publishing.

Business and contact information is accepted only in authenticated POST bodies. The review search also uses a protected POST. Account, application, workspace and review pages use private no-store headers. Public return URLs contain allowlisted paths and opaque IDs. Runtime roles cannot modify historical revisions, scope or decisions. Existing membership authorization controls workspace and team access.

Category-aware guidance is derived from the catalogue templates. No documents, files, evidence objects or presigned URLs are accepted. Submission in the normal configuration stays closed. A production evidence policy requires approved category obligations, a protected object store, scoped access, scanning, review and retention. Approval feedback and business registration references also need retention and support ownership before public intake.
