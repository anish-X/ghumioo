import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { MutationForm } from "@/components/accounts/mutation-form";
import { OperationsPage, OperationsPanel, operationLink } from "@/components/operations/layout";
import { accountRobots } from "@/components/accounts/account-layout";
import { getDestination } from "@/config/destinations";
import { SupplierTourDetails } from "@/features/listings/supplier-tour-detail";
import { protectedPage } from "@/server/auth/protected-page";
import { decideTourRevision } from "@/server/listings/supplier-draft-actions";
import { readTourReviewQueue, tourReviewPath } from "@/server/listings/supplier-tour-review";

export const metadata: Metadata = { title: "Review tour listings · Ghumioo", robots: accountRobots };

export default async function TourListingsReview({ searchParams }: PageProps<"/operations/foundation/tour-listings">) {
  const { listing } = await searchParams;
  const next = typeof listing === "string" ? `${tourReviewPath}?listing=${encodeURIComponent(listing)}` : tourReviewPath;
  const { rows, selected } = await protectedPage(readTourReviewQueue(await headers(), listing), next);

  return <OperationsPage title="Tour listing review" intro="Check the itinerary, price, dates and image rights. Keep supplier contact details out of the public listing.">
    <OperationsPanel>
      <h2 className="text-card-title font-title">Listings</h2>
      {rows.length ? <ul className="divide-y">
        {rows.map(row => <li key={row.id}>
          <Link className={operationLink} href={`${tourReviewPath}?listing=${row.id}`} prefetch={false}
            aria-current={selected?.id === row.id ? "page" : undefined}>
            {row.title} · {row.supplier} · {row.state === "submitted" ? "Awaiting review" : "Published"}
          </Link>
        </li>)}
      </ul> : <p className="py-3 text-label text-muted-foreground">No listings are awaiting review or published.</p>}
    </OperationsPanel>
    {selected && <OperationsPanel className="space-y-5">
      <div>
        <h2 className="text-section-title font-title">{selected.title}</h2>
        <p className="text-label text-muted-foreground">{selected.supplier} · Version {selected.version} · {getDestination(selected.content.destination)?.label}</p>
      </div>
      <SupplierTourDetails content={selected.content} />
      {selected.state === "submitted" ? <div className="grid items-start gap-4 border-t pt-4 sm:grid-cols-2">
        <MutationForm label="Approve and publish" variant="default"
          action={decideTourRevision.bind(null, selected.id, selected.version, "published")}>
          <p className="text-label text-muted-foreground">Publish this submitted version to the storefront.</p>
        </MutationForm>
        <MutationForm label="Return for changes" action={decideTourRevision.bind(null, selected.id, selected.version, "returned")}>
          <label className="block space-y-1.5 text-label font-semibold">Feedback for the supplier
            <textarea name="feedback" rows={3} maxLength={500} required className="form-control w-full p-3" />
          </label>
        </MutationForm>
      </div> : <MutationForm label="Withdraw listing" variant="destructive"
        action={decideTourRevision.bind(null, selected.id, selected.version, "withdrawn")} />}
    </OperationsPanel>}
  </OperationsPage>;
}
