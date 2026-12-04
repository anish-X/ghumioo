import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { Breadcrumb, Container, ResponsiveGrid } from "@/components/layout/layout";
import { TicketResultCard } from "@/components/marketplace/listing-cards";
import { EmptyState } from "@/components/states/states";
import { Button } from "@/components/ui/button";
import type { TicketBatchCategory } from "@/config/categories";
import { findListingBySource, listingHref } from "@/server/listings/catalogue";
import { TicketResultsControls } from "./results-controls";
import { ticketSearchHref, type TicketCriteria } from "./search";
import { ticketPreferenceHref } from "./packages";
import type { TicketContent, TicketListing } from "./types";

const resultsContainer = "[--container-page:72.5rem] max-sm:[--page-gutter:1.25rem]";

export function TicketResultsView({ category, content, criteria, listings, emptyDescription, preview, credits }: {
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

  return (
    <div data-page={attraction ? "attraction-results" : "ticket-results"} className="lg:bg-muted/40">
      <section aria-labelledby="attraction-results-title" data-slot="attraction-results-banner"
        className="relative isolate py-3 sm:min-h-33 sm:bg-foreground sm:py-6 sm:text-white">
        <div className="absolute inset-0 -z-10 hidden sm:block">
          <Image src={content.hero.src} alt="" fill sizes="100vw" fetchPriority="high"
            className="object-cover object-[center_44%]" />
          <div className="absolute inset-0 bg-black/65" />
        </div>
        <Container className={`${resultsContainer} sm:flex sm:min-h-21 sm:flex-col sm:justify-center sm:gap-1 sm:text-center`}>
          <h1 id="attraction-results-title" className="text-[1.5rem] leading-8 font-semibold sm:text-[2rem] sm:leading-10">{category.name}</h1>
          <p className="text-label text-muted-foreground sm:text-white">
            {destination ? `Browse ticket examples in ${destination.label}` : content.resultsDescription}
          </p>
        </Container>
      </section>
      <Container className={`${resultsContainer} space-y-4 pb-6 sm:space-y-5 sm:pb-8`}>
        <div className="hidden min-h-14 items-center sm:flex">
          <Breadcrumb items={[{ label: "Home", href: "/" }, { label: category.name, href: category.route }]} current="Search results" />
        </div>
        {preview}
        <section id="results" aria-labelledby="attraction-inventory" className="scroll-mt-4">
          <h2 id="attraction-inventory" className="sr-only">Search results</h2>
          <TicketResultsControls path={path} criteria={criteria} count={listings.length}
            destinations={content.destinations.map(({ id, label, region }) => ({ id, label, region }))}
            categoryGroup={{ id: "format", label: content.formatLabel, options: content.types.map(({ id, label }) => ({ id, label })) }}
            entryGroup={content.facet} searchLabel={`Search ${category.name}`} keywordLabel={content.keywordLabel} placeholder={content.placeholder} dateLabel={content.dateLabel}>
            {listings.length ? (
              <ResponsiveGrid variant="results" className="gap-4 sm:grid-cols-2 sm:gap-5 xl:grid-cols-3">
                {listings.map((listing) => {
                  const detail = findListingBySource(category.id, listing.id);
                  return <TicketResultCard key={listing.id} title={listing.title} media={listing.media}
                    href={detail ? ticketPreferenceHref(listingHref(detail), criteria) : ticketSearchHref(path, criteria, listing.id)}
                    admission={listing.admission} tier={listing.tier}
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
        {credits}
      </Container>
    </div>
  );
}
