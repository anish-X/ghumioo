import { categoryIntroDefaults, type CategoryContent } from "@/features/editorial/contract";
import type { PublishedCategoryListing } from "@/server/listings/public-supplier-listings";
import { HorizontalCarousel } from "@/components/layout/horizontal-carousel";
import { DiscoveryHero, DiscoveryProducts, DiscoverySearchPanel, DiscoveryShortcuts } from "@/components/marketplace/discovery-layout";
import { CatalogueDiscoveryCard } from "../discovery-listing-card";
import Link from "next/link";
import { BedDouble, Building2, House, Mountain, MapPin } from "lucide-react";
import { ResultsPage } from "@/components/search/results-layout";
import { Container, Section, SectionHeading } from "@/components/layout/layout";
import { PlaceCard } from "@/components/marketplace/discovery-cards";
import { PriceDisplay } from "@/components/marketplace/listing-cards";
import { EmptyState } from "@/components/states/states";
import { Button } from "@/components/ui/button";
import type { Category } from "@/config/categories";
import { stayDestinations, stayHero } from "@/data/fixtures/stays/catalogue";
import { formatNpr } from "@/lib/money";
import { listingHref } from "@/server/listings/catalogue";
import { stayProperties } from "@/server/listings/stays";
import { findStayProperties, stayDestinationIds, staySearchDestinations } from "./listings";
import { StayCard } from "./cards";
import type { StaySuggestion } from "./destination-input";
import { StayPhotoCredits } from "./photo-credits";
import { StayResultsControls } from "./results-controls";
import { StayResultsSearch, StaySearchForm } from "./search-form";
import { parseStaySearch, stayFilterGroups, staySearchHref, type StaySearchParams } from "./search";
import { calculateStaySelection, stayPartyError } from "./selection";

export const stayDescription = "Explore hotels, heritage stays and guesthouses in Nepal. Compare example room layouts and nightly prices for Pokhara, Bandipur, Ghandruk and Bhaktapur.";

type StayCategory = Extract<Category, { template: "stay" }>;
const propertyTypes = stayFilterGroups[0].options;
const propertyIcons = { hotel: Building2, heritage: House, guesthouse: Mountain };
const suggestions: StaySuggestion[] = [
  ...staySearchDestinations.map(({ id, name, region }) => ({ id, name, keywords: region, kind: "Destination" as const })),
  ...stayProperties.map((stay) => ({ id: stay.id, name: stay.name, keywords: stay.area, kind: "Property" as const })),
];

function staySuggestions(listings: readonly PublishedCategoryListing[] = []): StaySuggestion[] {
  const supplierPlaces = [...new Map(listings.map(({ destination }) => [destination.id, destination])).values()]
    .filter(({ id }) => !stayDestinationIds.includes(id));
  return [...suggestions, ...supplierPlaces.map(({ id, label, region }) =>
    ({ id, name: label, keywords: region, kind: "Destination" as const }))];
}

export function StayLanding({ supplierListings, publishedListings, editorial, category }: { editorial?: CategoryContent; supplierListings?: React.ReactNode; publishedListings?: readonly PublishedCategoryListing[]; category: StayCategory }) {
  return (
    <div data-discovery="accommodation">
      <DiscoveryHero title={editorial?.heading ?? category.name}
        description={editorial?.description ?? categoryIntroDefaults["hotels-stays"]}
        media={stayHero} crop="object-[center_43%]" />
      <DiscoverySearchPanel>
        <StaySearchForm path={category.searchRoute} suggestions={staySuggestions(publishedListings)} />
      </DiscoverySearchPanel>
      <Container className="space-y-section pt-5 pb-section sm:pt-7">
        {supplierListings}
        <DiscoveryShortcuts id="stay-types" title="Explore by property type" items={propertyTypes.map(({ id, label }) => {
          const Icon = propertyIcons[id];
          return { label, icon: <Icon />, href: staySearchHref(category.searchRoute, { filters: [id] }) };
        })} />
        <HorizontalCarousel title="Popular destinations" size="discovery-places">
          {stayDestinations.map(({ id, region, media }) => <PlaceCard key={id} id={id} description={region} media={media} landscape />)}
        </HorizontalCarousel>
        <DiscoveryProducts title="Recommended stays" description="Example nightly rates are per room. Photos show the surrounding areas."
          href={category.searchRoute} actionLabel="Browse all stays">
          {stayProperties.slice(0, 4).map((stay) => <CatalogueDiscoveryCard key={stay.id} listing={stay} />)}
        </DiscoveryProducts>
        <DiscoveryProducts title="Stays with breakfast" description="These example rate plans include breakfast."
          href={staySearchHref(category.searchRoute, { filters: ["breakfast"] })} actionLabel="See breakfast stays">
          {stayProperties.filter(({ source }) => source.breakfast).map((stay) => <CatalogueDiscoveryCard key={stay.id} listing={stay} />)}
        </DiscoveryProducts>
        <StayPhotoCredits />
      </Container>
    </div>
  );
}

export function StayResults({ supplierListings, publishedListings, category, searchParams }: { supplierListings?: React.ReactNode; publishedListings?: readonly PublishedCategoryListing[]; category: StayCategory; searchParams: StaySearchParams }) {
  const places = staySuggestions(publishedListings).filter(({ kind }) => kind === "Destination");
  const { criteria, invalidDates, invalidCounts, unknownDestination, example } = parseStaySearch(searchParams, places.map(({ id }) => id));
  const { destination } = criteria;
  const path = category.searchRoute;
  const occupancyError = invalidCounts ? "Choose between 1 and 8 rooms and up to 16 guests." : stayPartyError(criteria);
  const matches = invalidDates || unknownDestination || occupancyError ? [] : findStayProperties(criteria);
  const preview = matches.find(({ source }) => source.id === example);
  const destinationLabel = places.find(({ id }) => id === destination)?.name;
  const validation = invalidDates ? "Choose a check-in from today onward and a later check-out."
    : unknownDestination ? "Choose a destination from the accommodation catalogue." : occupancyError;

  return (
    <ResultsPage supplierListings={supplierListings} title={destinationLabel ? `Stays in ${destinationLabel}` : "Hotels & Stays search"} category={category}
      disclosure="Example room rates · Area photos · Availability and reservations are unavailable in this preview."
      search={<StayResultsSearch path={path} initial={criteria} destinationLabel={destinationLabel} suggestions={staySuggestions(publishedListings)} />}>
      <section id="results" aria-labelledby="stay-results-title" className="scroll-mt-4">
        <h2 id="stay-results-title" className="sr-only">Search results</h2>
        <StayResultsControls criteria={criteria} path={path} count={matches.length}>
          {matches.length ? (
            <div className="grid gap-3">
              {matches.map((stay) => <StayCard key={stay.id} stay={stay} criteria={criteria} row />)}
            </div>
          ) : (
            <EmptyState title="No matching stays"
              description={validation || "Try another destination, adjust your party, or remove filters."}
              action={<Button asChild variant="outline"><Link href={path}>Clear search</Link></Button>} />
          )}
        </StayResultsControls>
      </section>
      {preview && <StayPreview stay={preview} path={path} criteria={criteria} />}
      <StayPhotoCredits />
    </ResultsPage>
  );
}

function StayPreview({ stay, path, criteria }: { stay: (typeof stayProperties)[number]; path: string; criteria: ReturnType<typeof parseStaySearch>["criteria"] }) {
  const room = stay.rooms[0];
  const rate = room.rates[0];
  const { selection } = calculateStaySelection(stay, room.id, rate.id, criteria);
  return (
    <Section id="stay-example" aria-labelledby="stay-example-title" className="scroll-mt-4 space-y-3 rounded-xl border bg-card p-4">
      <SectionHeading id="stay-example-title" compact title={stay.name} description="Example room and rate"
        action={<Button asChild size="sm" variant="outline"><Link href={`${staySearchHref(path, criteria)}#results`}>Close preview</Link></Button>} />
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-label"><span className="inline-flex items-center gap-1.5"><BedDouble aria-hidden className="size-4" />{room.name}</span>
        <span className="inline-flex items-center gap-1.5"><MapPin aria-hidden className="size-4" />{stay.area}</span>
        <span>{rate.name}</span></p>
      <PriceDisplay amountMinor={rate.amountMinor} unit="room per night" />
      {selection && <p className="text-label"><strong>{formatNpr(selection.totalMinor)}</strong> estimated room total for {criteria.rooms} {criteria.rooms === 1 ? "room" : "rooms"} and {selection.nights} {selection.nights === 1 ? "night" : "nights"}.</p>}
      <Button asChild className="w-fit"><Link href={staySearchHref(listingHref(stay), criteria)}>View property and rooms</Link></Button>
    </Section>
  );
}
