import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { AccountPanel, accountRobots } from "@/components/accounts/account-layout";
import { AccountField, MutationForm } from "@/components/accounts/mutation-form";
import { PrivateLink } from "@/components/authenticated/private-link";
import { supplierPath } from "@/features/supplier-onboarding/application";
import { protectedPage } from "@/server/auth/protected-page";
import { saveTourDraft } from "@/server/listings/supplier-draft-actions";
import { readSupplierTourDrafts } from "@/server/listings/supplier-drafts";

export const metadata: Metadata = { title: "Supplier listing drafts · Ghumioo", robots: accountRobots };

const linkClass = "focus-ring inline-flex min-h-touch items-center rounded-sm text-label font-semibold text-link";

export default async function SupplierListingDrafts({ params, searchParams }: PageProps<"/supplier/[id]/listings">) {
  const [{ id }, query, requestHeaders] = await Promise.all([params, searchParams, headers()]);
  const path = `${supplierPath(id)}/listings`;
  const { destinations, drafts, selected, page, hasNext } =
    await protectedPage(readSupplierTourDrafts(requestHeaders, id, query.edit, query.page), path);
  const content = selected?.content;

  return <AccountPanel title="Listing drafts" intro="Prepare private Tours & Experiences listings for your business." wide>
    {destinations.length === 0 ? <p className="text-label text-muted-foreground">Your business needs approved Tours & Experiences coverage to create a draft.</p> : (
      <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <section aria-labelledby="saved-listings" className="min-w-0 space-y-2 rounded-xl border bg-card p-4">
          <h2 id="saved-listings" className="text-card-title font-title">Saved drafts</h2>
          {drafts.length > 0 ? <ul className="divide-y">
            {drafts.map(({ id, title }) => <li key={id}>
              <PrivateLink href={`${path}?edit=${id}&page=${page}`} aria-current={selected?.id === id ? "page" : undefined} className={`${linkClass} w-full wrap-anywhere`}>{title}</PrivateLink>
            </li>)}
          </ul> : <p className="text-label text-muted-foreground">No drafts on this page.</p>}
          {selected && <PrivateLink href={path} className={linkClass}>Create another draft</PrivateLink>}
          {(page > 1 || hasNext) && <nav aria-label="Draft pages" className="flex flex-wrap gap-x-4">
            {page > 1 && <PrivateLink href={`${path}?page=${page - 1}`} className={linkClass}>Previous drafts</PrivateLink>}
            {hasNext && page < 9999 && <PrivateLink href={`${path}?page=${page + 1}`} className={linkClass}>Next drafts</PrivateLink>}
          </nav>}
        </section>
        <section aria-labelledby="edit-listing" className="min-w-0 space-y-3 rounded-xl border bg-card p-4 sm:p-5">
          <h2 id="edit-listing" className="text-card-title font-title">{selected ? "Edit tour draft" : "Create a tour draft"}</h2>
          {selected && query.saved === "1" && <p role="status" className="text-label">Draft saved.</p>}
          <MutationForm key={selected ? `${selected.id}:${selected.version}` : "new"}
            action={saveTourDraft.bind(null, id, selected?.id ?? randomUUID(), selected?.version ?? 0)}
            label="Save draft" variant="default">
            <AccountField label="Tour title" name="title" maxLength={120} defaultValue={content?.title} />
            <div className="space-y-1.5">
              <label htmlFor="tour-destination" className="text-label font-semibold">Destination</label>
              <select id="tour-destination" name="destination" defaultValue={content?.destination ?? ""} required className="form-control h-control w-full">
                <option value="" disabled>Select a destination</option>
                {destinations.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
              </select>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <AccountField label="Duration in minutes" name="durationMinutes" type="number" min={1} max={10080} defaultValue={content?.durationMinutes} />
              <AccountField label="Maximum guests" name="maxGuests" type="number" min={1} max={999} defaultValue={content?.maxGuests} />
            </div>
            <AccountField label="Meeting point" name="meetingPoint" maxLength={300} defaultValue={content?.meetingPoint} />
            <div className="space-y-1.5">
              <label htmlFor="tour-itinerary" className="text-label font-semibold">Itinerary</label>
              <textarea id="tour-itinerary" name="itinerary" rows={4} maxLength={2400} required defaultValue={content?.itinerary} className="form-control w-full p-3" />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="tour-inclusions" className="text-label font-semibold">What’s included</label>
              <textarea id="tour-inclusions" name="inclusions" rows={3} maxLength={900} required defaultValue={content?.inclusions} className="form-control w-full p-3" />
            </div>
          </MutationForm>
        </section>
      </div>
    )}
  </AccountPanel>;
}
