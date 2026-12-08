# Supplier workspace implementation

The business shell uses the Ghumioo identity and a direct return to the personal account. `/supplier` lists active workspaces for the signed-in account and links to invitations and applications. `/supplier/[id]` shows the organization, membership role, approved business profile and scope, verification and eligibility. Organizations originally provisioned by operations remain usable and show the business information recorded at provisioning.

`/supplier/[id]/team` shares the existing invitation and role controls with customer organization pages. Owners manage member and administrator roles. Organization administrators manage permitted members. Ordinary members see their role and can open the organization workspace. The server rechecks live membership on workspace access and checks role permissions on each team mutation. The profile projection excludes the applicant’s private registration reference and their review feedback.

Members with several supplier organizations can switch through the scoped workspace list. The workspace describes products, bookings, Travel Bidding and settlements as future capabilities. It shows no placeholder commercial data.
