import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { AccountPanel, accountRobots } from "@/components/accounts/account-layout";
import { AccountField, MutationForm } from "@/components/accounts/mutation-form";
import { redeemInvitation } from "@/server/accounts/actions";
import { protectedPage } from "@/server/auth/protected-page";
import { listOrganizations } from "@/server/organizations/memberships";

export const metadata: Metadata = { title: "My organizations · Ghumioo", robots: accountRobots };

export default async function OrganizationsPage() {
  const organizations = await protectedPage(listOrganizations(await headers()), "/account/organizations");
  return (
    <AccountPanel title="My organizations">
      {organizations.length ? (
        <ul className="divide-y border-y">
          {organizations.map(({ id, display_name, type, role }) => (
            <li key={id} className="flex flex-wrap items-center justify-between gap-x-4 py-2">
              <Link href={`/account/organizations/${id}`} className="focus-ring flex min-h-touch items-center break-words font-semibold text-link">{display_name}</Link>
              <span className="text-label capitalize text-muted-foreground">{type} · {role}</span>
            </li>
          ))}
        </ul>
      ) : <p className="text-body text-muted-foreground">You have no active organizations.</p>}
      <section aria-labelledby="join-organization" className="max-w-md space-y-3 border-t pt-5">
        <h2 id="join-organization" className="text-section-title font-title">Join an organization</h2>
        <p className="text-label text-muted-foreground">Enter the invitation code shared with your verified email address.</p>
        <MutationForm action={redeemInvitation} label="Accept invitation">
          <AccountField label="Invitation code" name="code" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={32} />
        </MutationForm>
      </section>
      <Link href="/account" className="focus-ring text-label font-semibold text-link">Back to my profile</Link>
    </AccountPanel>
  );
}
