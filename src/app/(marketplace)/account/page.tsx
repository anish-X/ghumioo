import type { Metadata } from "next";
import { headers } from "next/headers";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, BriefcaseBusiness, Building2, Heart, ShieldCheck, Ticket } from "lucide-react";
import { AccountPanel, accountRobots } from "@/components/accounts/account-layout";
import { IncompleteContactBanner } from "@/components/accounts/incomplete-contact-banner";
import { AccountField, MutationForm } from "@/components/accounts/mutation-form";
import { SignOutButton } from "@/components/accounts/session-controls";
import { PrivateLink } from "@/components/authenticated/private-link";
import { Button } from "@/components/ui/button";
import { homepageMedia, homepagePhotoCredits } from "@/data/fixtures/homepage/content";
import { applicationLabels, applicationPath, applicationsPath, canEditApplication } from "@/features/supplier-onboarding/application";
import { placeLabel } from "@/features/travel-requests/draft";
import { newRequestPath, requestsPath } from "@/features/travel-requests/planning";
import { saveProfile } from "@/server/accounts/actions";
import { readProfile } from "@/server/accounts/profile";
import { protectedPage } from "@/server/auth/protected-page";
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
  const photo = homepagePhotoCredits.find(({ title }) => title === "Phewa Lake");

  const links = [
    { href: "/trips", label: "My Trips", detail: "Find your booking history", icon: Ticket },
    { href: "/account/saved", label: "Saved experiences", detail: "Keep track of places you like", icon: Heart },
    { href: "/account/security", label: "Account security", detail: "Manage your sign-in and sessions", icon: ShieldCheck },
    { href: "/account/organizations", label: "My organizations", detail: organizations.length ? `${organizations.length} active ${organizations.length === 1 ? "membership" : "memberships"}` : "Join with an invitation", icon: Building2 },
    { href: application ? applicationPath(application.id) : applicationsPath, label: application && canEditApplication(application.status) ? "Continue supplier application" : "Supplier applications", detail: application ? applicationLabels[application.status] : "Apply to offer your services", icon: BriefcaseBusiness },
  ];

  return (
    <AccountPanel title="My profile" intro={`Welcome, ${profile.displayName}`} wide>
      <IncompleteContactBanner contact={profile.contact} nextPath="/account" />
      {(hasSupplier || profile.platformAdmin || profile.operatorMfaRequired || profile.quotationStaff) && <nav aria-label="Workspaces" className="flex flex-wrap gap-2">
        {hasSupplier && <Button asChild variant="outline" className="min-h-touch">
          <PrivateLink fullPage href="/supplier"><Building2 aria-hidden /> Supplier workspaces</PrivateLink>
        </Button>}
        {(profile.platformAdmin || profile.operatorMfaRequired) && <Button asChild variant="outline" className="min-h-touch">
          <PrivateLink fullPage href="/operations/foundation"><ShieldCheck aria-hidden /> Platform operations</PrivateLink>
        </Button>}
        {profile.quotationStaff && !profile.platformAdmin && !profile.operatorMfaRequired && <Button asChild variant="outline" className="min-h-touch">
          <PrivateLink fullPage href="/operations/foundation/quotations"><ShieldCheck aria-hidden /> Quotation management</PrivateLink>
        </Button>}
      </nav>}
      <section aria-labelledby="account-planning" className="grid overflow-hidden rounded-2xl border bg-muted/50 sm:grid-cols-[minmax(0,1fr)_minmax(9rem,33%)]">
        <div className="space-y-3 p-4 sm:p-5">
          <h2 id="account-planning" className="text-section-title font-title">Travel Bidding</h2>
          <p className="wrap-anywhere text-label text-muted-foreground">{draft
            ? `Pick up your private plan for ${placeLabel(draft.destination) || "your next trip"}.`
            : "Build a private plan with your destinations, services and budget."}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild size="sm"><a href={draft ? `${requestsPath}/${draft.id}/edit` : newRequestPath}>{draft ? "Continue travel draft" : "Start a new travel request"}</a></Button>
            <Button asChild variant="link" size="sm"><a href={draft ? newRequestPath : requestsPath}>{draft ? "Start a new travel request" : "View my requests"}</a></Button>
          </div>
        </div>
        <figure className="relative hidden min-h-32 sm:block">
          <Image src={homepageMedia.phewa.src} alt="" fill loading="eager" sizes="(min-width: 640px) 300px, 1px" className="object-cover" />
          {photo && <figcaption className="absolute inset-x-0 bottom-0 bg-background/95 px-2 text-right text-xs text-muted-foreground">
            <a className="focus-ring inline-flex min-h-6 items-center underline" href={photo.url}>{photo.author}</a>
            {" · "}<a className="focus-ring inline-flex min-h-6 items-center underline" href={photo.licenseUrl}>{photo.license}</a>
          </figcaption>}
        </figure>
      </section>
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
      <section id="personal-information" aria-labelledby="personal-info-title" className="max-w-lg scroll-mt-6 space-y-4 rounded-xl border p-4 sm:p-5">
        <h2 id="personal-info-title" className="text-card-title font-title">Personal information</h2>
        <dl className="space-y-3 wrap-anywhere">
          <div className="space-y-1">
            <dt className="text-label font-semibold">Verified email address</dt>
            <dd className="text-label text-muted-foreground">{profile.email}</dd>
          </div>
          <div className="space-y-1">
            <dt className="text-label font-semibold">Mobile number</dt>
            <dd className="flex flex-wrap items-center gap-2 text-label text-muted-foreground">
              <span>
                {profile.contact.phoneMasked ?? "Not added"} ·{" "}
                {profile.contact.phoneVerified
                  ? "Verified"
                  : profile.contact.phoneStatus === "unverified"
                    ? "Not verified"
                    : "Verification required"}
              </span>
              {!profile.contact.phoneVerified ? (
                <Link href="/verify-phone?next=%2Faccount" className="focus-ring font-semibold text-link underline underline-offset-4">
                  {profile.contact.phoneStatus === "missing" ? "Add & verify" : "Verify now"}
                </Link>
              ) : (
                <Link href="/account/security" className="focus-ring font-semibold text-link underline underline-offset-4">
                  Manage
                </Link>
              )}
            </dd>
          </div>
        </dl>
        <MutationForm action={saveProfile} label="Save profile">
          <AccountField label="Display name" name="displayName" autoComplete="name" maxLength={100} defaultValue={profile.displayName} />
        </MutationForm>
      </section>
      <SignOutButton />
    </AccountPanel>
  );
}
