import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { AccountPanel, accountRobots } from "@/components/accounts/account-layout";
import { OrganizationTeam } from "@/components/accounts/organization-team";
import { supplierPath } from "@/features/supplier-onboarding/application";
import { protectedPage } from "@/server/auth/protected-page";
import { readOrganization } from "@/server/organizations/memberships";

export const metadata: Metadata = { title: "Supplier team and permissions · Ghumioo", robots: accountRobots };

export default async function SupplierTeam({ params }: PageProps<"/supplier/[id]/team">) {
  const { id } = await params;
  const { org, role, members, invitations } = await protectedPage(readOrganization(await headers(), id), `${supplierPath(id)}/team`);
  if (org.type !== "supplier") notFound();
  return (
    <AccountPanel title="Team and permissions" intro={org.display_name}>
      <p className="rounded-xl border bg-card p-4 text-body">Your role is <strong className="capitalize">{role}</strong>.
        {role === "member" && " Ask your organization owner or administrator to manage invitations and access."}
      </p>
      <OrganizationTeam id={id} role={role} members={members} invitations={invitations} />
    </AccountPanel>
  );
}
