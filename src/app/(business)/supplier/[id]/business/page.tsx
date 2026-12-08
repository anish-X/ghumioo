import type { Metadata } from "next";
import { headers } from "next/headers";
import { AccountPanel, accountRobots } from "@/components/accounts/account-layout";
import { BusinessDetails, ScopeDescription } from "@/components/supplier-onboarding/application-summary";
import { supplierPath } from "@/features/supplier-onboarding/application";
import { protectedPage } from "@/server/auth/protected-page";
import { readSupplierWorkspace } from "@/server/supplier-onboarding/workspaces";

export const metadata: Metadata = { title: "Supplier business profile · Ghumioo", robots: accountRobots };

export default async function SupplierBusiness({ params }: PageProps<"/supplier/[id]/business">) {
  const { id } = await params;
  const { org, details, businessName } = await protectedPage(readSupplierWorkspace(await headers(), id), `${supplierPath(id)}/business`);
  return <AccountPanel title="Business profile" intro={org.display_name} wide>
    <section id="business-profile" className="scroll-mt-6 space-y-4 rounded-xl border bg-card p-4 sm:p-5">
      <h2 className="text-card-title font-title">Business details</h2>
      <BusinessDetails entries={details ? [
        ["Legal business name", businessName], ["Trading name", details.tradingName], ["Business type", details.businessType],
        ["Business description", details.description], ["Business website", details.website], ["Business email", details.businessEmail],
        ["Business phone", details.businessPhone], ["Business address", details.businessAddress],
      ] : [["Legal business name", businessName]]} />
    </section>
    <section id="service-coverage" className="scroll-mt-6 space-y-3 rounded-xl border bg-card p-4 sm:p-5">
      <h2 className="text-card-title font-title">Service coverage</h2>
      {details ? <ScopeDescription scope={details} /> :
        <p className="text-label text-muted-foreground">This organization has no recorded service coverage. Contact support for help completing your supplier profile.</p>}
    </section>
  </AccountPanel>;
}
