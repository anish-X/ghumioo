import { categoryIntroDefaults, type CategoryContent } from "@/features/editorial/contract";
import { supplierTransportRoutes } from "@/features/listings/supplier-listing-search";
import type { PublishedCategoryListing } from "@/server/listings/public-supplier-listings";
import { DiscoveryHero, DiscoveryProducts, DiscoverySearchPanel, DiscoveryShortcuts } from "@/components/marketplace/discovery-layout";
import { CatalogueDiscoveryCard } from "../discovery-listing-card";
import Link from "next/link";
import { ArrowRight, BusFront, Users } from "lucide-react";
import { HorizontalCarousel } from "@/components/layout/horizontal-carousel";
import { ResultsPage } from "@/components/search/results-layout";
import { Container } from "@/components/layout/layout";
import { DestinationCard } from "@/components/marketplace/discovery-cards";
import { EmptyState } from "@/components/states/states";
import { Button } from "@/components/ui/button";
import { mobilityPhotoCredits } from "@/data/fixtures/mobility/catalogue";
import { listingHref } from "@/server/listings/catalogue";
import { charterClassGroup, charterCoachCredit, charterCoachPhoto, charterContent, charterPlaces, charterRoutes, charterServices } from "@/server/listings/charters";
import { TransportRouteLabel } from "@/features/catalogue/transport/cards";
import { TransportResultsControls } from "@/features/catalogue/transport/results-controls";
import { TransportSearchEditor, TransportSearchForm } from "@/features/catalogue/transport/search-form";
import { matchesTransportRoute, type TransportSearchParams } from "@/features/catalogue/transport/search";
import { CharterCard } from "./cards";
import { charterQuotationHref } from "./quotation";
import {
  charterFilterGroups, charterHref, charterLimits, charterPath, charterSearchPath,
  compareCharters, parseCharterSearch,
} from "./search";

const groups = charterFilterGroups(charterClassGroup);
const searchProps = {
  charter: { path: charterSearchPath, limits: charterLimits },
};

export function CharterPhotoCredits({ includeDestinations = false }: { includeDestinations?: boolean }) {
  const credits = [charterCoachCredit, ...mobilityPhotoCredits.filter(({ title }) => title === "Toyota Hiace"
    || (includeDestinations && charterContent.photoCredits.includes(title) && title !== "Tourist Bus Park, Pokhara"))];
  return (
    <details className="border-t pt-2 text-label text-muted-foreground">
      <summary className="focus-ring w-fit cursor-pointer rounded-sm py-3 font-medium text-link">Photo credits</summary>
      <p>Vehicle photos illustrate the class. Photos are resized to WebP and may be cropped in the layout.</p>
      <ul className="mt-2 space-y-2">
        {credits.map(({ title, author, url, license, licenseUrl }) => (
          <li key={url}><a href={url} className="text-link underline">{title}</a> by {author},{" "}
            <a href={licenseUrl} className="text-link underline">{license}</a>.</li>
        ))}
      </ul>
    </details>
  );
}

function charterSearchOptions(listings?: readonly PublishedCategoryListing[]) {
  const realRoutes = supplierTransportRoutes(listings);
  const routes = [...new Map([...charterRoutes, ...realRoutes].map(route => [route.id, route])).values()];
  const places = [...new Map([...charterPlaces, ...realRoutes.flatMap(route => [route.origin, route.destination])]
    .map(place => [place.id, place])).values()];
  return { routes, places };
}

export function CharterLanding({ supplierListings, publishedListings, editorial }: { editorial?: CategoryContent; supplierListings?: React.ReactNode; publishedListings?: readonly PublishedCategoryListing[] }) {
  const options = charterSearchOptions(publishedListings);
  return (
    <div data-discovery="charter">
      <DiscoveryHero title={editorial?.heading ?? "Bus Rentals"} description={editorial?.description ?? categoryIntroDefaults["bus-rentals"]}
        media={charterCoachPhoto} crop="object-[center_51%] sm:object-[center_46%]" />
      <DiscoverySearchPanel>
        <TransportSearchForm {...searchProps} {...options} />
      </DiscoverySearchPanel>
      <Container className="space-y-section pt-5 pb-section sm:pt-7">
        {supplierListings}
        <DiscoveryShortcuts title="Charter vehicle classes" items={charterClassGroup.options.map(({ id, label }) => ({
          label, icon: <BusFront />, href: charterHref(charterSearchPath, { filters: [id] }),
        }))}>
          <Link href={charterQuotationHref()} className="focus-ring inline-flex min-h-touch items-center gap-1.5 rounded-md px-1.5 text-label font-semibold text-primary hover:underline">
            Explore custom trip quotes <ArrowRight className="size-4" aria-hidden />
          </Link>
        </DiscoveryShortcuts>
        <HorizontalCarousel title="Explore charter routes" size="discovery-places">
          {charterContent.discovery.map(({ label, description, origin, destination, media }) => (
            <DestinationCard key={label} title={label} description={description} media={media} landscape
              href={charterHref(charterSearchPath, { origin, destination })} />
          ))}
        </HorizontalCarousel>
        <DiscoveryProducts title="Recommended charters" href={charterSearchPath} actionLabel="See all charters"
          description="Example one-way fares and capacities. Vehicle photos are illustrative.">
          {charterServices.map((service) => <CatalogueDiscoveryCard key={service.id} listing={service} />)}
        </DiscoveryProducts>
        <CharterPhotoCredits includeDestinations />
      </Container>
    </div>
  );
}

export function CharterResults({ supplierListings, publishedListings, searchParams }: { supplierListings?: React.ReactNode; publishedListings?: readonly PublishedCategoryListing[]; searchParams: TransportSearchParams }) {
  const options = charterSearchOptions(publishedListings);
  const { criteria, error, example } = parseCharterSearch(searchParams, options.places, groups);
  const results = error ? [] : compareCharters(charterServices, criteria);
  const preview = results.find(({ service }) => service.source.id === example);
  const supportedDirection = charterRoutes.some((route) => matchesTransportRoute(route, criteria));
  const resultsHref = charterHref(charterSearchPath, criteria);
  const quoteHref = charterQuotationHref({
    ...criteria, vehicle: criteria.filters.includes("coach") === criteria.filters.includes("minibus") ? undefined
      : criteria.filters.includes("coach") ? "coach" : "minibus",
  });
  function detailHref({ service, route }: (typeof results)[number]) {
    return charterHref(listingHref(service), {
      origin: route.origin.id, destination: route.destination.id, fromDate: criteria.fromDate,
      fromTime: criteria.fromTime, passengers: criteria.passengers, bags: criteria.bags,
    });
  }
  return (
    <ResultsPage supplierListings={supplierListings} title="Compare bus charters" category={{ name: "Bus Rentals", route: charterPath }}
      disclosure="Example fares cover one vehicle, one way. Vehicle photos are illustrative."
      search={<TransportSearchEditor {...searchProps} {...options} initial={criteria} />}>
      <section id="results" aria-labelledby="charter-comparison-title" className="scroll-mt-4 space-y-3">
        <h2 id="charter-comparison-title" className="sr-only">Search results</h2>
        {error ? (
          <EmptyState title="Check your route or travel preferences" description={error}
            action={<Button asChild variant="outline"><Link href={charterSearchPath}>Clear search</Link></Button>} />
        ) : (
          <TransportResultsControls criteria={criteria} groups={groups} count={results.length} path={charterSearchPath} serviceLabel="charter">
            {results.length ? (
              <div className="grid gap-3">
                {results.map((result) => <CharterCard key={result.service.id} {...result} href={detailHref(result)} />)}
              </div>
            ) : (
              <EmptyState title="No matching vehicle examples"
                description={supportedDirection ? "No example fits these group, luggage or filter choices. Edit your search or explore a custom quote."
                  : "The catalogue has no charter example in this direction. Explore a custom quote for this route."}
                action={<Button asChild><Link href={quoteHref}>Explore custom trip quotes</Link></Button>} />
            )}
          </TransportResultsControls>
        )}
      </section>
      {preview && (
        <section id="vehicle-example" aria-labelledby="charter-preview-title" className="scroll-mt-4 space-y-2 rounded-xl border bg-card p-4">
          <h2 id="charter-preview-title" className="text-card-title font-title">{preview.service.title}</h2>
          <TransportRouteLabel route={preview.route} />
          <p className="text-label text-muted-foreground">{preview.service.terms.summary}</p>
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm"><Link href={detailHref(preview)}>View charter details</Link></Button>
            <Button asChild variant="outline" size="sm"><Link href={`${resultsHref}#results`}>Close preview</Link></Button>
          </div>
        </section>
      )}
      {results.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-label text-muted-foreground">
          <Users aria-hidden className="size-4 shrink-0" />
          Need a different itinerary or more capacity?
          <Button asChild variant="link" size="sm" className="min-h-touch px-0">
            <Link href={quoteHref}>Explore custom trip quotes</Link>
          </Button>
        </div>
      )}
      <CharterPhotoCredits />
    </ResultsPage>
  );
}
