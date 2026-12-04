import Link from "next/link";
import { findListingBySource, listingHref } from "@/server/listings/catalogue";
import { Breadcrumb, Container, ResponsiveGrid, Section, SectionHeading } from "@/components/layout/layout";
import { EmptyState } from "@/components/states/states";
import { Button } from "@/components/ui/button";
import { ExperienceListingPreview, ExperienceListingCard } from "./listing-preview";
import { ExperienceResultsControls } from "./results-controls";
import { experiencePreferenceHref } from "./packages";
import { ExperienceSearchForm } from "./search-form";
import {
  experienceFilterGroups, experienceSearchHref, findExperienceListings, parseExperienceSearch, type ExperienceSearchParams,
} from "./search";
import type { ExperienceCategory, ExperienceCategoryContent } from "./types";

interface ExperienceResultsProps {
  category: ExperienceCategory;
  content: ExperienceCategoryContent;
  searchParams: ExperienceSearchParams;
}

const travelDateLabel = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Asia/Kathmandu" });

export function ExperienceResults({ category, content, searchParams }: ExperienceResultsProps) {
  const { criteria, invalidDate, unsupportedDestination, example } = parseExperienceSearch(searchParams, content);
  const listings = unsupportedDestination ? [] : findExperienceListings(content, criteria);
  const preview = listings.find(({ id }) => id === example);
  const detail = preview ? findListingBySource(category.id, preview.id) : undefined;
  const { q, destination, date, adults, children } = criteria;
  const destinationLabel = content.destinations.find(({ id }) => id === destination)?.label;
  const guestCount = adults + children;
  const preference = { date, guests: guestCount };

  return (
    <Container data-page="experience-results" className="space-y-4 pt-2 pb-8 sm:space-y-5 sm:pt-3">
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: category.name, href: category.route }]} current="Search" compact />
      <section aria-labelledby="category-search-title" className="space-y-2.5">
        <div className="space-y-1">
          <h1 id="category-search-title" className="text-2xl font-bold tracking-tight sm:text-3xl">{category.name} search</h1>
          <p className="text-label text-muted-foreground">Example itineraries and NPR prices per guest.</p>
        </div>
        <ExperienceSearchForm
          key={JSON.stringify([q, destination, date, adults, children])}
          searchRoute={category.searchRoute}
          label={`Search ${category.name}`}
          placeholder={content.keywordPlaceholder}
          destinations={content.destinations}
          parkSearch={category.id === "wildlife"}
          initial={criteria}
          className="max-w-none bg-muted/50"
        />
        <p className="text-label text-muted-foreground">
          {destinationLabel && `${destinationLabel} · `}
          {guestCount} {guestCount === 1 ? "guest" : "guests"}
          {date && ` · Preferred date: ${travelDateLabel.format(new Date(`${date}T00:00:00Z`))}`}
          {date && ". Live departures and booking are outside this preview."}
        </p>
        {invalidDate && <p role="status" className="field-error">Choose today or a future travel date.</p>}
      </section>

      {preview && (
        <Section id="example" aria-labelledby="example-title" className="scroll-mt-4 rounded-xl border bg-muted p-4 sm:p-6">
          <SectionHeading
            id="example-title" title={preview.title} description="Example itinerary"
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

      <Section id="results" aria-labelledby="results-title" className="scroll-mt-4">
        <h2 id="results-title" className="sr-only">Search results</h2>
        <ExperienceResultsControls
          groups={experienceFilterGroups(content)} criteria={criteria} searchRoute={category.searchRoute} count={listings.length}
        >
          {listings.length > 0 ? (
            <ResponsiveGrid variant="results" className="sm:grid-cols-2 xl:grid-cols-3">
              {listings.map((listing) => (
                <div key={listing.id} className="min-w-0 [&>article]:h-full">
                  <ExperienceListingCard
                    listing={listing}
                    content={content}
                    categoryId={category.id}
                    preference={preference}
                    previewHref={experienceSearchHref(category.searchRoute, criteria, listing.id)}
                  />
                </div>
              ))}
            </ResponsiveGrid>
          ) : (
            <EmptyState
              title={unsupportedDestination ? "Destination outside this preview" : "No matching examples"}
              description="Try another destination, keyword or group size, or clear your search."
              action={<Button asChild variant="outline"><Link href={category.searchRoute}>Clear search</Link></Button>}
            />
          )}
        </ExperienceResultsControls>
      </Section>
    </Container>
  );
}
