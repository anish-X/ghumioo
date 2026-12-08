import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { AccountPanel, accountRobots } from "@/components/accounts/account-layout";
import { OrganizationTeam } from "@/components/accounts/organization-team";
import { protectedPage } from "@/server/auth/protected-page";
import { readOrganization } from "@/server/organizations/memberships";

export const metadata: Metadata = { title: "Organization · Ghumioo", robots: accountRobots };

export default async function OrganizationPage({ params }: PageProps<"/account/organizations/[id]">) {
  const { id } = await params;
  const { org, role, supplier, members, invitations } = await protectedPage(
    readOrganization(await headers(), id), `/account/organizations/${id}`,
  );
  return (
    <AccountPanel title={org.display_name}>
      <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2 break-words text-label">
        <dt className="font-semibold">Organization status</dt><dd className="capitalize">{org.status}</dd>
        <dt className="font-semibold">Your role</dt><dd className="capitalize">{role}</dd>
        {supplier && <>
          <dt className="font-semibold">Business name</dt><dd>{supplier.business_name}</dd>
          <dt className="font-semibold">Supplier verification</dt><dd className="capitalize">{supplier.verification_status}</dd>
          <dt className="font-semibold">Supplier eligibility</dt><dd className="capitalize">{supplier.eligibility_status}</dd>
        </>}
      </dl>
      {supplier && <Link href={`/supplier/${id}`} className="focus-ring block text-label font-semibold text-link">Open supplier workspace</Link>}
      <OrganizationTeam id={id} role={role} members={members} invitations={invitations} />
      <Link href="/account/organizations" className="focus-ring text-label font-semibold text-link">Back to my organizations</Link>
    </AccountPanel>
  );
}
