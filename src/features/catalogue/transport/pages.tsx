import Image from "next/image";
import Link from "next/link";
import { ArrowRight, CarFront, Plane } from "lucide-react";
import { HorizontalCarousel } from "@/components/layout/horizontal-carousel";
import { Breadcrumb, Container, Section, SectionHeading } from "@/components/layout/layout";
import { DestinationCard, PlaceCard } from "@/components/marketplace/discovery-cards";
import { EmptyState } from "@/components/states/states";
import { Button } from "@/components/ui/button";
import { destinationPhotos } from "@/data/fixtures/destinations/photos";
import { mobilityPhotoCredits } from "@/data/fixtures/mobility/catalogue";
import { listingHref } from "@/server/listings/catalogue";
import { transportContent, transportPlaces, transportRoutes, transportServices } from "@/server/listings/transport";
import { TransportCard, TransportRouteLabel } from "./cards";
import { TransportResultsControls } from "./results-controls";
import { TransportSearchEditor, TransportSearchForm } from "./search-form";
import { findTransportServices, parseTransportSearch, transportHref, transportSearchPath, type TransportSearchParams } from "./search";

export function TransportPhotoCredits({ titles = transportContent.photoCredits }: { titles?: readonly string[] }) {
  return (
    <details className="border-t pt-2 text-label text-muted-foreground">
      <summary className="focus-ring w-fit cursor-pointer rounded-sm py-3 font-medium text-link">Photo credits</summary>
      <p>Illustrative photos resized and converted to WebP. Images may be cropped in the layout.</p>
      <ul className="mt-2 space-y-2">
        {mobilityPhotoCredits.filter(({ title }) => titles.includes(title)).map(({ title, author, url, license, licenseUrl }) => (
          <li key={url}><a href={url} className="text-link underline">{title}</a> by {author},{" "}
            <a href={licenseUrl} className="text-link underline">{license}</a>.</li>
        ))}
      </ul>
    </details>
  );
}

export function TransportLanding() {
  const types = transportContent.filters.find(({ id }) => id === "route")?.options ?? [];
  return (
    <>
      <section aria-labelledby="transport-title" className="relative isolate bg-foreground text-white" data-slot="transport-hero">
        <Image src={transportContent.hero.src} alt="" fill sizes="100vw" preload className="object-cover object-[center_56%]" />
        <div aria-hidden className="absolute inset-0 bg-black/50" />
        <Container className="relative flex min-h-47 flex-col justify-end gap-1.5 pt-8 pb-14 sm:min-h-63 sm:pb-16">
          <h1 id="transport-title" className="text-title font-bold tracking-tight sm:text-hero">Transport</h1>
          <p className="max-w-xl text-balance text-body">Private airport and city-to-city transfers in Nepal</p>
        </Container>
      </section>
      <Container className="relative -mt-8 space-y-8 pb-section sm:space-y-10">
        <div className="space-y-2">
          <TransportSearchForm places={transportPlaces} routes={transportRoutes} />
          <p className="text-meta text-muted-foreground">One-way rides. Example fares and capacities for trip planning.</p>
        </div>
        <nav aria-label="Transport types" className="flex flex-wrap gap-2">
          {types.map(({ id, label }) => {
            const Icon = id === "airport" ? Plane : CarFront;
            return <Button key={id} asChild variant="outline" className="h-touch rounded-pill">
              <Link href={transportHref(transportSearchPath, { filters: [id] })}><Icon aria-hidden />{label}</Link>
            </Button>;
          })}
        </nav>
        <HorizontalCarousel title="Explore popular routes" size="compact">
          {transportContent.discovery.map(({ label, description, origin, destination, media }) => (
            <DestinationCard key={label} title={label} description={description} media={media}
              href={transportHref(transportSearchPath, { origin, destination })} />
          ))}
        </HorizontalCarousel>
        <Section aria-labelledby="transport-services">
          <SectionHeading id="transport-services" title="Compare private rides" action={
            <Button asChild variant="link"><Link href={transportSearchPath}>See all rides <ArrowRight aria-hidden /></Link></Button>
          } />
          <div className="grid gap-3 sm:grid-cols-2">
            {transportServices.map((service) => (
              <TransportCard key={service.id} compact service={service} route={service.routes[0]} option={service.options[0]} href={listingHref(service)} />
            ))}
          </div>
        </Section>
        <HorizontalCarousel title="Explore destinations along these routes" size="compact">
          {transportPlaces.filter(({ kind }) => kind === "city").map(({ destinationId }) => (
            <PlaceCard key={destinationId} id={destinationId} media={destinationPhotos[destinationId].media} />
          ))}
        </HorizontalCarousel>
        <TransportPhotoCredits titles={[...transportContent.photoCredits, "Phewa Lake", "Bhaktapur Durbar Square"]} />
      </Container>
    </>
  );
}

export function TransportResults({ searchParams }: { searchParams: TransportSearchParams }) {
  const { filters: groups } = transportContent;
  const { criteria, error, example } = parseTransportSearch(searchParams, transportRoutes, groups);
  const results = error ? [] : findTransportServices(transportServices, criteria, groups);
  const preview = results.find(({ service }) => service.source.id === example);
  const resultsHref = transportHref(transportSearchPath, criteria);
  function detailHref(result: (typeof results)[number]) {
    return transportHref(listingHref(result.service), {
      ...criteria, filters: undefined, sort: undefined, origin: result.route.origin.id, destination: result.route.destination.id,
    }, result.option.id);
  }
  return (
    <Container className="space-y-5 py-4 sm:space-y-7 sm:py-6">
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: "Transport", href: "/categories/transport" }]} current="Search" />
      <section aria-labelledby="transport-results-title" className="space-y-3">
        <h1 id="transport-results-title" className="text-title font-bold tracking-tight">Find a private ride</h1>
        <TransportSearchEditor key={JSON.stringify(criteria)} places={transportPlaces} routes={transportRoutes} initial={criteria} />
        <p className="text-label text-muted-foreground">Compare example fares for one vehicle on a one-way trip. Your travel date and time are preferences.</p>
      </section>
      {preview && (
        <section id="vehicle-example" aria-labelledby="transport-preview-title" className="scroll-mt-4 space-y-2 rounded-xl border bg-muted p-4">
          <h2 id="transport-preview-title" className="text-card-title font-title">{preview.service.title}</h2>
          <p className="text-label"><TransportRouteLabel route={preview.route} /></p>
          <p className="text-label text-muted-foreground">{preview.option.pickupTerms}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" asChild><Link href={detailHref(preview)}>View service details</Link></Button>
            <Button size="sm" variant="outline" asChild><Link href={`${resultsHref}#results`}>Close preview</Link></Button>
          </div>
        </section>
      )}
      <section id="results" aria-labelledby="transport-comparison-title" className="scroll-mt-4 space-y-3">
        <h2 id="transport-comparison-title" className="sr-only">Search results</h2>
        {error ? (
          <EmptyState title="Check your route or travel preferences" description={error}
            action={<Button asChild variant="outline"><Link href={transportSearchPath}>Clear search</Link></Button>} />
        ) : (
          <TransportResultsControls criteria={criteria} groups={groups} count={results.length}>
            {results.length ? (
              <div className="grid gap-3">
                {results.map((result) => (
                  <TransportCard key={result.service.id} {...result} href={detailHref(result)} />
                ))}
              </div>
            ) : (
              <EmptyState title="No matching rides" description="Edit your route, passenger or luggage count, or remove a filter to see more examples."
                action={<Button asChild variant="outline"><Link href={transportSearchPath}>Clear search</Link></Button>} />
            )}
          </TransportResultsControls>
        )}
      </section>
      <TransportPhotoCredits />
    </Container>
  );
}
