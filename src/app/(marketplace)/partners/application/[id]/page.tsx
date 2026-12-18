import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { AccountPanel, accountRobots } from "@/components/accounts/account-layout";
import { IncompleteContactBanner } from "@/components/accounts/incomplete-contact-banner";
import { AccountField, MutationForm } from "@/components/accounts/mutation-form";
import { ConfirmAction } from "@/components/authenticated/confirm-action";
import { Container } from "@/components/layout/layout";
import { ApplicationEditor } from "@/components/supplier-onboarding/application-editor";
import { ApplicationSummary, ApplicationTimeline } from "@/components/supplier-onboarding/application-summary";
import { SupplierDocumentPanel } from "@/components/supplier-onboarding/document-panel";
import { Button } from "@/components/ui/button";
import { applicationLabels, applicationPath, applicationsPath, canEditApplication, supplierPath } from "@/features/supplier-onboarding/application";
import { readProfile } from "@/server/accounts/profile";
import { protectedPage } from "@/server/auth/protected-page";
import { applicantDecision } from "@/server/supplier-onboarding/actions";
import { readApplicantApplication } from "@/server/supplier-onboarding/applications";
import { supplierSubmissionEnabled, supplierVoicePilotApplication } from "@/server/supplier-onboarding/config";
import { issueSupplierVoiceCode, saveSupplierVoicePhone } from "@/server/supplier-onboarding/voice-actions";

export const metadata: Metadata = { title: "Supplier application · Ghumioo", robots: accountRobots };

const statusDescription = {
  draft: "Your application is private while you work on it.",
  submitted: "Your application is in the review queue.",
  under_review: "A reviewer is checking your submitted application.",
  action_required: "Read the reviewer’s feedback, make your corrections and submit the updated application.",
  approved: "Your supplier workspace is ready. Verification and eligibility are shown separately there.",
  rejected: "Review the decision in your application history. You can start a new application from your applications page.",
  withdrawn: "This application is closed. Your saved details remain visible in your account.",
};

export default async function ApplicantPage({ params }: PageProps<"/partners/application/[id]">) {
  const { id } = await params;
  const requestHeaders = await headers();
  const [app, profile] = await protectedPage(
    Promise.all([readApplicantApplication(requestHeaders, id), readProfile(requestHeaders)]),
    applicationPath(id),
  );
  const editable = canEditApplication(app.status);
  const voicePilot = editable && supplierVoicePilotApplication() === app.id;
  const voicePhoneForm = voicePilot && !profile.contact.phoneVerified &&
    <MutationForm action={saveSupplierVoicePhone.bind(null, app.id)} label="Save mobile number">
      <AccountField label="Mobile number, including country code" name="phone" type="tel" autoComplete="tel" maxLength={32} />
    </MutationForm>;

  return (
    <Container className="py-section [&>section]:mx-auto">
      <AccountPanel title={app.draft.legalName || "Supplier application"}>
        <Link href={applicationsPath} className="focus-ring text-label font-semibold text-link">Back to supplier applications</Link>
        {voicePilot ? <section className="space-y-3 rounded-xl border p-3 sm:p-4" aria-labelledby="supplier-mobile-heading">
          <h2 className="text-card-title font-title" id="supplier-mobile-heading">Mobile verification</h2>
          {profile.contact.phoneVerified ? <p className="text-label">Mobile number verified.</p> : profile.contact.phoneMasked ? <>
            <p className="text-label">Coordinate a call with Ghumioo before generating your code. Share it only when Ghumioo calls your saved number {profile.contact.phoneMasked}.</p>
            <MutationForm key={profile.contact.phoneMasked} action={issueSupplierVoiceCode.bind(null, app.id)} label="Generate call code" codeLabel="Call verification code" />
            <details><summary className="focus-ring flex min-h-touch cursor-pointer items-center text-label font-semibold text-link">Change saved mobile number</summary>{voicePhoneForm}</details>
          </> : voicePhoneForm}
        </section> : <IncompleteContactBanner contact={profile.contact} nextPath={applicationPath(id)} />}
        <section className="space-y-2 rounded-xl border bg-muted/60 p-3 sm:p-4" aria-labelledby="supplier-application-status">
          <h2 className="text-card-title font-title" id="supplier-application-status">{applicationLabels[app.status]}</h2>
          <p className="text-label">{statusDescription[app.status]}</p>
          {app.status === "action_required" && <p className="wrap-anywhere whitespace-pre-wrap text-body">{app.history.find(({ action }) => action === "request_corrections")?.feedback}</p>}
          {app.organizationId && <Button asChild><Link href={supplierPath(app.organizationId)}>Open supplier workspace</Link></Button>}
        </section>
        {editable
          ? <ApplicationEditor key={`${app.id}:${app.status}`} id={app.id} initial={app.draft} currentVersion={app.version} submissionEnabled={supplierSubmissionEnabled(app.id)} />
          : <ApplicationSummary draft={app.draft} />}
        <SupplierDocumentPanel request={requestHeaders} applicationId={app.id} revision={app.revision} categoryIds={app.draft.categories} />
        {!editable ? <ApplicationTimeline history={app.history} /> : app.history.length > 0 &&
          <details className="rounded-xl border px-4">
            <summary className="focus-ring min-h-11 cursor-pointer py-3 text-label font-semibold">Review history</summary>
            <div className="border-t py-3"><ApplicationTimeline history={app.history} /></div>
          </details>}
        {!(["approved", "rejected", "withdrawn"] as const).some((state) => state === app.status) &&
          <div className="border-t pt-3">
            <ConfirmAction label="Withdraw application" confirm="Confirm withdrawal"
              description="Close this application. Your saved details will remain in your application history."
              action={applicantDecision.bind(null, app.id, app.version, "withdraw")} />
          </div>}
      </AccountPanel>
    </Container>
  );
}
