import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { AccountPanel, accountRobots } from "@/components/accounts/account-layout";
import { MutationForm } from "@/components/accounts/mutation-form";
import { Container } from "@/components/layout/layout";
import { nepalDate } from "@/components/supplier-onboarding/application-summary";
import { Button } from "@/components/ui/button";
import { applicationLabels, applicationPath, applicationsPath, canEditApplication } from "@/features/supplier-onboarding/application";
import { currentActor } from "@/server/auth/authorization";
import { protectedPage } from "@/server/auth/protected-page";
import { authLink } from "@/server/auth/return-path";
import { startSupplierApplication } from "@/server/supplier-onboarding/actions";
import { listApplicantApplications } from "@/server/supplier-onboarding/applications";
import { supplierSubmissionEnabled } from "@/server/supplier-onboarding/config";

export const metadata: Metadata = { title: "Supplier applications · Ghumioo", robots: accountRobots };

export default async function SupplierApplicationEntry() {
  const request = await headers();
  const actor = await currentActor(request).catch(() => null);
  const applications = actor ? await protectedPage(listApplicantApplications(request), applicationsPath) : [];
  const hasOpen = applications.some(({ status }) => !["approved", "rejected", "withdrawn"].includes(status));
  const submissionOpen = supplierSubmissionEnabled() || applications.some(({ id }) => supplierSubmissionEnabled(id));

  return (
    <Container className="py-section">
      <AccountPanel title="Supplier applications" intro="Tell us about your business, the services you offer and the areas you cover.">
        <p className="rounded-xl bg-[#edf3ff] p-4 text-body">
          {submissionOpen ? "You can submit your completed application for review." : "You can prepare and save a private draft. Application submission is currently closed."}
        </p>
        {actor ? (
          <>
            {!hasOpen && <MutationForm action={startSupplierApplication} label="Start an application" />}
            {applications.length ? <ul className="divide-y rounded-xl border bg-card px-4">
              {applications.map(({ id, businessName, status, updatedAt }) => <li key={id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                <div className="min-w-0">
                  <h2 className="wrap-anywhere text-card-title font-title">{businessName || "Untitled business application"}</h2>
                  <p className="text-label text-muted-foreground">{applicationLabels[status]} · Updated {nepalDate.format(updatedAt)}</p>
                </div>
                <Button asChild variant="outline"><Link href={applicationPath(id)}>{canEditApplication(status) ? "Continue application" : "View application"}</Link></Button>
              </li>)}
            </ul> : <p className="text-body text-muted-foreground">You haven’t started a supplier application.</p>}
          </>
        ) : (
          <div className="flex flex-wrap gap-3">
            <Button asChild><Link href={authLink("/register", applicationsPath)}>Create an account</Link></Button>
            <Button asChild variant="outline"><Link href={authLink("/login", applicationsPath)}>Sign in to apply</Link></Button>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-4 border-t pt-4">
          <Link href={actor ? "/supplier" : authLink("/login", "/supplier")} className="focus-ring text-label font-semibold text-link">
            {actor ? "My supplier workspaces" : "Partner sign in"}
          </Link>
          <Link href="/partners" className="focus-ring text-label font-semibold text-link">Back to partner programme</Link>
        </div>
      </AccountPanel>
    </Container>
  );
}
