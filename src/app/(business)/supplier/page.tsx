import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { AccountPanel, accountRobots } from "@/components/accounts/account-layout";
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
      <AccountPanel title="Supplier workspaces" intro="Open an organization you have access to or manage your supplier application.">
        {organizations.length ? (
          <ul className="divide-y rounded-xl border bg-card px-4">
            {organizations.map(({ id, display_name, role }) => <li key={id} className="flex flex-wrap items-center justify-between gap-3 py-4">
              <div className="min-w-0">
                <h2 className="wrap-anywhere text-card-title font-title">{display_name}</h2>
                <p className="text-label text-muted-foreground capitalize">{role}</p>
              </div>
              <Button variant="outline" asChild><PrivateLink fullPage href={supplierPath(id)} aria-label={`Open workspace for ${display_name}`}>Open workspace</PrivateLink></Button>
            </li>)}
          </ul>
        ) : <p className="rounded-xl border bg-card p-4 text-body text-muted-foreground">You have no active supplier workspaces. If another organization invited you, open My organizations to redeem the invitation.</p>}
        <div className="flex flex-wrap gap-3">
          <Button asChild><Link href={applicationsPath}>Supplier applications</Link></Button>
          <Button asChild variant="outline"><Link href="/account/organizations">My organizations</Link></Button>
        </div>
      </AccountPanel>
    </Container>
  );
}
