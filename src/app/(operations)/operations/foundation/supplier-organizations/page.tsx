import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { AccountField, MutationForm } from "@/components/accounts/mutation-form";
import { OperationsPage, OperationsPageLinks, OperationsPanel, OperationsStatus, operationLink } from "@/components/operations/layout";
import { queueFilter, queueHref, queueOffset, queueSearch } from "@/components/operations/queue";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createSupplier } from "@/server/accounts/actions";
import { protectedPage } from "@/server/auth/protected-page";
import { platformDirectory } from "@/server/organizations/administration";

export const metadata: Metadata = { title: "Supplier organizations · Ghumioo operations" };
const path = "/operations/foundation/supplier-organizations";

export default async function SupplierOrganizations({ searchParams }: PageProps<"/operations/foundation/supplier-organizations">) {
  const params = await searchParams;
  const offset = queueOffset(params.offset);
  const search = queueSearch(params.q);
  const verification = queueFilter(params.verification, ["pending", "verified", "rejected"] as const);
  const eligibility = queueFilter(params.eligibility, ["eligible", "ineligible"] as const);
  const { rows, hasNext } = await protectedPage(platformDirectory(await headers(), { search, verification, eligibility, offset }), path);
  const query = { q: search, verification, eligibility };
  return <OperationsPage title="Supplier organizations" intro="Review business verification, commercial eligibility, and approved category coverage.">
    <OperationsPanel className="space-y-4">
      <form action={path} method="get" className="flex flex-wrap items-end gap-2">
        <label className="min-w-40 flex-1 space-y-1 text-label font-semibold">
          <span>Organization name</span>
          <Input name="q" defaultValue={search} placeholder="Search by business or display name" maxLength={100} className="min-h-11" />
        </label>
        <label className="space-y-1 text-label font-semibold">
          <span>Verification</span>
          <select name="verification" className="form-control block min-h-11" defaultValue={verification}>
            <option value="">Any verification</option><option value="pending">Pending</option>
            <option value="verified">Verified</option><option value="rejected">Rejected</option>
          </select>
        </label>
        <label className="space-y-1 text-label font-semibold">
          <span>Eligibility</span>
          <select name="eligibility" className="form-control block min-h-11" defaultValue={eligibility}>
            <option value="">Any eligibility</option><option value="eligible">Eligible</option><option value="ineligible">Ineligible</option>
          </select>
        </label>
        <Button variant="outline" type="submit" className="min-h-11">Search</Button>
      </form>
      {rows.length ? <ul aria-label="Supplier directory" className="divide-y border-y">
        {rows.map((org) => <li key={org.id} className="grid min-w-0 gap-1 py-2.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
          <div className="min-w-0 space-y-1">
            <h2><Link className={`${operationLink} wrap-anywhere py-1`} href={`${path}/${org.id}`} prefetch={false}>{org.display_name}</Link></h2>
            {org.display_name !== org.business_name && <p className="wrap-anywhere text-label text-muted-foreground">{org.business_name}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <OperationsStatus value={org.status} /><OperationsStatus value={org.verification_status} /><OperationsStatus value={org.eligibility_status} />
          </div>
        </li>)}
      </ul> : <p className="text-body text-muted-foreground">{search || verification || eligibility ? "No organizations match these filters." : "No supplier organizations have been created."}</p>}
      <OperationsPageLinks label="Supplier directory pages"
        previous={offset ? queueHref(path, { ...query, offset: Math.max(0, offset - 20) }) : undefined}
        next={hasNext && offset < 10_000 ? queueHref(path, { ...query, offset: offset + 20 }) : undefined} />
    </OperationsPanel>
    <OperationsPanel className="max-w-lg space-y-3">
      <h2 className="text-card-title font-title">Create a supplier organization</h2>
      <p className="text-label text-muted-foreground">Assign the workspace to an active, verified account. Service categories require a reviewed application.</p>
      <MutationForm action={createSupplier} label="Create organization">
        <AccountField label="Organization display name" name="displayName" maxLength={100} />
        <AccountField label="Business name" name="businessName" maxLength={100} />
        <AccountField label="Verified owner email" name="ownerEmail" type="email" maxLength={254} />
      </MutationForm>
    </OperationsPanel>
  </OperationsPage>;
}
