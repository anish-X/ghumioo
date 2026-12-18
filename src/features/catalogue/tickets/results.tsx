import type { ReactNode } from "react";
import Link from "next/link";
import { Breadcrumb, Container, ResponsiveGrid } from "@/components/layout/layout";
import { TicketResultCard } from "@/components/marketplace/listing-cards";
import { EmptyState } from "@/components/states/states";
import { Button } from "@/components/ui/button";
import type { TicketBatchCategory } from "@/config/categories";
import { cn } from "@/lib/utils";
import { findListingBySource, listingHref } from "@/server/listings/catalogue";
import { TicketResultsControls } from "./results-controls";
import { ticketSearchHref, type TicketCriteria } from "./search";
import { ticketPreferenceHref } from "./packages";
import type { TicketContent, TicketListing } from "./types";

export function TicketResultsView({ supplierListings, category, content, criteria, listings, emptyDescription, preview, credits }: {
  supplierListings?: ReactNode;
  category: TicketBatchCategory;
  content: TicketContent;
  criteria: TicketCriteria;
  listings: TicketListing[];
  emptyDescription: string;
  preview: ReactNode;
  credits: ReactNode;
}) {
  const destination = content.destinations.find(({ id }) => id === criteria.destination);
  const path = category.searchRoute;
  const attraction = category.id === "attraction-tickets";
  const resultsContainer = cn("max-sm:[--page-gutter:1.25rem]",
    attraction ? "[--container-page:var(--attractions-content-width)]" : "[--container-page:72.5rem]");

  return (
    <div data-page={attraction ? "attraction-results" : "ticket-results"} data-results-page={attraction ? undefined : ""} className="bg-muted">
      <section aria-labelledby="attraction-results-title" data-slot="attraction-results-banner"
        className={cn("border-b bg-background", attraction ? "py-3.5 sm:py-6" : "py-3 sm:pt-3 sm:pb-5")}>
        <Container className={cn(resultsContainer, "space-y-1")}>
          <div className="hidden sm:block">
            <Breadcrumb items={[{ label: "Home", href: "/" }, { label: category.name, href: category.route }]} current="Search results" compact />
          </div>
          <h1 id="attraction-results-title" className="text-[1.5rem] leading-8 font-semibold sm:text-[2rem] sm:leading-10">{category.name}</h1>
          <p className="text-label text-muted-foreground">
            {destination ? `Browse ticket examples in ${destination.label}` : content.resultsDescription}
          </p>
        </Container>
      </section>
      <Container className={cn(resultsContainer, "space-y-4 pt-4 pb-6 sm:pb-8 lg:pt-5")}>
        {supplierListings}
        {supplierListings && <h2 className="text-card-title font-semibold">Sample listings</h2>}
        <section id="results" aria-labelledby="attraction-inventory" className="scroll-mt-4">
          <h2 id="attraction-inventory" className="sr-only">Search results</h2>
          <TicketResultsControls path={path} criteria={criteria} count={listings.length} pilot={attraction}
            destinations={content.destinations.map(({ id, label, region }) => ({ id, label, region }))}
            categoryGroup={{ id: "format", label: content.formatLabel, options: content.types.map(({ id, label }) => ({ id, label })) }}
            entryGroup={content.facet} searchLabel={`Search ${category.name}`} keywordLabel={content.keywordLabel} placeholder={content.placeholder} dateLabel={content.dateLabel}>
            {listings.length ? (
              <ResponsiveGrid variant="results" data-slot="ticket-results-grid" className="gap-4 sm:grid-cols-2 sm:gap-5 xl:grid-cols-3">
                {listings.map((listing) => {
                  const detail = findListingBySource(category.id, listing.id);
                  return <TicketResultCard key={listing.id} title={listing.title} media={listing.media}
                    href={detail ? ticketPreferenceHref(listingHref(detail), criteria) : ticketSearchHref(path, criteria, listing.id)}
                    admission={listing.admission} tier={listing.tier}
                    entryFormat={category.id === "event-tickets"
                      ? content.facet.options.find(({ id, label }) => id === listing.facet && label !== listing.tier)?.label
                      : undefined}
                    ticketType={content.types.find(({ id }) => id === listing.type)?.label ?? category.name}
                    location={attraction
                      ? content.destinations.find(({ id }) => id === listing.destination)?.label ?? listing.venue
                      : listing.venue}
                    price={{ amountMinor: listing.amountMinor }} />;
                })}
              </ResponsiveGrid>
            ) : (
              <EmptyState title="No matching ticket examples" description={emptyDescription}
                action={<Button asChild variant="outline"><Link href={path}>Clear search</Link></Button>} />
            )}
          </TicketResultsControls>
        </section>
        {preview}
        {credits}
      </Container>
    </div>
  );
}
