import { headers } from "next/headers";
import { AccountPanel } from "@/components/accounts/account-layout";
import { opportunityCategoryName } from "@/components/opportunities/details";
import { opportunityCategory } from "@/features/opportunities/contract";
import { protectedPage } from "@/server/auth/protected-page";
import { readOperatingLocations } from "@/server/geographic-matching/workspaces";

export default async function OperatingLocations({ params }: PageProps<"/supplier/[id]/operating-locations">) {
  const { id } = await params;
  const locations = await protectedPage(readOperatingLocations(await headers(), id), `/supplier/${id}/operating-locations`);
  return <AccountPanel title="Operating locations" intro="Reviewed synthetic branches and the categories they cover." wide>
    {!locations.length ? <p className="rounded-xl border p-4 text-label text-muted-foreground">Your workspace has no fixture operating locations.</p> :
      <ul className="grid gap-3 sm:grid-cols-2">{locations.map(location => <li key={location.id} className="space-y-2 rounded-xl border bg-card p-4">
        <h2 className="text-card-title font-title">{location.locality}</h2>
        <p className="text-label text-muted-foreground">{[location.district, location.province].filter(Boolean).join(" · ")}</p>
        <p className="text-label font-semibold">{location.status} · Revision {location.revision}</p>
        {location.coverage.length ? <ul className="divide-y border-t">{location.coverage.map(scope => {
          const category = opportunityCategory.safeParse(scope.category).data;
          return <li key={scope.category} className="space-y-1 py-2 text-label">
            <p className="font-semibold">{category ? opportunityCategoryName(category) : "Service coverage"}</p>
            {scope.localities.length > 0 && <p>{scope.localities.join(", ")}</p>}
            {scope.unitCapacity !== null && <p className="text-muted-foreground">Units supported per request · {scope.unitCapacity}</p>}
            {scope.partyCapacity !== null && <p className="text-muted-foreground">Party capacity · {scope.partyCapacity}</p>}
          </li>;
        })}</ul> : <p className="text-label text-muted-foreground">No approved category coverage.</p>}
      </li>)}</ul>}
  </AccountPanel>;
}
