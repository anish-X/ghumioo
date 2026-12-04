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

  const summary = [q, destinationLabel].filter(Boolean).join(" · ") || (category.id === "wildlife" ? "All parks and reserves" : "All destinations");
  const preferences = [
    date && `Preferred date: ${travelDateLabel.format(new Date(`${date}T00:00:00Z`))}`,
    `${guestCount} ${guestCount === 1 ? "guest" : "guests"}`,
  ].filter(Boolean).join(" · ");

  return (
    <ResultsPage page="experience-results" title={`${category.name} search`} category={category}
      disclosure="Catalogue preview · Example itineraries and per-guest prices."
      search={<ExperienceSearchEditor searchRoute={category.searchRoute} label={`Search ${category.name}`}
        placeholder={content.keywordPlaceholder} destinations={content.destinations} parkSearch={category.id === "wildlife"}
        initial={criteria} summary={summary} preferences={preferences} />}>
      {invalidDate && <p role="status" className="field-error">Choose today or a future travel date.</p>}
      <Section id="results" aria-labelledby="results-title" className="scroll-mt-4">
        <h2 id="results-title" className="sr-only">Search results</h2>
        <ExperienceResultsControls
          groups={experienceFilterGroups(content)} criteria={criteria} searchRoute={category.searchRoute} count={listings.length}
        >
          {listings.length > 0 ? (
            <ResultsGrid>
              {listings.map((listing) => (
                <ExperienceListingCard key={listing.id}
                  listing={listing}
                  content={content}
                  categoryId={category.id}
                  preference={preference}
                  previewHref={experienceSearchHref(category.searchRoute, criteria, listing.id)}
                />
              ))}
            </ResultsGrid>
          ) : (
            <EmptyState
              title={unsupportedDestination ? "Destination outside this preview" : "No matching examples"}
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
