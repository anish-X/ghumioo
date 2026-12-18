import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { AccountPanel, accountRobots } from "@/components/accounts/account-layout";
import { OrganizationRoleSummary, OrganizationTeam } from "@/components/accounts/organization-team";
import { PrivateLink } from "@/components/authenticated/private-link";
import { Button } from "@/components/ui/button";
import { protectedPage } from "@/server/auth/protected-page";
import { readOrganization } from "@/server/organizations/memberships";

export const metadata: Metadata = { title: "Organization · Ghumioo", robots: accountRobots };

export default async function OrganizationPage({ params }: PageProps<"/account/organizations/[id]">) {
  const { id } = await params;
  const { org, role, supplier, members, invitations } = await protectedPage(
    readOrganization(await headers(), id), `/account/organizations/${id}`,
  );
  return (
    <AccountPanel title={org.display_name} intro={org.type === "agency" ? "Agency organization" : "Supplier organization"}>
      <OrganizationRoleSummary role={role} />
      {org.type === "supplier" && supplier && (
        <section aria-labelledby="organization-business" className="space-y-3 rounded-xl border bg-card p-4 sm:p-5">
          <h2 id="organization-business" className="text-card-title font-title">Business profile</h2>
          <dl className="grid gap-3 text-label sm:grid-cols-2">
            <div className="min-w-0">
              <dt className="font-semibold">Business name</dt>
              <dd className="wrap-anywhere text-muted-foreground">{supplier.business_name}</dd>
            </div>
            <div>
              <dt className="font-semibold">Supplier verification</dt>
              <dd className="capitalize text-muted-foreground">{supplier.verification_status}</dd>
            </div>
            <div>
              <dt className="font-semibold">Supplier eligibility</dt>
              <dd className="capitalize text-muted-foreground">{supplier.eligibility_status}</dd>
            </div>
          </dl>
          <Button asChild variant="outline" className="min-h-touch">
            <PrivateLink fullPage href={`/supplier/${id}`}>Open supplier workspace</PrivateLink>
          </Button>
        </section>
      )}
      <OrganizationTeam id={id} role={role} members={members} invitations={invitations} />
      <Link href="/account/organizations" className="focus-ring inline-flex min-h-touch items-center rounded-md text-label font-semibold text-link">
        Back to my organizations
      </Link>
    </AccountPanel>
  );
}
