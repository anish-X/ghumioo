import type { Metadata } from "next";
import { headers } from "next/headers";
import { accountRobots } from "@/components/accounts/account-layout";
import { SupplierActivityQueue } from "@/components/supplier-onboarding/activity-queue";
import { supplierQuotationsPath } from "@/features/quotations/contract";
import { protectedPage } from "@/server/auth/protected-page";
import { readSupplierActivity } from "@/server/opportunities/supplier";

export const metadata: Metadata = { title: "Supplier quotations · Ghumioo", robots: accountRobots };

export default async function SupplierQuotations({ params, searchParams }: PageProps<"/supplier/[id]/quotations">) {
  const [{ id }, query, requestHeaders] = await Promise.all([params, searchParams, headers()]);
  const path = supplierQuotationsPath(id);
  const { rows, available, checkedAt } = await protectedPage(readSupplierActivity(requestHeaders, id), path);
  return <section className="min-w-0 space-y-4">
    <header className="space-y-1">
      <h1 className="text-title font-bold tracking-tight">Quotations</h1>
      <p className="text-label text-muted-foreground">Manage drafts, check deadlines and review submitted versions.</p>
    </header>
    {available
      ? <SupplierActivityQueue organizationId={id} rows={rows} query={query} mode="quotations" path={path} now={checkedAt} />
      : <div className="rounded-xl border bg-card p-4">
        <h2 className="text-card-title font-title">Quotations are unavailable</h2>
        <p className="mt-1 text-label text-muted-foreground">This environment keeps quotation access closed.</p>
      </div>}
  </section>;
}
