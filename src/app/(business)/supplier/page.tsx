import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { ArrowRight, Building2 } from "lucide-react";
import { AccountPanel, accountRobots } from "@/components/accounts/account-layout";
import { organizationRoleLabels } from "@/components/accounts/organization-team";
import { PrivateLink } from "@/components/authenticated/private-link";
import { Container } from "@/components/layout/layout";
import { Button } from "@/components/ui/button";
import { applicationsPath, supplierPath } from "@/features/supplier-onboarding/application";
import { protectedPage } from "@/server/auth/protected-page";
import { listSupplierWorkspaces } from "@/server/supplier-onboarding/workspaces";

export const metadata: Metadata = { title: "Supplier workspaces · Ghumioo", robots: accountRobots };

export default async function SupplierWorkspaces() {
  const organizations = await protectedPage(listSupplierWorkspaces(await headers()), "/supplier");
  return (
    <Container className="py-section">
      <AccountPanel title="Supplier workspaces" intro="Choose the business you want to work in. Each workspace uses your role in that organization.">
        {organizations.length ? (
          <ul className="divide-y rounded-xl border bg-card px-3 sm:px-4">
            {organizations.map(({ id, display_name, role }) => <li key={id}>
              <PrivateLink fullPage href={supplierPath(id)}
                className="focus-ring flex min-h-16 items-center gap-3 rounded-md px-1 py-3 hover:bg-muted/60">
                <span className="sr-only">Open workspace for </span>
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-secondary text-secondary-foreground">
                  <Building2 aria-hidden className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block wrap-anywhere text-label font-semibold">{display_name}</span>
                  <span className="block text-xs text-muted-foreground">{organizationRoleLabels[role]}</span>
                </span>
                <ArrowRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              </PrivateLink>
            </li>)}
          </ul>
        ) : <p className="rounded-xl border bg-card p-4 text-body text-muted-foreground">You have no active supplier workspaces. If another organization invited you, open My organizations to redeem the invitation.</p>}
        <div className="space-y-2 border-t pt-4">
          <h2 className="text-card-title font-title">Applications and invitations</h2>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" className="min-h-touch"><Link href={applicationsPath}>Supplier applications</Link></Button>
            <Button asChild variant="outline" className="min-h-touch"><Link href="/account/organizations">My organizations</Link></Button>
          </div>
        </div>
      </AccountPanel>
    </Container>
  );
}
