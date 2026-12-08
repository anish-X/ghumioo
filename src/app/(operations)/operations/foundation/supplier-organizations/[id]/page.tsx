import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { AccountSelect, MutationForm } from "@/components/accounts/mutation-form";
import { ConfirmAction } from "@/components/authenticated/confirm-action";
import { opportunityCategoryName } from "@/components/opportunities/details";
import { OperationsPage, OperationsPanel, OperationsStatus, operationLink } from "@/components/operations/layout";
import { BusinessDetails } from "@/components/supplier-onboarding/application-summary";
import { destinations, destinationOption } from "@/config/destinations";
import { serviceFields } from "@/features/service-scope/contract";
import { applicationSchema, reviewPath } from "@/features/supplier-onboarding/application";
import { changeOrganizationStatus, manageSupplier } from "@/server/accounts/actions";
import { protectedPage } from "@/server/auth/protected-page";
import { readPlatformSupplier } from "@/server/organizations/administration";

export const metadata: Metadata = { title: "Supplier organization · Ghumioo operations" };
const path = "/operations/foundation/supplier-organizations";

export default async function SupplierOrganization({ params }: PageProps<"/operations/foundation/supplier-organizations/[id]">) {
  const { id } = await params;
  const supplier = await protectedPage(readPlatformSupplier(await headers(), id), `${path}/${id}`);
  const profiles = applicationSchema.shape.profiles.safeParse(supplier.profiles).data ?? [];
  const active = supplier.status === "active";
  return <OperationsPage title={supplier.display_name} intro={supplier.business_name !== supplier.display_name ? supplier.business_name : undefined}
    back={<Link className={operationLink} href={path} prefetch={false}>Back to supplier organizations</Link>}>
    <div className="grid gap-3 xl:grid-cols-2">
      <OperationsPanel className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-card-title font-title">Verification and eligibility</h2>
          <OperationsStatus value={supplier.status} />
        </div>
        <div className="flex flex-wrap gap-2">
          <OperationsStatus value={supplier.verification_status} />
          <OperationsStatus value={supplier.eligibility_status} />
        </div>
        <MutationForm action={manageSupplier.bind(null, id)} label="Save supplier review">
          <div className="grid gap-3 sm:grid-cols-2">
            <AccountSelect name="verification" label="Verification" options={["pending", "verified", "rejected"]} defaultValue={supplier.verification_status} />
            <AccountSelect name="eligibility" label="Eligibility" options={["ineligible", "eligible"]} defaultValue={supplier.eligibility_status} />
          </div>
        </MutationForm>
      </OperationsPanel>
      <OperationsPanel className="space-y-3">
        <h2 className="text-card-title font-title">Workspace access</h2>
        {active ? <>
          <p className="text-label text-muted-foreground">Suspension closes access to the workspace and its opportunities. Commercial eligibility requires fresh review after reinstatement.</p>
          <ConfirmAction label="Suspend organization" description="Suspend workspace access and mark this supplier commercially ineligible."
            confirm="Confirm suspension" action={changeOrganizationStatus.bind(null, id, "suspended")} />
        </> : <>
          <p className="text-label text-muted-foreground">Reinstate the workspace to resume supplier onboarding and review.</p>
          <MutationForm label="Reinstate organization" action={changeOrganizationStatus.bind(null, id, "active")} />
        </>}
      </OperationsPanel>
    </div>
    <OperationsPanel className="space-y-3">
      <h2 className="text-card-title font-title">Approved category coverage</h2>
      {profiles.length ? <ul className="divide-y">
        {profiles.map((profile) => <li key={profile.category} className="space-y-2 py-3">
          <h3 className="text-label font-semibold">{opportunityCategoryName(profile.category)}</h3>
          <BusinessDetails entries={[
            ["Catalogue destinations", destinations.filter(({ id }) => profile.destinations.includes(id)).map(({ id }) => destinationOption(id).label).join(", ")],
            ...serviceFields(profile.category, "supplier").flatMap(({ key, label }) => {
              const value = profile.attributes[key];
              return value === undefined ? [] : [[label, Array.isArray(value) ? value.join(", ") : String(value)] as const];
            }),
          ]} />
        </li>)}
      </ul> : <p className="text-label text-muted-foreground">No approved structured operating profiles are available for this organization.</p>}
      {supplier.applicationId && <Link className={operationLink} href={`${reviewPath}/${supplier.applicationId}`} prefetch={false}>View approved supplier application</Link>}
    </OperationsPanel>
  </OperationsPage>;
}
