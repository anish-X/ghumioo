import { headers } from "next/headers";
import { AccountPanel } from "@/components/accounts/account-layout";
import { SupplierLocationsManager } from "@/components/geographic-matching/supplier-locations-manager";
import { protectedPage } from "@/server/auth/protected-page";
import { readSupplierLocationsWorkspace } from "@/server/geographic-matching/locations";

export default async function OperatingLocations({ params }: PageProps<"/supplier/[id]/operating-locations">) {
  const { id } = await params;
  const workspace = await protectedPage(
    readSupplierLocationsWorkspace(await headers(), id),
    `/supplier/${id}/operating-locations`,
  );
  return (
    <AccountPanel
      title="Operating locations"
      intro="Manage your supplier operating branches, actual coordinates, and approved category coverage."
      wide
    >
      <SupplierLocationsManager
        organizationId={workspace.organizationId}
        approvedCategories={workspace.approvedCategories}
        initialReferencePlaces={workspace.referencePlaces}
        locations={workspace.locations}
      />
    </AccountPanel>
  );
}
