import { randomUUID } from "node:crypto";
import Link from "next/link";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { AccountPanel, accountRobots } from "@/components/accounts/account-layout";
import { AccountField, MutationForm } from "@/components/accounts/mutation-form";
import { PrivateLink } from "@/components/authenticated/private-link";
import { experienceFixtures } from "@/data/fixtures/experiences/catalogue";
import { categories } from "@/config/categories";
import { supplierCatalogueIdentity, supplierListingTemplates, tourCategory } from "@/features/listings/supplier-listing";
import { listingHref } from "@/server/listings/catalogue";
import { supplierPath } from "@/features/supplier-onboarding/application";
import { protectedPage } from "@/server/auth/protected-page";
import { saveListingDraft, submitListingDraft } from "@/server/listings/supplier-draft-actions";
import { readSupplierListingDrafts } from "@/server/listings/supplier-drafts";

export const metadata: Metadata = { title: "Supplier listing drafts · Ghumioo", robots: accountRobots };

const linkClass = "focus-ring inline-flex min-h-touch items-center rounded-sm text-label font-semibold text-link";

export default async function SupplierListingDrafts({ params, searchParams }: PageProps<"/supplier/[id]/listings">) {
  const [{ id }, query, requestHeaders] = await Promise.all([params, searchParams, headers()]);
  const path = `${supplierPath(id)}/listings`;
  const { available, category, destinations, drafts, selected, review, publication, page, hasNext } =
    await protectedPage(readSupplierListingDrafts(requestHeaders, id, query.edit, query.page, query.category), path);
  const content = selected?.content;
  const tour = content && !("details" in content) ? content : undefined;
  const details = content && "details" in content ? content.details : {};
  const template = category && category !== tourCategory ? supplierListingTemplates[category] : undefined;
  const destinationLabel = category === "transport" || category === "bus-rentals" ? "Drop-off destination"
    : category === "self-drive-cars" || category === "bike-scooter-rentals" ? "Pickup destination" : "Destination";
  const categoryLink = (value: string, query: Record<string, string> = {}) => `${path}?${new URLSearchParams({ category: value, ...query })}`;

  return <AccountPanel title="Listing drafts" intro="Create private listings in your approved categories and submit them for review." wide>
    {available.length > 1 && <nav aria-label="Approved listing categories" className="flex flex-wrap gap-x-4 border-b">
      {categories.filter(entry => available.includes(entry.id)).map(entry =>
        <PrivateLink key={entry.id} href={categoryLink(entry.id)} aria-current={category === entry.id ? "page" : undefined}
          className={`${linkClass} aria-[current=page]:underline`}>{entry.name}</PrivateLink>)}
    </nav>}
    {!category ? <p className="text-label text-muted-foreground">Your business needs approved category and destination coverage to create a draft.</p> : (
      <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <section aria-labelledby="saved-listings" className="min-w-0 space-y-2 rounded-xl border bg-card p-4">
          <h2 id="saved-listings" className="text-card-title font-title">Saved drafts</h2>
          {drafts.length > 0 ? <ul className="divide-y">
            {drafts.map(({ id, title }) => <li key={id}>
              <PrivateLink href={categoryLink(category, { edit: id, page: String(page) })} aria-current={selected?.id === id ? "page" : undefined} className={`${linkClass} w-full wrap-anywhere`}>{title}</PrivateLink>
            </li>)}
          </ul> : <p className="text-label text-muted-foreground">No drafts on this page.</p>}
          {selected && <PrivateLink href={categoryLink(category)} className={linkClass}>Create another draft</PrivateLink>}
          {(page > 1 || hasNext) && <nav aria-label="Draft pages" className="flex flex-wrap gap-x-4">
            {page > 1 && <PrivateLink href={categoryLink(category, { page: String(page - 1) })} className={linkClass}>Previous drafts</PrivateLink>}
            {hasNext && page < 9999 && <PrivateLink href={categoryLink(category, { page: String(page + 1) })} className={linkClass}>Next drafts</PrivateLink>}
          </nav>}
        </section>
        <section aria-labelledby="edit-listing" className="min-w-0 space-y-3 rounded-xl border bg-card p-4 sm:p-5">
          <h2 id="edit-listing" className="text-card-title font-title">{template ? (selected ? "Edit listing draft" : "Create a listing draft") : (selected ? "Edit tour draft" : "Create a tour draft")}</h2>
          {review && <div className="space-y-2 rounded-lg bg-muted p-3 text-label" role="status">
            <p>{review.state === "submitted" ? "Awaiting review" : review.state === "returned" ? "Changes requested"
              : review.state === "withdrawn" ? "Withdrawn" : review.visible ? "Published" : "Published · Currently unavailable"} · Version {review.version}</p>
            {review.feedback && <p className="wrap-anywhere">{review.feedback}</p>}
            {review.state === "published" && review.visible && selected && <Link className={linkClass}
              href={listingHref(supplierCatalogueIdentity(category, selected.id, review.title))}>View published listing</Link>}
          </div>}
          {selected && query.saved === "1" && <p role="status" className="text-label">Draft saved.</p>}
          <MutationForm key={selected ? `${selected.id}:${selected.version}` : category}
            action={saveListingDraft.bind(null, id, selected?.id ?? randomUUID(), selected?.version ?? 0, category)}
            label="Save draft" variant="default">
            <AccountField label={template ? "Listing title" : "Tour title"} name="title" maxLength={120} defaultValue={content?.title} />
            <div className="space-y-1.5">
              <label htmlFor="tour-destination" className="text-label font-semibold">{destinationLabel}</label>
              <select id="tour-destination" name="destination" defaultValue={content?.destination ?? ""} required className="form-control h-control w-full">
                <option value="" disabled>Select a destination</option>
                {destinations.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
              </select>
            </div>
            {template ? <div className="grid items-start gap-3 sm:grid-cols-2">
              {template.fields.map(field => {
                const value = details[field.key];
                return <label key={field.key} className={`block space-y-1.5 text-label font-semibold ${field.kind === "notes" ? "sm:col-span-2" : ""}`}>{field.label}
                  {field.kind === "notes" ? <textarea name={field.key} rows={3} maxLength={1800} defaultValue={value} className="form-control w-full p-3" />
                    : field.kind === "destination" || field.kind === "choice" ? <select name={field.key} defaultValue={value ?? ""} className="form-control h-control w-full">
                      <option value="">Select an option</option>
                      {(field.kind === "destination" ? destinations.map(({ id, label }) => [id, label]) : Object.entries(field.options))
                        .map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                    </select>
                    : <input name={field.key} type={field.kind === "number" ? "number" : field.kind} defaultValue={value}
                      min={field.kind === "number" ? field.min : undefined} max={field.kind === "number" ? field.max : undefined}
                      maxLength={field.kind === "text" ? 240 : undefined} className="form-control h-control w-full" />}
                </label>;
              })}
            </div> : <>
            <div className="grid gap-3 sm:grid-cols-2">
              <AccountField label="Duration in minutes" name="durationMinutes" type="number" min={1} max={10080} defaultValue={tour?.durationMinutes} />
              <AccountField label="Maximum guests" name="maxGuests" type="number" min={1} max={999} defaultValue={tour?.maxGuests} />
            </div>
            <AccountField label="Meeting point" name="meetingPoint" maxLength={300} defaultValue={tour?.meetingPoint} />
            <div className="space-y-1.5">
              <label htmlFor="tour-itinerary" className="text-label font-semibold">Itinerary</label>
              <textarea id="tour-itinerary" name="itinerary" rows={4} maxLength={2400} required defaultValue={tour?.itinerary} className="form-control w-full p-3" />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="tour-inclusions" className="text-label font-semibold">What’s included</label>
              <textarea id="tour-inclusions" name="inclusions" rows={3} maxLength={900} required defaultValue={tour?.inclusions} className="form-control w-full p-3" />
            </div>
            </>}
            {publication && <>
              <label className="block space-y-1.5 text-label font-semibold">Description
                <textarea name="description" rows={3} maxLength={800} defaultValue={content?.description} className="form-control w-full p-3" />
              </label>
              {!template && <label className="block space-y-1.5 text-label font-semibold">What’s excluded
                <textarea name="exclusions" rows={3} maxLength={900} defaultValue={tour?.exclusions} className="form-control w-full p-3" />
              </label>}
              <label className="block space-y-1.5 text-label font-semibold">Price per {template?.unit ?? "guest"} in NPR
                <input name="priceNpr" type="number" min={1} max={1_000_000} defaultValue={content?.priceNpr} className="form-control h-control w-full" />
              </label>
              {!template && <label className="block space-y-1.5 text-label font-semibold">Tour type
                <select name="activity" defaultValue={tour?.activity ?? ""} className="form-control h-control w-full">
                  <option value="">Select a tour type</option>
                  {experienceFixtures["tours-experiences"].activities.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
                </select>
              </label>}
              <label className="block space-y-1.5 text-label font-semibold">{template?.dateLabel ?? "Departure dates"}, one per line (YYYY-MM-DD)
                <textarea name="dates" rows={3} maxLength={280} defaultValue={content?.dates?.join("\n")} className="form-control w-full p-3" />
              </label>
              <fieldset className="space-y-2 rounded-lg border p-3">
                <legend className="px-1 text-label font-semibold">{template ? "Listing images" : "Tour images"}</legend>
                <p className="text-meta text-muted-foreground">Use the image paths provided by Ghumioo. Add a description for each image.</p>
                {[1, 2, 3].map(index => <div key={index} className="grid gap-2 sm:grid-cols-2">
                  <label className="space-y-1 text-label">Image {index} path
                    <input name={`photo-${index}`} maxLength={120} className="form-control h-control w-full" defaultValue={content?.photos?.[index - 1]?.src} />
                  </label>
                  <label className="space-y-1 text-label">Image {index} description
                    <input name={`photo-alt-${index}`} maxLength={160} className="form-control h-control w-full" defaultValue={content?.photos?.[index - 1]?.alt} />
                  </label>
                </div>)}
              </fieldset>
            </>}
          </MutationForm>
          {publication && selected && (!review || (review.state === "returned" || review.state === "withdrawn") && selected.version > review.version) &&
            <MutationForm action={submitListingDraft.bind(null, id, selected.id, selected.version)} label="Submit saved draft for review" />}
        </section>
      </div>
    )}
  </AccountPanel>;
}
