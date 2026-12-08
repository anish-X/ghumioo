# Phase 5A supplier onboarding plan

The current `/partners` page explains the programme. `/partners/apply` shows the onboarding status and sends existing partners to their authorized workspaces. Operations can still provision a supplier with a verified owner.

1. Define which verified applicants can start an application and which company data, documentation and authorizations are needed for each category. Establish approved retention, document storage, support ownership and malware scanning before accepting uploads.
2. Add a private application draft with business identity, contacts, categories, geography and relevant evidence. Separate applicant access, organization access and named platform review permissions. Use explicit invitations and an auditable owner handoff.
3. Implement submitted, under review, action needed, approved and rejected states. Approval should transactionally connect the approved applicant to one supplier organization and record scope, reason and applicable verification.
4. Make onboarding progress and review feedback accessible across phone and desktop. Confirm commercial disclosures and category rules before offering listing publication.
5. Verify authorization, persistence, duplicate applications and review races using dedicated PostgreSQL and browser tests. Confirm that approved organizations can open their workspace. Keep Travel Bidding matching and quotation authoring in the separately authorized Phase 5B scope.
