import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { ArrowRight, Building2 } from "lucide-react";
import { AccountPanel, accountRobots } from "@/components/accounts/account-layout";
import { AccountField, MutationForm } from "@/components/accounts/mutation-form";
import { organizationRoleLabels } from "@/components/accounts/organization-team";
import { PrivateLink } from "@/components/authenticated/private-link";
import { redeemInvitation } from "@/server/accounts/actions";
import { protectedPage } from "@/server/auth/protected-page";
import { listOrganizations } from "@/server/organizations/memberships";

export const metadata: Metadata = { title: "My organizations · Ghumioo", robots: accountRobots };

export default async function OrganizationsPage() {
  const organizations = await protectedPage(listOrganizations(await headers()), "/account/organizations");
  return (
    <AccountPanel title="My organizations" intro="Choose an organization to see your role and the tools available to you.">
      {organizations.length ? (
        <ul className="divide-y rounded-xl border bg-card px-3 sm:px-4">
          {organizations.map(({ id, display_name, type, role }) => (
            <li key={id}>
              <PrivateLink href={`/account/organizations/${id}`}
                className="focus-ring flex min-h-16 items-center gap-3 rounded-md px-1 py-3 hover:bg-muted/60">
                <Building2 aria-hidden className="size-5 shrink-0 text-link" />
                <span className="min-w-0 flex-1">
                  <span className="block wrap-anywhere text-label font-semibold">{display_name}</span>
                  <span className="block text-xs text-muted-foreground">
                    {type === "agency" ? "Agency organization" : "Supplier organization"} · {organizationRoleLabels[role]}
                  </span>
                </span>
                <ArrowRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              </PrivateLink>
            </li>
          ))}
        </ul>
      ) : <p className="rounded-xl border bg-muted/40 p-4 text-label text-muted-foreground">
        You have no active organizations. You can join one with an invitation sent to your verified email address.
      </p>}
      <section aria-labelledby="join-organization" className="max-w-md space-y-3 border-t pt-5">
        <h2 id="join-organization" className="text-section-title font-title">Join an organization</h2>
        <p className="text-label text-muted-foreground">Enter the invitation code shared with your verified email address.</p>
        <MutationForm action={redeemInvitation} label="Accept invitation">
          <AccountField label="Invitation code" name="code" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={32} />
        </MutationForm>
      </section>
      <Link href="/account" className="focus-ring inline-flex min-h-touch items-center rounded-md text-label font-semibold text-link">Back to my profile</Link>
    </AccountPanel>
  );
}
