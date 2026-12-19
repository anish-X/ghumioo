import { supplierSearchDestinations } from "@/features/listings/supplier-listing-search";
import type { PublishedCategoryListing } from "@/server/listings/public-supplier-listings";
import Link from "next/link";
import { findListingBySource, listingHref } from "@/server/listings/catalogue";
import { Section, SectionHeading } from "@/components/layout/layout";
import { ResultsGrid, ResultsPage } from "@/components/search/results-layout";
import { EmptyState } from "@/components/states/states";
import { Button } from "@/components/ui/button";
import { ExperienceListingPreview, ExperienceListingCard } from "./listing-preview";
import { ExperienceResultsControls } from "./results-controls";
import { experiencePreferenceHref } from "./packages";
import { ExperienceSearchEditor } from "./search-form";
import {
  experienceFilterGroups, experienceSearchHref, findExperienceListings, parseExperienceSearch, type ExperienceSearchParams,
} from "./search";
import type { ExperienceCategory, ExperienceCategoryContent } from "./types";
import { SupplierTourCard } from "@/features/listings/supplier-tour-detail";
import { upcomingTourDates } from "@/features/listings/supplier-tour";
import type { PublishedSupplierTour } from "@/server/listings/public-supplier-listings";

interface ExperienceResultsProps {
  category: ExperienceCategory;
  content: ExperienceCategoryContent;
  searchParams: ExperienceSearchParams;
  supplierListings?: React.ReactNode;
  publishedListings?: readonly PublishedCategoryListing[];
  supplierTours?: readonly PublishedSupplierTour[];
  supplierTourOptions?: readonly PublishedSupplierTour[];
}

const travelDateLabel = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Asia/Kathmandu" });

export function ExperienceResults({ category, content, searchParams, supplierListings, publishedListings, supplierTours = [], supplierTourOptions = supplierTours }: ExperienceResultsProps) {
  const realTours = new Map(supplierTours.map(tour => [tour.id, tour]));
  const destinations = supplierSearchDestinations(content.destinations, [...supplierTourOptions, ...publishedListings ?? []]);

  const searchContent = { ...content, destinations: destinations, listings: [
    ...supplierTours.map(({ id, destination, content: tour }) => ({
      id, title: tour.title, destination: destination.id, activity: tour.activity,
      duration: `${tour.durationMinutes} min`, durationMinutes: tour.durationMinutes, maxGuests: tour.maxGuests,
      media: tour.photos[0], amountMinor: tour.priceNpr * 100, description: tour.description,
      filters: [tour.durationMinutes < 240 ? "short" : "long"], terms: "",
    })), ...content.listings,
  ] };
  const { criteria, invalidDate, unsupportedDestination, example } = parseExperienceSearch(searchParams, searchContent);
  const listings = unsupportedDestination ? [] : findExperienceListings(searchContent, criteria).filter(({ id }) => {
    const tour = realTours.get(id);
    return !tour || !criteria.date || upcomingTourDates(tour.content.dates).includes(criteria.date);
  });
  const preview = listings.find(({ id }) => id === example && !realTours.has(id));
  const detail = preview ? findListingBySource(category.id, preview.id) : undefined;
  const { q, destination, date, adults, children } = criteria;
  const destinationLabel = searchContent.destinations.find(({ id }) => id === destination)?.label;
  const guestCount = adults + children;
  const preference = { date, guests: guestCount };

  const summary = [q, destinationLabel].filter(Boolean).join(" · ") || (category.id === "wildlife" ? "All parks and reserves" : "All destinations");
  const preferences = [
    date && `Preferred date: ${travelDateLabel.format(new Date(`${date}T00:00:00Z`))}`,
    `${guestCount} ${guestCount === 1 ? "guest" : "guests"}`,
  ].filter(Boolean).join(" · ");

  return (
    <ResultsPage supplierListings={supplierListings} page="experience-results" title={`${category.name} search`} category={category}
      disclosure={supplierTours.length ? "Supplier tours and sample itineraries · Prices per guest." : "Catalogue preview · Example itineraries and per-guest prices."}
      search={<ExperienceSearchEditor searchRoute={category.searchRoute} label={`Search ${category.name}`}
        placeholder={content.keywordPlaceholder} destinations={searchContent.destinations} parkSearch={category.id === "wildlife"}
        initial={criteria} summary={summary} preferences={preferences} />}>
      {invalidDate && <p role="status" className="field-error">Choose today or a future travel date.</p>}
      <Section id="results" aria-labelledby="results-title" className="scroll-mt-4">
        <h2 id="results-title" className="sr-only">Search results</h2>
        <ExperienceResultsControls
          groups={experienceFilterGroups(searchContent)} criteria={criteria} searchRoute={category.searchRoute} count={listings.length}
        >
          {listings.length > 0 ? (
            <ResultsGrid>
              {listings.map((listing) => {
                const tour = realTours.get(listing.id);
                if (tour) return <SupplierTourCard key={listing.id} tour={tour} />;
                const sample = <ExperienceListingCard key={listing.id}
                  listing={listing}
                  content={content}
                  categoryId={category.id}
                  preference={preference}
                  previewHref={experienceSearchHref(category.searchRoute, criteria, listing.id)}
                />;
                return supplierTours.length > 0 ? <div key={listing.id} className="min-w-0">
                  <p className="mb-1 text-meta text-muted-foreground">Sample listing</p>{sample}
                </div> : sample;
              })}
            </ResultsGrid>
          ) : (
            <EmptyState
              title={unsupportedDestination ? (supplierTours.length ? "Destination outside this catalogue" : "Destination outside this preview")
                : supplierTours.length ? "No matching experiences" : "No matching examples"}
              description="Try another destination, keyword or group size, or clear your search."
              action={<Button asChild variant="outline"><Link href={category.searchRoute}>Clear search</Link></Button>}
            />
          )}
        </ExperienceResultsControls>
      </Section>
      {preview && (
        <Section id="example" aria-labelledby="example-title" className="scroll-mt-4 space-y-3 rounded-xl border bg-card p-4">
          <SectionHeading
            id="example-title" compact title={preview.title} description="Example itinerary"
            action={
              <Button size="sm" variant="outline" asChild>
                <Link href={`${experienceSearchHref(category.searchRoute, criteria)}#results`}>Close preview</Link>
              </Button>
            }
          />
          <ExperienceListingPreview listing={preview} content={content} />
          {detail && <Button asChild size="sm"><Link href={experiencePreferenceHref(listingHref(detail), preference)}>View full details</Link></Button>}
        </Section>
      )}
    </ResultsPage>
  );
}
