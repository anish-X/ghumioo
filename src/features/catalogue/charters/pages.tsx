import Image from "next/image";
import Link from "next/link";
import { ArrowRight, BusFront, Route, Users } from "lucide-react";
import { HorizontalCarousel } from "@/components/layout/horizontal-carousel";
import { Breadcrumb, Container, Section, SectionHeading } from "@/components/layout/layout";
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
  places: charterPlaces, routes: charterRoutes,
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

export function CharterLanding() {
  return (
    <>
      <section aria-labelledby="charter-title" className="relative isolate bg-foreground text-white" data-slot="charter-hero">
        <Image src={charterCoachPhoto.src} alt="" fill sizes="100vw" preload className="object-cover object-[center_51%] sm:object-[center_46%]" />
        <div aria-hidden className="absolute inset-0 bg-black/55" />
        <Container className="relative flex min-h-48 flex-col justify-end gap-1.5 pt-7 pb-13 sm:min-h-68 sm:pb-17">
          <h1 id="charter-title" className="text-title font-bold tracking-tight sm:text-hero">Bus Rentals</h1>
          <p className="max-w-md text-balance text-body">Private coaches and minibuses for group trips across Nepal</p>
        </Container>
      </section>
      <Container className="relative -mt-8 space-y-7 pb-section sm:space-y-9">
        <div className="space-y-2">
          <TransportSearchForm {...searchProps} />
          <p className="text-meta text-muted-foreground">Compare one-way charter examples by route, group size and luggage.</p>
        </div>
        <nav aria-label="Charter vehicle classes" className="flex flex-wrap gap-2">
          {charterClassGroup.options.map(({ id, label }) => (
            <Button key={id} asChild variant="outline" className="h-touch rounded-pill">
              <Link href={charterHref(charterSearchPath, { filters: [id] })}><BusFront aria-hidden />{label}</Link>
            </Button>
          ))}
        </nav>
        <HorizontalCarousel title="Explore charter routes" size="compact">
          {charterContent.discovery.map(({ label, description, origin, destination, media }) => (
            <DestinationCard key={label} title={label} description={description} media={media}
              href={charterHref(charterSearchPath, { origin, destination })} />
          ))}
        </HorizontalCarousel>
        <Section aria-labelledby="recommended-charters">
          <SectionHeading id="recommended-charters" title="Recommended charters" description="Illustrative vehicle photos" action={
            <Button asChild variant="link"><Link href={charterSearchPath}>See all charters <ArrowRight aria-hidden /></Link></Button>
          } />
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {charterServices.map((service) => (
              <CharterCard key={service.id} compact service={service} route={service.routes[0]} href={listingHref(service)} />
            ))}
          </div>
        </Section>
        <section aria-labelledby="custom-charter-heading" className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-secondary p-4 sm:p-6">
          <div className="flex min-w-0 items-start gap-3">
            <Route aria-hidden className="mt-1 size-5 shrink-0 text-secondary-foreground" />
            <div className="space-y-1">
              <h2 id="custom-charter-heading" className="text-card-title font-title">Planning a custom charter?</h2>
              <p className="text-label text-muted-foreground">Explore Travel Bidding for return trips, extra stops and multi-day itineraries.</p>
            </div>
          </div>
          <Button asChild variant="outline"><Link href={charterQuotationHref()}>Explore custom trip quotes <ArrowRight aria-hidden /></Link></Button>
        </section>
        <CharterPhotoCredits includeDestinations />
      </Container>
    </>
  );
}

export function CharterResults({ searchParams }: { searchParams: TransportSearchParams }) {
  const { criteria, error, example } = parseCharterSearch(searchParams, charterPlaces, groups);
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
    <Container className="space-y-5 py-4 pb-section sm:space-y-7 sm:pt-6">
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: "Bus Rentals", href: charterPath }]} current="Search" />
      <section aria-labelledby="charter-results-title" className="space-y-3">
        <h1 id="charter-results-title" className="text-title font-bold tracking-tight">Compare bus charters</h1>
        <TransportSearchEditor key={JSON.stringify(criteria)} {...searchProps} initial={criteria} />
        <p className="text-label text-muted-foreground">Example fares cover one vehicle, one way. Vehicle photos are illustrative.</p>
      </section>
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
        <section id="vehicle-example" aria-labelledby="charter-preview-title" className="scroll-mt-4 space-y-2 rounded-xl border bg-muted p-4">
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
    </Container>
  );
}
