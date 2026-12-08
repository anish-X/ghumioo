import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { AccountPanel, accountRobots } from "@/components/accounts/account-layout";
import { OpportunityTime, ProjectedService, opportunityCategoryName } from "@/components/opportunities/details";
import { Button } from "@/components/ui/button";
import { quotationPath } from "@/features/quotations/contract";
import { opportunitiesPath } from "@/features/opportunities/contract";
import { protectedPage } from "@/server/auth/protected-page";
import { readSupplierOpportunity } from "@/server/opportunities/supplier";

export const metadata: Metadata = { title: "Travel opportunity · Ghumioo", robots: accountRobots };

export default async function Opportunity({ params }: PageProps<"/supplier/[id]/requests/customer/[opportunityId]">) {
  const { id, opportunityId } = await params;
  const path = opportunitiesPath(id);
  const { organization, projection, matchingLocation, expiresAt } = await protectedPage(readSupplierOpportunity(await headers(), id, opportunityId), `${path}/${opportunityId}`);
  return <AccountPanel title={opportunityCategoryName(projection.category)} intro={organization}>
    <Link href={path} prefetch={false} className="focus-ring inline-flex min-h-11 items-center text-label font-semibold text-link">Back to opportunities</Link>
    <section className="space-y-4 rounded-xl border bg-card p-4 sm:p-5" aria-labelledby="requested-service">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b pb-3">
        <h2 id="requested-service" className="text-card-title font-title">Requested service</h2>
        <p className="text-label font-semibold text-success">Active</p>
      </div>
      <ProjectedService projection={projection} matchingLocation={matchingLocation} />
      <p className="border-t pt-3 text-label text-muted-foreground">Expires <OpportunityTime date={expiresAt} /></p>
    </section>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-label text-muted-foreground">Isolated test opportunity. Availability still requires supplier confirmation.</p>
      <Button asChild className="min-h-touch"><a href={quotationPath(id, opportunityId)}>Open quotation</a></Button>
    </div>
  </AccountPanel>;
}
