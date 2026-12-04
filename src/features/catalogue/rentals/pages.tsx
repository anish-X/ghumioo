import Image from "next/image";
import Link from "next/link";
import { ArrowRight, CarFront, Motorbike, Scooter } from "lucide-react";
import { HorizontalCarousel } from "@/components/layout/horizontal-carousel";
import { Breadcrumb, Container, Section, SectionHeading } from "@/components/layout/layout";
import { DestinationCard, PlaceCard } from "@/components/marketplace/discovery-cards";
import { PriceDisplay } from "@/components/marketplace/listing-cards";
import { EmptyState } from "@/components/states/states";
import { Button } from "@/components/ui/button";
import { destinationPhotos } from "@/data/fixtures/destinations/photos";
import { mobilityFixtures, mobilityPhotoCredits } from "@/data/fixtures/mobility/catalogue";
import { rentalPhotoCredits, rentalPhotos } from "@/data/fixtures/rentals/photos";
import { listingHref } from "@/server/listings/catalogue";
import { rentalsForCategory } from "@/server/listings/rentals";
import { RentalCard } from "./cards";
import { RentalResultsControls } from "./results-controls";
import { RentalLandingSearch, RentalSearchEditor } from "./search-form";
import { findRentals, parseRentalSearch, rentalBilling, rentalDuration, rentalHref, rentalLocations, rentalNotice, rentalPrice, type RentalParams } from "./search";
import type { RentalCategory } from "./types";
import { formatNpr } from "@/lib/money";

export function RentalPhotoCredits({ category }: { category: RentalCategory }) {
  const titles = mobilityFixtures[category.id].photoCredits.filter((title) => title !== "Honda Activa");
  const extra = category.id === "self-drive-cars" ? ["Suzuki Jimny interior", "Jeep near Jomsom"] : ["Honda Activa side view", "Motorcycle road trip in Mustang"];
  const names = [...titles, ...extra];
  return (
    <details className="border-t pt-2 text-label text-muted-foreground">
      <summary className="focus-ring w-fit cursor-pointer rounded-sm py-3 font-medium text-link">Photo credits</summary>
      <p>Illustrative photographs resized, converted to WebP and cropped in the layout.</p>
      <ul className="mt-2 space-y-2">
        {[...mobilityPhotoCredits, ...rentalPhotoCredits].filter(({ title }) => names.includes(title)).map(({ title, author, url, license, licenseUrl }) => (
          <li key={url}><a href={url} className="text-link underline">{title}</a> by {author},{" "}
            <a href={licenseUrl} className="text-link underline">{license}</a>.</li>
        ))}
      </ul>
    </details>
  );
}

export function RentalLanding({ category }: { category: RentalCategory }) {
  const content = mobilityFixtures[category.id];
  const offers = rentalsForCategory(category.id);
  const routes = offers.map(({ pickup, returns }) => ({ pickup, returns }));
  const cars = category.id === "self-drive-cars";

  return (
    <>
      <section data-slot="rental-hero" aria-labelledby="rental-title" className="relative isolate bg-foreground text-white">
        <Image src={(cars ? rentalPhotos.carRoad : rentalPhotos.bikeRoad).src} alt="" fill sizes="100vw" preload
          className={cars ? "object-cover object-[center_49%]" : "object-cover object-[center_64%]"} />
        <div aria-hidden className="absolute inset-0 bg-black/55" />
        <Container className="relative flex min-h-48 flex-col justify-end gap-1.5 pt-8 pb-12 sm:min-h-68 sm:pb-16">
          <h1 id="rental-title" className="text-title font-bold tracking-tight sm:text-hero">{category.name}</h1>
          <p className="max-w-lg text-balance text-body">{cars ? "Pick up a car and explore Nepal at your own pace." : "Find automatic scooters and manual motorcycles for your route through Nepal."}</p>
        </Container>
      </section>
      <Container className="relative -mt-7 space-y-8 pb-section sm:-mt-9 sm:space-y-10">
        <div className="space-y-2">
          <RentalLandingSearch category={category} routes={routes} />
          <p className="text-meta text-muted-foreground">{rentalNotice}</p>
        </div>
        <nav aria-label={cars ? "Car classes" : "Two-wheeler types"} className="flex flex-wrap gap-2">
          {content.filters.find(({ id }) => id === "class")?.options.map(({ id, label }) => {
            const VehicleIcon = cars ? CarFront : id === "scooter" ? Scooter : Motorbike;
            return <Button key={id} asChild variant="outline" className="h-touch rounded-pill">
              <Link href={rentalHref(category.searchRoute, { filters: [id] })}><VehicleIcon aria-hidden />{label}</Link>
            </Button>;
          })}
        </nav>
        <HorizontalCarousel title={content.discoveryHeading} size="compact">
          {content.discovery.map(({ label, description, origin, media }) => (
            <DestinationCard key={origin} title={label} description={description} media={media}
              href={rentalHref(category.searchRoute, { origin })} />
          ))}
        </HorizontalCarousel>
        <Section aria-labelledby="rental-examples">
          <SectionHeading id="rental-examples" title={cars ? "Compare self-drive cars" : "Compare scooters and motorcycles"} action={
            <Button asChild variant="link"><Link href={category.searchRoute}>Browse all vehicles <ArrowRight aria-hidden /></Link></Button>
          } />
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {offers.map((offer) => <RentalCard key={offer.id} compact offer={offer} href={listingHref(offer)} />)}
          </div>
        </Section>
        <HorizontalCarousel title="Explore rental destinations" size="compact">
          {rentalLocations(routes).map(({ id }) => <PlaceCard key={id} id={id} media={destinationPhotos[id].media} />)}
        </HorizontalCarousel>
        <RentalPhotoCredits category={category} />
      </Container>
    </>
  );
}

export function RentalResults({ category, searchParams }: { category: RentalCategory; searchParams: RentalParams }) {
  const { filters: groups } = mobilityFixtures[category.id];
  const offers = rentalsForCategory(category.id);
  const routes = offers.map(({ pickup, returns }) => ({ pickup, returns }));
  const { criteria, error, example } = parseRentalSearch(searchParams, offers, groups);
  const results = error ? [] : findRentals(offers, criteria, groups);
  const preview = results.find(({ source }) => source.id === example);
  const { minutes } = rentalDuration(criteria);
  const { origin, destination, fromDate, fromTime, toDate, toTime, age, licence } = criteria;
  const path = category.searchRoute;
  function detailHref(offer: (typeof offers)[number]) {
    return rentalHref(listingHref(offer), {
      origin: origin || offer.pickup.id, destination, fromDate, fromTime, toDate, toTime, age, licence,
      filters: criteria.filters, sort: criteria.sort,
    }, { optionId: offer.option.id });
  }
  const previewTotal = preview && minutes ? rentalPrice(preview.option.terms, minutes).price?.totalMinor : undefined;

  return (
    <Container data-page="rental-results" className="space-y-5 py-4 sm:space-y-7 sm:py-6">
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: category.name, href: category.route }]} current="Search" />
      <section aria-labelledby="rental-results-title" className="space-y-3">
        <h1 id="rental-results-title" className="text-title font-bold tracking-tight">{category.name}</h1>
        <RentalSearchEditor category={category} routes={routes} initial={criteria} />
        <p className="text-label text-muted-foreground">Compare daily rates for one vehicle. {rentalBilling} Availability requires operator confirmation.</p>
      </section>
      {preview && (
        <section id="vehicle-example" aria-labelledby="rental-preview-title" className="scroll-mt-4 space-y-2 rounded-xl border bg-muted p-4">
          <h2 id="rental-preview-title" className="text-card-title font-title">{preview.title}</h2>
          <p className="text-label text-muted-foreground">{preview.option.terms.operatorQuestions}</p>
          <PriceDisplay amountMinor={preview.option.terms.rate.amountMinor} unit="vehicle per day" />
          {previewTotal !== undefined && <p className="text-label font-semibold">{formatNpr(previewTotal)} example total</p>}
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm"><Link href={detailHref(preview)}>View vehicle details</Link></Button>
            <Button asChild size="sm" variant="outline"><Link href={`${rentalHref(path, criteria)}#results`}>Close preview</Link></Button>
          </div>
        </section>
      )}
      <section id="results" aria-labelledby="rental-comparison-title" className="scroll-mt-4 space-y-3">
        <h2 id="rental-comparison-title" className="sr-only">Rental search results</h2>
        {error ? (
          <EmptyState title="Check your rental search" description={error}
            action={<Button asChild variant="outline"><Link href={path}>Clear search</Link></Button>} />
        ) : (
          <RentalResultsControls path={path} groups={groups} criteria={criteria} count={results.length}>
            {results.length ? (
              <div className="grid gap-3">
                {results.map((offer) => <RentalCard key={offer.id} offer={offer} minutes={minutes} href={detailHref(offer)} />)}
              </div>
            ) : <EmptyState title="No matching rental examples" description="Edit pickup, return or rental dates, or clear your filters to see more vehicles."
              action={<Button asChild variant="outline"><Link href={path}>Clear search</Link></Button>} />}
          </RentalResultsControls>
        )}
      </section>
      <RentalPhotoCredits category={category} />
    </Container>
  );
}
