# Supplier application implementation

`/partners/apply` presents sign-in and registration to visitors. A verified applicant can start or resume, see saved status and visit an existing workspace from the same page. The private wizard covers business identity, contact, catalogue service categories and geography, category-aware review guidance, and a final review. Save and continue persists the next step. Save draft persists an incomplete application. Approved, rejected and withdrawn applications keep read-only histories.

`/operations/foundation/supplier-applications` contains the protected review queue. Search by legal name and filter by submitted status. A reviewer can begin review, request corrections, approve or reject. Confirmation dialogs collect applicant-visible feedback. Resubmission puts a newer revision back in the queue. Approval creates an active supplier organization with pending verification and ineligible commercial status. The existing operations page manages those later decisions.

The local default allows saved drafts. The isolated integration and browser tests explicitly enable `SUPPLIER_APPLICATION_SUBMISSION_ENABLED`. Travel Bidding retains its independent flag. The server owns transition validation and a failed change stays on the current state.
