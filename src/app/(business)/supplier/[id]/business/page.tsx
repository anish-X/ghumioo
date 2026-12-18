import type { Metadata } from "next";
import { headers } from "next/headers";
import { AccountPanel, accountRobots } from "@/components/accounts/account-layout";
import { PrivateLink } from "@/components/authenticated/private-link";
import { BusinessDetails, ScopeDescription } from "@/components/supplier-onboarding/application-summary";
import { supplierPath } from "@/features/supplier-onboarding/application";
import { protectedPage } from "@/server/auth/protected-page";
import { readSupplierWorkspace } from "@/server/supplier-onboarding/workspaces";

export const metadata: Metadata = { title: "Supplier business profile · Ghumioo", robots: accountRobots };

export default async function SupplierBusiness({ params }: PageProps<"/supplier/[id]/business">) {
  const { id } = await params;
  const { org, details, businessName } = await protectedPage(readSupplierWorkspace(await headers(), id), `${supplierPath(id)}/business`);
  return <AccountPanel title="Business profile" intro={org.display_name} wide>
    <section aria-labelledby="business-identity" className="space-y-3 rounded-xl border bg-muted/40 p-4 sm:p-5">
      <h2 id="business-identity" className="text-card-title font-title">Business identity</h2>
      <BusinessDetails entries={[
        ["Organization name in this workspace", org.display_name],
        ["Supplier name shown on published listings", businessName],
      ]} />
    </section>
    <section id="business-profile" aria-labelledby="business-record" className="scroll-mt-6 space-y-4 rounded-xl border bg-card p-4 sm:p-5">
      <h2 id="business-record" className="text-card-title font-title">Business record</h2>
      <p className="text-label text-muted-foreground">{details
        ? "The saved business details come from the approved supplier application."
        : "This organization has no saved application details."}</p>
      <BusinessDetails entries={[
        ["Legal business name", businessName],
        ...(details ? [
          ["Trading name", details.tradingName], ["Business type", details.businessType],
          ["Business description", details.description], ["Business website", details.website],
        ] as const : []),
      ]} />
      {details && <div className="space-y-3 border-t pt-4">
        <h3 className="text-card-title font-title">Business contact details</h3>
        <BusinessDetails entries={[
          ["Business email", details.businessEmail], ["Business phone", details.businessPhone],
          ["Business address", details.businessAddress],
        ]} />
      </div>}
      <PrivateLink fullPage href="/account#personal-information"
        className="focus-ring inline-flex min-h-touch items-center rounded-md text-label font-semibold text-link">
        Manage your personal account
      </PrivateLink>
    </section>
    <section id="service-coverage" aria-labelledby="business-coverage" className="scroll-mt-6 space-y-3 rounded-xl border bg-card p-4 sm:p-5">
      <h2 id="business-coverage" className="text-card-title font-title">Service coverage</h2>
      {details ? <ScopeDescription scope={details} /> :
        <p className="text-label text-muted-foreground">This organization has no recorded service coverage. Contact support for help completing your supplier profile.</p>}
    </section>
  </AccountPanel>;
}
