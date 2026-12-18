import type { Metadata } from "next";
import { headers } from "next/headers";
import { ArrowRight, BriefcaseBusiness, Building2, Compass, Heart, ShieldCheck, Ticket } from "lucide-react";
import { AccountPanel, accountRobots } from "@/components/accounts/account-layout";
import { IncompleteContactBanner } from "@/components/accounts/incomplete-contact-banner";
import { AccountField, MutationForm } from "@/components/accounts/mutation-form";
import { SignOutButton } from "@/components/accounts/session-controls";
import { PrivateLink } from "@/components/authenticated/private-link";
import { Button } from "@/components/ui/button";
import { applicationLabels, applicationPath, applicationsPath, canEditApplication } from "@/features/supplier-onboarding/application";
import { placeLabel } from "@/features/travel-requests/draft";
import { newRequestPath, requestsPath } from "@/features/travel-requests/planning";
import { saveProfile } from "@/server/accounts/actions";
import { readProfile } from "@/server/accounts/profile";
import { protectedPage } from "@/server/auth/protected-page";
import { verifyPhoneLink } from "@/server/auth/return-path";
import { listOrganizations } from "@/server/organizations/memberships";
import { listApplicantApplications } from "@/server/supplier-onboarding/applications";
import { readLatestTravelDraft } from "@/server/travel-requests/requests";

export const metadata: Metadata = { title: "My profile · Ghumioo", robots: accountRobots };

export default async function AccountPage() {
  const request = await headers();
  const [profile, draft, applications, organizations] = await protectedPage(Promise.all([
    readProfile(request), readLatestTravelDraft(request), listApplicantApplications(request), listOrganizations(request),
  ]), "/account");
  const application = applications.find(({ status }) => canEditApplication(status)) ?? applications[0];
  const hasSupplier = organizations.some(({ type }) => type === "supplier");
  const hasAgency = organizations.some(({ type }) => type === "agency");
  const hasOperations = profile.platformAdmin || profile.operatorMfaRequired;
  const { contact } = profile;

  const links = [
    { href: "/account/organizations", label: "My organizations", detail: hasAgency ? "Agency memberships and invitations" : "Memberships and invitations", icon: Building2 },
    { href: application ? applicationPath(application.id) : applicationsPath, label: application && canEditApplication(application.status) ? "Continue supplier application" : "Supplier applications", detail: application ? applicationLabels[application.status] : "Apply to offer your services", icon: BriefcaseBusiness },
    { href: "/trips", label: "My Trips", detail: "Booking history is currently unavailable", icon: Ticket },
    { href: "/account/saved", label: "Saved experiences", detail: "Saving experiences is currently unavailable", icon: Heart },
  ];

  return (
    <AccountPanel title="My profile" intro={profile.displayName} wide>
      {(hasSupplier || hasOperations || profile.quotationStaff) && (
        <nav aria-label="Workspaces" className="flex flex-wrap gap-2">
          {hasSupplier && <Button asChild variant="outline" className="min-h-touch">
            <PrivateLink fullPage href="/supplier"><Building2 aria-hidden /> Supplier workspaces</PrivateLink>
          </Button>}
          {hasOperations && <Button asChild variant="outline" className="min-h-touch">
            <PrivateLink fullPage href="/operations/foundation"><ShieldCheck aria-hidden /> Platform operations</PrivateLink>
          </Button>}
          {profile.quotationStaff && !hasOperations && <Button asChild variant="outline" className="min-h-touch">
            <PrivateLink fullPage href="/operations/foundation/quotations"><ShieldCheck aria-hidden /> Quotation management</PrivateLink>
          </Button>}
        </nav>
      )}
      <IncompleteContactBanner contact={contact} nextPath="/account" />
      <div className="grid min-w-0 items-start gap-5 md:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
        <section id="personal-information" aria-labelledby="personal-info-title" className="min-w-0 scroll-mt-6 divide-y rounded-xl border bg-card">
          <div className="space-y-3 p-4 sm:p-5">
            <h2 id="personal-info-title" className="text-section-title font-title">Personal information</h2>
            <p className="text-label text-muted-foreground">Update the name shown on your Ghumioo account.</p>
            <MutationForm action={saveProfile} label="Save profile" variant="default">
              <AccountField label="Display name" name="displayName" autoComplete="name" maxLength={100} defaultValue={profile.displayName} />
            </MutationForm>
          </div>
          <div className="space-y-3 p-4 sm:p-5">
            <h3 className="text-card-title font-title">Contact details</h3>
            <dl className="space-y-3">
              <div className="space-y-1">
                <dt className="text-label font-semibold">Sign-in email</dt>
                <dd className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 text-label text-muted-foreground">
                  <span className="min-w-0 wrap-anywhere">{profile.email}</span>
                  <span className="rounded-md bg-success-surface px-2 py-0.5 text-xs font-semibold text-success">Verified</span>
                </dd>
              </div>
              <div className="space-y-1">
                <dt className="text-label font-semibold">Mobile number</dt>
                <dd className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 text-label text-muted-foreground">
                  <span>{contact.phoneMasked ?? "No number added"}</span>
                  <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${contact.phoneVerified
                    ? "bg-success-surface text-success" : "bg-warning-surface text-warning"}`}>
                    {contact.phoneVerified ? "Verified" : contact.phoneStatus === "missing" ? "Verification required" : "Unverified"}
                  </span>
                </dd>
              </div>
            </dl>
            <PrivateLink href={contact.phoneVerified ? "/account/security" : verifyPhoneLink("/account")}
              className="focus-ring inline-flex min-h-touch items-center gap-2 rounded-md text-label font-semibold text-link">
              {contact.phoneVerified ? "Manage contact details" : contact.phoneStatus === "missing" ? "Add & verify mobile" : "Verify mobile"}
              <ArrowRight aria-hidden className="size-4 shrink-0" />
            </PrivateLink>
          </div>
        </section>

        <div className="min-w-0 space-y-5">
          <section aria-labelledby="account-planning" className="space-y-3 rounded-xl border bg-muted/40 p-4 sm:p-5">
            <h2 id="account-planning" className="flex items-center gap-2 text-card-title font-title">
              <Compass aria-hidden className="size-5 shrink-0 text-link" /> Travel requests and quotes
            </h2>
            <p className="wrap-anywhere text-label text-muted-foreground">{draft
              ? `Pick up your private plan for ${placeLabel(draft.destination) || "your next trip"}.`
              : "Plan a private trip request and review offers from the request it belongs to."}</p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Button asChild size="sm" variant="outline" className="min-h-touch">
                <PrivateLink href={draft ? `${requestsPath}/${draft.id}/edit` : newRequestPath}>
                  {draft ? "Continue travel draft" : "Start a new travel request"}
                </PrivateLink>
              </Button>
              <Button asChild variant="link" size="sm" className="min-h-touch px-0">
                <PrivateLink href={requestsPath}>View my requests</PrivateLink>
              </Button>
              {draft && <Button asChild variant="link" size="sm" className="min-h-touch px-0">
                <PrivateLink href={newRequestPath}>Start a new travel request</PrivateLink>
              </Button>}
            </div>
          </section>
          <section aria-labelledby="profile-security" className="space-y-2 rounded-xl border bg-card p-4 sm:p-5">
            <h2 id="profile-security" className="flex items-center gap-2 text-card-title font-title">
              <ShieldCheck aria-hidden className="size-5 shrink-0 text-link" /> Sign-in and security
            </h2>
            <p className="text-label text-muted-foreground">{profile.operatorWebAuthn
              ? "Manage account recovery and check your passkey verification for platform operations."
              : "Manage your sign-in details, password recovery and signed-in devices."}</p>
            <PrivateLink href="/account/security" className="focus-ring inline-flex min-h-touch items-center gap-2 rounded-md text-label font-semibold text-link">
              Account security <ArrowRight aria-hidden className="size-4 shrink-0" />
            </PrivateLink>
          </section>
        </div>
      </div>
      <nav aria-label="Account shortcuts">
        <ul className="grid gap-x-5 sm:grid-cols-2">
          {links.map(({ href, label, detail, icon: Icon }) => <li key={href} className="border-b">
            <PrivateLink href={href} className="focus-ring flex min-h-16 items-center gap-3 rounded-md px-1 py-2.5 hover:bg-muted/60">
              <Icon aria-hidden className="size-5 shrink-0 text-link" />
              <span className="min-w-0 flex-1">
                <span className="block wrap-anywhere text-label font-semibold">{label}</span>
                <span className="block text-xs text-muted-foreground">{detail}</span>
              </span>
              <ArrowRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            </PrivateLink>
          </li>)}
        </ul>
      </nav>
      <SignOutButton />
    </AccountPanel>
  );
}
