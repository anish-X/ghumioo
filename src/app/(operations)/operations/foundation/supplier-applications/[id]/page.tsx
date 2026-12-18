import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { OperationsPage, operationLink } from "@/components/operations/layout";
import { MutationForm } from "@/components/accounts/mutation-form";
import { ApplicationSummary, ApplicationTimeline, BusinessDetails } from "@/components/supplier-onboarding/application-summary";
import { SupplierDocumentPanel } from "@/components/supplier-onboarding/document-panel";
import { ReviewDecision } from "@/components/supplier-onboarding/review-decision";
import { applicationLabels, reviewPath } from "@/features/supplier-onboarding/application";
import { protectedPage } from "@/server/auth/protected-page";
import { reviewerDecision } from "@/server/supplier-onboarding/actions";
import { readReviewApplication } from "@/server/supplier-onboarding/applications";

export const metadata: Metadata = { title: "Review supplier application · Ghumioo" };

export default async function SupplierReviewDetail({ params }: PageProps<"/operations/foundation/supplier-applications/[id]">) {
  const { id } = await params;
  const request = await headers();
  const app = await protectedPage(readReviewApplication(request, id), `${reviewPath}/${id}`);
  return (
      <OperationsPage title={app.draft.legalName} intro={`${applicationLabels[app.status]} · Submitted revision ${app.reviewedRevision}`}
        back={<Link className={operationLink} href={reviewPath} prefetch={false}>Back to supplier review queue</Link>}>
        <section className="space-y-3 rounded-xl bg-[#edf3ff] p-4" aria-labelledby="applicant-context">
          <h2 id="applicant-context" className="text-card-title font-title">Applicant</h2>
          <BusinessDetails entries={[
            ["Account name", app.applicant.name], ["Account email", app.applicant.email],
            ["Email verification", app.applicant.verified ? "Verified" : "Pending"], ["Account status", app.applicant.status],
          ]} />
        </section>
        {app.status === "action_required" && <p className="text-label text-muted-foreground">This view shows the last submitted revision while the applicant makes corrections.</p>}
        <ApplicationSummary draft={app.draft} />
        <SupplierDocumentPanel request={request} applicationId={app.id} revision={app.reviewedRevision} reviewer />
        {(app.status === "submitted" || app.status === "under_review") && <section className="space-y-3 rounded-xl border p-4" aria-labelledby="review-action">
          <h2 id="review-action" className="text-section-title font-title">Review decision</h2>
          {app.status === "submitted" ? <MutationForm label="Begin review" action={reviewerDecision.bind(null, id, app.version, "begin_review")} /> : (
            <div className="flex flex-wrap gap-2">
              <ReviewDecision label="Request corrections" explanation="Return the application to the customer so they can update it."
                action={reviewerDecision.bind(null, id, app.version, "request_corrections")} />
              <ReviewDecision label="Approve application" explanation="Create the supplier organization and grant the verified applicant owner access. Verification and eligibility remain pending separate decisions."
                action={reviewerDecision.bind(null, id, app.version, "approve")} />
              <ReviewDecision label="Reject application" explanation="Close this application with a reason. The applicant can start a new one."
                action={reviewerDecision.bind(null, id, app.version, "reject")} />
            </div>
          )}
        </section>}
        {app.organizationId && <Link href={`/operations/foundation/supplier-organizations/${app.organizationId}`} prefetch={false} className={operationLink}>Manage organization verification and eligibility</Link>}
        <ApplicationTimeline history={app.history} />
      </OperationsPage>
  );
}
