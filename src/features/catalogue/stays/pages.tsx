import Image from "next/image";
import Link from "next/link";
import { BedDouble, Building2, House, Mountain, MapPin } from "lucide-react";
import { Breadcrumb, Container, ResponsiveGrid, Section, SectionHeading } from "@/components/layout/layout";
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
import { calculateStaySelection, stayExampleNotice, stayPartyError } from "./selection";

export const stayDescription = "Explore hotels, heritage stays and guesthouses in Nepal. Compare example room layouts and nightly prices for Pokhara, Bandipur, Ghandruk and Bhaktapur.";

type StayCategory = Extract<Category, { template: "stay" }>;
const propertyTypes = stayFilterGroups[0].options;
const propertyIcons = { hotel: Building2, heritage: House, guesthouse: Mountain };
const suggestions: StaySuggestion[] = [
  ...staySearchDestinations.map(({ id, name, region }) => ({ id, name, keywords: region, kind: "Destination" as const })),
  ...stayProperties.map((stay) => ({ id: stay.id, name: stay.name, keywords: stay.area, kind: "Property" as const })),
];

export function StayLanding({ category }: { category: StayCategory }) {
  return (
    <>
      <section aria-labelledby="stays-title" data-slot="stay-hero" className="relative isolate bg-foreground text-white">
        <Image src={stayHero.src} alt="" fill sizes="100vw" preload className="object-cover object-[center_43%]" />
        <div aria-hidden className="absolute inset-0 bg-black/55" />
        <Container className="relative flex min-h-48 flex-col justify-center gap-2 py-8 sm:min-h-65 sm:pb-16 lg:min-h-75">
          <h1 id="stays-title" className="text-4xl leading-tight font-bold tracking-tight sm:text-5xl">{category.name}</h1>
          <p className="max-w-md text-body font-medium text-white">Find lakeside hotels, heritage stays and mountain guesthouses across Nepal.</p>
        </Container>
      </section>

      <Container className="relative -mt-5 space-y-9 pb-section sm:-mt-9 sm:space-y-11">
        <StaySearchForm path={category.searchRoute} suggestions={suggestions} />
        <Section aria-labelledby="stay-types" className="space-y-3 sm:space-y-4">
          <SectionHeading id="stay-types" title="Explore by property type" />
          <ul className="grid grid-cols-3 gap-2 sm:gap-3">
            {propertyTypes.map(({ id, label }) => {
              const Icon = propertyIcons[id];
              return <li key={id}>
                <Link href={staySearchHref(category.searchRoute, { filters: [id] })}
                  className="focus-ring flex min-h-16 min-w-0 flex-col items-center justify-center gap-1 rounded-lg border bg-card p-2 text-center text-meta font-semibold hover:border-input hover:bg-muted sm:min-h-17 sm:flex-row sm:items-center sm:justify-start sm:gap-2 sm:px-4 sm:text-left sm:text-label">
                  <Icon className="size-5 shrink-0 text-primary" aria-hidden />{label}
                </Link>
              </li>;
            })}
          </ul>
        </Section>
        <Section aria-labelledby="stay-destinations" className="space-y-3 sm:space-y-4">
          <SectionHeading id="stay-destinations" title="Popular destinations" />
          <ResponsiveGrid className="grid-cols-2">
            {stayDestinations.map(({ id, region, media }) => <PlaceCard key={id} id={id} description={region} media={media} />)}
          </ResponsiveGrid>
        </Section>
        <Section aria-labelledby="stay-ideas" className="space-y-3 sm:space-y-4">
          <SectionHeading id="stay-ideas" title="Recommended stays"
            description="Example nightly rates are per room. Photos show the surrounding destinations."
            action={<Button asChild variant="outline"><Link href={category.searchRoute}>Browse all stays</Link></Button>} />
          <ResponsiveGrid className="grid-cols-2">
            {stayProperties.slice(0, 4).map((stay) => <StayCard key={stay.id} stay={stay} />)}
          </ResponsiveGrid>
        </Section>
        <Section aria-labelledby="stay-breakfast" className="space-y-3 sm:space-y-4">
          <SectionHeading id="stay-breakfast" title="Stays with breakfast"
            description="These example rate plans include breakfast."
            action={<Button asChild variant="outline"><Link href={staySearchHref(category.searchRoute, { filters: ["breakfast"] })}>See breakfast stays</Link></Button>} />
          <ResponsiveGrid className="grid-cols-2">
            {stayProperties.filter(({ source }) => source.breakfast).map((stay) => <StayCard key={stay.id} stay={stay} />)}
          </ResponsiveGrid>
        </Section>
        <StayPhotoCredits />
      </Container>
    </>
  );
}

export function StayResults({ category, searchParams }: { category: StayCategory; searchParams: StaySearchParams }) {
  const { criteria, invalidDates, invalidCounts, unknownDestination, example } = parseStaySearch(searchParams, stayDestinationIds);
  const { q, destination, fromDate, toDate, rooms, adults, children } = criteria;
  const path = category.searchRoute;
  const occupancyError = invalidCounts ? "Choose between 1 and 8 rooms and up to 16 guests." : stayPartyError(criteria);
  const matches = invalidDates || unknownDestination || occupancyError ? [] : findStayProperties(criteria);
  const preview = matches.find(({ source }) => source.id === example);
  const destinationLabel = staySearchDestinations.find(({ id }) => id === destination)?.name;
  const validation = invalidDates ? "Choose a check-in from today onward and a later check-out."
    : unknownDestination ? "Choose a destination from the accommodation catalogue." : occupancyError;

  return (
    <Container className="space-y-4 py-4 sm:space-y-5 sm:py-6">
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: category.name, href: category.route }]} current="Search" />
      <header className="space-y-1">
        <h1 className="text-title font-bold tracking-tight">{destinationLabel ? `Stays in ${destinationLabel}` : "Hotels & Stays search"}</h1>
        <p className="text-label text-muted-foreground">{stayExampleNotice}</p>
      </header>
      <StayResultsSearch key={JSON.stringify([q, destination, fromDate, toDate, adults, children, rooms, validation])}
        path={path} initial={criteria} destinationLabel={destinationLabel} suggestions={suggestions} />

      {preview && <StayPreview stay={preview} path={path} criteria={criteria} />}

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
      <StayPhotoCredits />
    </Container>
  );
}

function StayPreview({ stay, path, criteria }: { stay: (typeof stayProperties)[number]; path: string; criteria: ReturnType<typeof parseStaySearch>["criteria"] }) {
  const room = stay.rooms[0];
  const rate = room.rates[0];
  const { selection } = calculateStaySelection(stay, room.id, rate.id, criteria);
  return (
    <Section id="stay-example" aria-labelledby="stay-example-title" className="scroll-mt-4 space-y-3 rounded-xl border bg-muted p-4">
      <SectionHeading id="stay-example-title" title={stay.name} description="Example room and rate"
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
