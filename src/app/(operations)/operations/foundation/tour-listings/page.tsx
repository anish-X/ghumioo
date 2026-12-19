import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { MutationForm } from "@/components/accounts/mutation-form";
import { OperationsPage, OperationsPanel, operationLink } from "@/components/operations/layout";
import { accountRobots } from "@/components/accounts/account-layout";
import { categories } from "@/config/categories";
import { SupplierListingDetails } from "@/features/listings/supplier-listing-detail";
import { getDestination } from "@/config/destinations";
import { SupplierTourDetails } from "@/features/listings/supplier-tour-detail";
import { protectedPage } from "@/server/auth/protected-page";
import { decideListingRevision } from "@/server/listings/supplier-draft-actions";
import { readListingReviewQueue, listingReviewPath } from "@/server/listings/supplier-listing-review";

export const metadata: Metadata = { title: "Review supplier listings · Ghumioo", robots: accountRobots };

export default async function TourListingsReview({ searchParams }: PageProps<"/operations/foundation/tour-listings">) {
  const { listing, category: requestedCategory, view } = await searchParams;
  const historical = view === "history";
  const href = (history: boolean, category?: string, id?: string) => {
    const query = new URLSearchParams();
    if (history) query.set("view", "history");
    if (category) query.set("category", category);
    if (id) query.set("listing", id);
    return query.size ? `${listingReviewPath}?${query}` : listingReviewPath;
  };
  const next = href(historical, typeof requestedCategory === "string" ? requestedCategory : undefined, typeof listing === "string" ? listing : undefined);
  const { rows, selected, category, enabled } = await protectedPage(readListingReviewQueue(await headers(), listing, requestedCategory, historical), next);
  const status = (row: (typeof rows)[number]) => row.state === "submitted" ? "Awaiting review"
    : row.state === "returned" ? "Changes requested" : row.state === "withdrawn" ? "Withdrawn"
      : row.eligible ? "Published" : "Published · Currently unavailable";

  return <OperationsPage title={enabled.length === 1 ? "Tour listing review" : "Supplier listing review"} intro="Check the service details, price, dates and image rights. Keep supplier contact details private.">
    <OperationsPanel>
      <h2 className="text-card-title font-title">Listings</h2>
      <nav aria-label="Listing review status" className="flex flex-wrap gap-x-4">
        <Link className={operationLink} href={href(false, category ?? undefined)} aria-current={!historical ? "page" : undefined}>Current listings</Link>
        <Link className={operationLink} href={href(true, category ?? undefined)} aria-current={historical ? "page" : undefined}>Listing history</Link>
      </nav>
      {enabled.length > 1 && <nav aria-label="Listing review categories" className="flex flex-wrap gap-x-4">
        <Link className={operationLink} href={href(historical)} aria-current={!category ? "page" : undefined}>All categories</Link>
        {categories.filter(entry => enabled.includes(entry.id)).map(entry =>
          <Link key={entry.id} className={operationLink} href={href(historical, entry.id)}
            aria-current={category === entry.id ? "page" : undefined} prefetch={false}>{entry.name}</Link>)}
      </nav>}
      {rows.length ? <ul className="divide-y">
        {rows.map(row => <li key={row.id}>
          <Link className={operationLink} href={href(historical, category ?? undefined, row.id)} prefetch={false}
            aria-current={selected?.id === row.id ? "page" : undefined}>
            {row.title} · {row.supplier} · {status(row)}
          </Link>
        </li>)}
      </ul> : <p className="py-3 text-label text-muted-foreground">{historical ? "No listings were returned or withdrawn." : "No listings are awaiting review or published."}</p>}
    </OperationsPanel>
    {selected && <OperationsPanel className="space-y-5">
      <div>
        <h2 className="text-section-title font-title">{selected.title}</h2>
        <p className="text-label text-muted-foreground">{selected.supplier} · {categories.find(entry => entry.id === selected.category)?.name} · Version {selected.version} · {getDestination(selected.content.destination)?.label}</p>
        <p className="text-label text-muted-foreground">{status(selected)}</p>
      </div>
      {"details" in selected.content && selected.category !== "tours-experiences"
        ? <SupplierListingDetails category={selected.category} content={selected.content} />
        : !("details" in selected.content) && <SupplierTourDetails content={selected.content} />}
      {selected.state === "submitted" ? <div className="grid items-start gap-4 border-t pt-4 sm:grid-cols-2">
        <MutationForm label="Approve and publish" variant="default"
          action={decideListingRevision.bind(null, selected.id, selected.version, "published")}>
          <p className="text-label text-muted-foreground">Publish this submitted version to the storefront.</p>
        </MutationForm>
        <MutationForm label="Return for changes" action={decideListingRevision.bind(null, selected.id, selected.version, "returned")}>
          <label className="block space-y-1.5 text-label font-semibold">Feedback for the supplier
            <textarea name="feedback" rows={3} maxLength={500} required className="form-control w-full p-3" />
          </label>
        </MutationForm>
      </div> : selected.state === "published" && <MutationForm label="Withdraw listing" variant="destructive"
        action={decideListingRevision.bind(null, selected.id, selected.version, "withdrawn")} />}
    </OperationsPanel>}
  </OperationsPage>;
}
