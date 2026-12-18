import { categoryIntroDefaults, type CategoryContent } from "@/features/editorial/contract";
import { supplierTransportRoutes } from "@/features/listings/supplier-listing-search";
import type { PublishedCategoryListing } from "@/server/listings/public-supplier-listings";
import { DiscoveryHero, DiscoveryProducts, DiscoverySearchPanel, DiscoveryShortcuts } from "@/components/marketplace/discovery-layout";
import { CatalogueDiscoveryCard } from "../discovery-listing-card";
import Link from "next/link";
import { CarFront, Plane } from "lucide-react";
import { HorizontalCarousel } from "@/components/layout/horizontal-carousel";
import { ResultsPage } from "@/components/search/results-layout";
import { Container } from "@/components/layout/layout";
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

function transportSearchOptions(listings?: readonly PublishedCategoryListing[]) {
  const realRoutes = supplierTransportRoutes(listings);
  const routes = [...new Map([...transportRoutes, ...realRoutes].map(route => [route.id, route])).values()];
  const places = [...new Map([...transportPlaces, ...realRoutes.flatMap(route => [route.origin, route.destination])]
    .map(place => [place.id, place])).values()];
  return { routes, places };
}

export function TransportLanding({ supplierListings, publishedListings, editorial }: { editorial?: CategoryContent; supplierListings?: React.ReactNode; publishedListings?: readonly PublishedCategoryListing[] }) {
  const options = transportSearchOptions(publishedListings);
  const types = transportContent.filters.find(({ id }) => id === "route")?.options ?? [];
  return (
    <div data-discovery="transport">
      <DiscoveryHero title={editorial?.heading ?? "Transport"} description={editorial?.description ?? categoryIntroDefaults.transport}
        media={transportContent.hero} crop="object-[center_28%]" />
      <DiscoverySearchPanel>
        <TransportSearchForm {...options} />
      </DiscoverySearchPanel>
      <Container className="space-y-section pt-5 pb-section sm:pt-7">
        {supplierListings}
        <DiscoveryShortcuts title="Transport types" items={types.map(({ id, label }) => {
          const Icon = id === "airport" ? Plane : CarFront;
          return { label, icon: <Icon />, href: transportHref(transportSearchPath, { filters: [id] }) };
        })} />
        <HorizontalCarousel title="Explore popular routes" size="discovery-places">
          {transportContent.discovery.map(({ label, description, origin, destination, media }) => (
            <DestinationCard key={label} title={label} description={description} media={media} landscape
              href={transportHref(transportSearchPath, { origin, destination })} />
          ))}
        </HorizontalCarousel>
        <DiscoveryProducts title="Compare private rides" href={transportSearchPath} actionLabel="See all rides"
          description="One-way rides. Example fares and capacities for trip planning. Vehicle photos are illustrative.">
          {transportServices.map((service) => <CatalogueDiscoveryCard key={service.id} listing={service} />)}
        </DiscoveryProducts>
        <HorizontalCarousel title="Explore destinations along these routes" size="discovery-places">
          {transportPlaces.filter(({ kind }) => kind === "city").map(({ destinationId }) => (
            <PlaceCard key={destinationId} id={destinationId} media={destinationPhotos[destinationId].media} landscape />
          ))}
        </HorizontalCarousel>
        <TransportPhotoCredits titles={[...transportContent.photoCredits, "Phewa Lake", "Bhaktapur Durbar Square"]} />
      </Container>
    </div>
  );
}

export function TransportResults({ supplierListings, publishedListings, searchParams }: { supplierListings?: React.ReactNode; publishedListings?: readonly PublishedCategoryListing[]; searchParams: TransportSearchParams }) {
  const options = transportSearchOptions(publishedListings);
  const { filters: groups } = transportContent;
  const { criteria, error, example } = parseTransportSearch(searchParams, options.routes, groups);
  const results = error ? [] : findTransportServices(transportServices, criteria, groups);
  const preview = results.find(({ service }) => service.source.id === example);
  const resultsHref = transportHref(transportSearchPath, criteria);
  function detailHref(result: (typeof results)[number]) {
    return transportHref(listingHref(result.service), {
      ...criteria, filters: undefined, sort: undefined, origin: result.route.origin.id, destination: result.route.destination.id,
    }, result.option.id);
  }
  return (
    <ResultsPage supplierListings={supplierListings} title="Find a private ride" category={{ name: "Transport", route: "/categories/transport" }}
      disclosure="Example one-way fares for one vehicle · Illustrative photos."
      search={<TransportSearchEditor {...options} initial={criteria} />}>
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
      {preview && (
        <section id="vehicle-example" aria-labelledby="transport-preview-title" className="scroll-mt-4 space-y-2 rounded-xl border bg-card p-4">
          <h2 id="transport-preview-title" className="text-card-title font-title">{preview.service.title}</h2>
          <p className="text-label"><TransportRouteLabel route={preview.route} /></p>
          <p className="text-label text-muted-foreground">{preview.option.pickupTerms}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" asChild><Link href={detailHref(preview)}>View service details</Link></Button>
            <Button size="sm" variant="outline" asChild><Link href={`${resultsHref}#results`}>Close preview</Link></Button>
          </div>
        </section>
      )}
      <TransportPhotoCredits />
    </ResultsPage>
  );
}
