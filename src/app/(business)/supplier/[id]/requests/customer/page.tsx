import type { Metadata } from "next";
import { headers } from "next/headers";
import { accountRobots } from "@/components/accounts/account-layout";
import { SupplierActivityQueue } from "@/components/supplier-onboarding/activity-queue";
import { opportunitiesPath } from "@/features/opportunities/contract";
import { activeMatchingRuntime } from "@/server/geographic-matching/policy";
import { protectedPage } from "@/server/auth/protected-page";
import { readSupplierActivity } from "@/server/opportunities/supplier";
import { hostedToursIssuancePilot } from "@/server/opportunities/hosted-tours-issuance";

export const metadata: Metadata = { title: "Supplier opportunities · Ghumioo", robots: accountRobots };

export default async function Opportunities({ params, searchParams }: PageProps<"/supplier/[id]/requests/customer">) {
  const [{ id }, query, requestHeaders] = await Promise.all([params, searchParams, headers()]);
  const path = opportunitiesPath(id);
  const { rows, available, checkedAt } = await protectedPage(readSupplierActivity(requestHeaders, id, "opportunities"), path);
  return <section className="min-w-0 space-y-4">
    <header className="space-y-1">
      <h1 className="text-title font-bold tracking-tight">Opportunities</h1>
      <p className="text-label text-muted-foreground">{hostedToursIssuancePilot()
        ? "Review trip requirements shared with your organization."
        : "Review shared trip requests and prepare quotations for the services you can provide."}</p>
    </header>
    {available
      ? <SupplierActivityQueue organizationId={id} rows={rows} query={query} mode="opportunities" path={path} now={checkedAt} geographic={Boolean(activeMatchingRuntime())} />
      : <div className="rounded-xl border bg-card p-4">
        <h2 className="text-card-title font-title">Opportunity sharing is unavailable</h2>
        <p className="mt-1 text-label text-muted-foreground">This environment keeps traveller request sharing closed.</p>
      </div>}
  </section>;
}
