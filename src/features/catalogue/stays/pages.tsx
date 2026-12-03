import Image from "next/image";
import Link from "next/link";
import { Breadcrumb, Container, ResponsiveGrid, Section, SectionHeading } from "@/components/layout/layout";
import { HorizontalCarousel } from "@/components/layout/horizontal-carousel";
import { PlaceCard } from "@/components/marketplace/discovery-cards";
import { HotelCard, PriceDisplay } from "@/components/marketplace/listing-cards";
import { EmptyState } from "@/components/states/states";
import { Button } from "@/components/ui/button";
import type { Category } from "@/config/categories";
import { stayDestinations, stayHero, stayListings, stayPhotoCredits } from "@/data/fixtures/stays/catalogue";
import { findStayListings } from "./listings";
import { StayResultsControls } from "./results-controls";
import { StaySearchForm } from "./search-form";
import { parseStaySearch, stayFilterGroups, stayNights, staySearchHref, type StaySearchParams } from "./search";

export const stayDescription = "Explore hotels, heritage stays and guesthouses in Nepal. Compare example room layouts and nightly prices for Pokhara, Bandipur, Ghandruk and Bhaktapur.";

type StayCategory = Extract<Category, { template: "stay" }>;
type StayListing = (typeof stayListings)[number];
const propertyTypes = stayFilterGroups[0].options;
const formatMoney = new Intl.NumberFormat("en-IN", { style: "currency", currency: "NPR", currencyDisplay: "code", maximumFractionDigits: 0 });

function StayCard({ stay, href, stacked }: { stay: StayListing; href: string; stacked?: boolean }) {
  return (
    <HotelCard title={stay.title} href={href} location={`${stay.area}, ${stay.location}`}
      roomType={stay.roomType} occupancy={`Up to ${stay.maxGuests} guests per room`} media={stay.media}
      price={{ amountMinor: stay.amountMinor }} layout={stacked ? "stacked" : "row"} />
  );
}

function StayPhotoCredits() {
  return (
    <details className="border-t pt-2 text-label text-muted-foreground">
      <summary className="w-fit cursor-pointer rounded-sm py-3 font-medium text-link">Photo credits</summary>
      <p className="mt-2">Destination photos are resized, converted to WebP and cropped in the layout.</p>
      <ul className="mt-2 space-y-2">
        {stayPhotoCredits.map(({ title, author, url, license, licenseUrl }) => (
          <li key={url}><a href={url} className="text-link underline">{title}</a> by {author},{" "}
            <a href={licenseUrl} className="text-link underline">{license}</a>.</li>
        ))}
      </ul>
    </details>
  );
}

export function StayLanding({ category }: { category: StayCategory }) {
  return (
    <>
      <section aria-labelledby="stays-title" className="relative isolate bg-foreground text-white">
        <Image src={stayHero.src} alt="" fill sizes="100vw" preload className="object-cover object-[center_45%]" />
        <div aria-hidden className="absolute inset-0 bg-linear-to-r from-black/85 via-black/65 to-black/25" />
        <Container className="relative flex min-h-46 flex-col justify-center gap-2 pt-6 pb-16 sm:min-h-65">
          <h1 id="stays-title" className="text-title font-bold tracking-tight">{category.name}</h1>
          <p className="max-w-xl text-body">Find a base for your trip, from lakeside hotels to heritage stays and village guesthouses.</p>
        </Container>
      </section>

      <Container className="relative -mt-10 space-y-section pb-section">
        <StaySearchForm path={category.searchRoute} />

        <Section aria-labelledby="stay-ideas">
          <SectionHeading id="stay-ideas" title="Stay ideas across Nepal"
            description="Catalogue preview. Example nightly rates are per room, with destination photography." />
          <div className="flex flex-wrap gap-2">
            {propertyTypes.map(({ id, label }) => (
              <Button key={id} asChild variant="outline" size="sm">
                <Link href={staySearchHref(category.searchRoute, { filters: [id] })}>{label}</Link>
              </Button>
            ))}
          </div>
          <ResponsiveGrid>
            {stayListings.slice(0, 4).map((stay) => (
              <div key={stay.id} className="min-w-0 [&>article]:h-full">
                <StayCard stay={stay} stacked href={staySearchHref(category.searchRoute, {}, stay.id)} />
              </div>
            ))}
          </ResponsiveGrid>
          <Button asChild variant="outline"><Link href={category.searchRoute}>Browse all stays</Link></Button>
        </Section>
        <HorizontalCarousel title="Popular destinations" size="compact">
          {stayDestinations.map(({ id, region, media }) => (
            <PlaceCard key={id} id={id} description={region} media={media} />
          ))}
        </HorizontalCarousel>

        <StayPhotoCredits />
      </Container>
    </>
  );
}

export function StayResults({ category, searchParams }: { category: StayCategory; searchParams: StaySearchParams }) {
  const { criteria, invalidDates, unknownDestination, example } = parseStaySearch(searchParams, stayDestinations.map(({ id }) => id));
  const { q, destination, fromDate, toDate, rooms, adults, children } = criteria;
  const path = category.searchRoute;
  const invalidOccupancy = rooms > adults;
  const matches = invalidDates || unknownDestination || invalidOccupancy ? [] : findStayListings(criteria);
  const preview = matches.find(({ id }) => id === example);
  const nights = stayNights(fromDate, toDate);
  const destinationLabel = stayDestinations.find(({ id }) => id === destination)?.name;

  return (
    <Container className="space-y-6 py-4 sm:space-y-8 sm:py-6">
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: category.name, href: category.route }]} current="Search" />
      <section aria-labelledby="stay-search-title" className="space-y-4">
        <div className="space-y-2">
          <h1 id="stay-search-title" className="text-title font-bold tracking-tight">Hotels &amp; Stays search</h1>
          <p className="text-label text-muted-foreground">Catalogue preview. Rates are examples per room per night. Live availability and booking come with supplier inventory.</p>
        </div>
        <StaySearchForm key={JSON.stringify([q, destination, fromDate, toDate, adults, children, rooms])}
          path={path} initial={criteria} destinationLabel={destinationLabel} />
        <p className="text-label text-muted-foreground">
          {adults} {adults === 1 ? "adult" : "adults"}
          {children > 0 && ` · ${children} ${children === 1 ? "child" : "children"}`}
          {` · ${rooms} ${rooms === 1 ? "room" : "rooms"}`}
          {nights > 0 && ` · ${nights} ${nights === 1 ? "night" : "nights"}`}
        </p>
      </section>

      {preview && (
        <Section id="stay-example" aria-labelledby="stay-example-title" className="scroll-mt-4 rounded-xl border bg-muted p-4 sm:p-6">
          <SectionHeading id="stay-example-title" title={preview.title} description="Example room and rate"
            action={<Button asChild size="sm" variant="outline"><Link href={`${staySearchHref(path, criteria)}#results`}>Close preview</Link></Button>} />
          <div className="space-y-2">
            <p className="text-body">{preview.roomType} · Up to {preview.maxGuests} guests per room</p>
            <p className="text-label text-muted-foreground">{preview.breakfast ? "Sample rate includes breakfast." : "Sample rate is room only."} Confirm cancellation terms, taxes and fees with the property before booking.</p>
            <PriceDisplay amountMinor={preview.amountMinor} unit="night" />
            {nights > 0 && <p className="text-label">
              <strong className="tabular-nums">{formatMoney.format(preview.amountMinor * rooms * nights / 100)}</strong>
              {` estimated room total for ${rooms} ${rooms === 1 ? "room" : "rooms"} and ${nights} ${nights === 1 ? "night" : "nights"}, before taxes and fees.`}
            </p>}
          </div>
        </Section>
      )}

      <Section id="results" aria-labelledby="stay-results-title" className="scroll-mt-4">
        <SectionHeading id="stay-results-title" title="Search results" />
        <StayResultsControls criteria={criteria} path={path} count={matches.length}>
          {matches.length ? (
            <div className="grid gap-4">
              {matches.map((stay) => <StayCard key={stay.id} stay={stay} href={staySearchHref(path, criteria, stay.id)} />)}
            </div>
          ) : (
            <EmptyState title="No matching stays"
              description={
                invalidDates ? "Choose a check-in from today onward and a later check-out."
                  : invalidOccupancy ? "Choose at least one adult for each room."
                    : unknownDestination ? "This destination is outside the preview catalogue. Try another city or area."
                      : "Try another destination, adjust the room and guest counts, or clear your filters."
              }
              action={<Button asChild variant="outline"><Link href={path}>Clear search</Link></Button>} />
          )}
        </StayResultsControls>
      </Section>
      <StayPhotoCredits />
    </Container>
  );
}
