import Link from "next/link";
import { MapPin, Search } from "lucide-react";
import { Breadcrumb, Container, Section, SectionHeading } from "@/components/layout/layout";
import { HorizontalCarousel } from "@/components/layout/horizontal-carousel";
import { OfferBanner, PlaceCard } from "@/components/marketplace/discovery-cards";
import { DiscoveryHero, DiscoveryProducts, DiscoverySearchPanel, DiscoveryShortcuts } from "@/components/marketplace/discovery-layout";
import { CategoryIllustration } from "@/components/marketplace/shell/category-illustration";
import { EmptyState } from "@/components/states/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { destinationHref, destinations, type Destination, type DestinationId } from "@/config/destinations";
import { findListingBySource } from "@/server/listings/catalogue";
import { marketplaceLinks, marketplaceQueryLimit } from "@/config/marketplace-navigation";
import { destinationPhotos, getDestinationPhotoCredits } from "@/data/fixtures/destinations/photos";
import { CatalogueDiscoveryCard, discoveryCover } from "@/features/catalogue/discovery-listing-card";
import { ResultsGrid } from "@/components/search/results-layout";
import { SupplierListingCard } from "@/features/listings/supplier-listing-detail";
import { SupplierTourCard } from "@/features/listings/supplier-tour-detail";
import { SupplierCataloguePages } from "@/features/listings/supplier-catalogue-pages";
import { isPublishedSupplierTour, type PublishedSupplierListing } from "@/server/listings/public-supplier-listings";
import { getDestinationInventory, type DestinationInventory } from "./inventory";

const groups = [
  { id: "things-to-do", title: "Things to do" },
  { id: "stays", title: "Hotels & Stays" },
  { id: "transport", title: "Transport & rentals" },
  { id: "local-services", title: "Pools & wellness" },
] as const;

function groupFor(category: DestinationInventory["category"]) {
  if (category.id === "swimming-pools" || category.id === "spa-wellness") return "local-services";
  return category.group === "events" ? "things-to-do" : category.group;
}

function destinationProducts(entries: DestinationInventory[]) {
  return entries.flatMap(({ category, examples }) => examples.flatMap(({ id }) => {
    const listing = findListingBySource(category.id, id);
    return listing ? [listing] : [];
  }));
}

function staggerDestinationCovers(listings: ReturnType<typeof destinationProducts>) {
  const remaining = [...listings];
  const ordered: typeof remaining = [];
  let previousCover: NonNullable<ReturnType<typeof discoveryCover>>["src"] | undefined;

  while (remaining.length) {
    const distinct = remaining.findIndex((listing) => discoveryCover(listing)?.src !== previousCover);
    const next = remaining.splice(Math.max(0, distinct), 1)[0]!;
    ordered.push(next);
    previousCover = discoveryCover(next)?.src;
  }
  return ordered;
}

function DestinationCollection({ id, title, listings, destinationId, sparse }: {
  id: string;
  title: string;
  listings: ReturnType<typeof destinationProducts>;
  destinationId: DestinationId;
  sparse: boolean;
}) {
  if (!listings.length) return null;
  if (sparse || listings.length <= 2) {
    return (
      <Section aria-labelledby={id} className="space-y-2.5 sm:space-y-3">
        <SectionHeading id={id} title={title} compact />
        <ul className={sparse ? "grid gap-3" : "destination-sparse grid max-w-3xl gap-3 sm:grid-cols-2"}>
          {listings.map((listing) => (
            <li key={listing.id} className="min-w-0"><CatalogueDiscoveryCard listing={listing} fromDestination={destinationId} /></li>
          ))}
        </ul>
      </Section>
    );
  }
  return (
    <DiscoveryProducts title={title}>
      {staggerDestinationCovers(listings).map((listing) => <CatalogueDiscoveryCard key={listing.id} listing={listing} fromDestination={destinationId} />)}
    </DiscoveryProducts>
  );
}

function getNearbyDestinations(destination: Destination) {
  const parent = "parent" in destination ? destination.parent : undefined;
  const neighbors = destinations.filter((place) => place.id !== destination.id && (
    place.id === parent || ("parent" in place && place.parent === destination.id) || place.region === destination.region
  ));
  return neighbors.slice(0, 4);
}

export function DestinationDiscovery({ destination, query, supplierPage, raw }: {
  destination: Destination; query: string;
  supplierPage: { listings: readonly PublishedSupplierListing[]; next?: string; unavailable?: boolean; enabled?: boolean };
  raw: Record<string, string | string[] | undefined>;
}) {
  const { id, label, region } = destination;
  const href = destinationHref(id);
  const { media } = destinationPhotos[id];
  const inventory = getDestinationInventory(id, query, supplierPage.listings.map(({ category }) => category));
  const collections = groups.map((group) => ({
    ...group,
    listings: destinationProducts(inventory.filter(({ category }) => groupFor(category) === group.id)),
  })).filter(({ listings }) => listings.length > 0);
  const sparse = collections.reduce((total, { listings }) => total + listings.length, 0) <= 2;
  const nearby = getNearbyDestinations(destination);
  const credits = getDestinationPhotoCredits([id, ...nearby.map(({ id }) => id)]);

  return (
    <div data-discovery="destination">
      <Container className="space-y-section pb-section">
        <div>
          <Breadcrumb items={[{ label: "Home", href: "/" }]} current={label} />
          <DiscoveryHero title={label} description={`${region}, Nepal`} media={media} contained />
          <DiscoverySearchPanel contained>
            <form action={href} role="search" aria-label={`Search in ${label}`} className="flex items-center gap-2">
              <label htmlFor="destination-query" className="sr-only">Search in {label}</label>
              <div className="relative min-w-0 flex-1">
                <MapPin className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input id="destination-query" name="q" type="search" defaultValue={query} maxLength={marketplaceQueryLimit}
                  placeholder="Find listings" className="pl-10" />
              </div>
              <Button type="submit" className="h-touch shrink-0 px-3 sm:min-w-30"><Search className="hidden sm:block" aria-hidden /> Search</Button>
            </form>
          </DiscoverySearchPanel>
        </div>

        <div className="space-y-2">
          <p className="text-label text-muted-foreground">{supplierPage.listings.length
            ? "Supplier listings are shown separately from sample listings. Online booking is unavailable."
            : "Catalogue preview. Listings show example prices and terms. Live availability and booking are unavailable."}</p>
          {query && (
            <p className="wrap-anywhere text-label">
              Showing matches for <strong>“{query}”</strong>.{" "}
              <Link href={href} className="focus-ring inline-flex min-h-touch items-center rounded-sm font-medium text-link underline">Clear search</Link>
            </p>
          )}
          {inventory.length > 0 && (
            <DiscoveryShortcuts title={`Categories in ${label}`} items={inventory.map(({ category, href }) => ({
              label: category.name, href, icon: <CategoryIllustration id={category.id} />,
            }))} />
          )}
        </div>

        {supplierPage.enabled && (supplierPage.listings.length > 0 || supplierPage.next || supplierPage.unavailable || raw.supplierAfter) && (
          <Section aria-labelledby="destination-suppliers" className="space-y-3">
            <SectionHeading id="destination-suppliers" title="Supplier listings" compact />
            {supplierPage.listings.length > 0 && <ResultsGrid>{supplierPage.listings.map(listing => isPublishedSupplierTour(listing)
              ? <SupplierTourCard key={listing.id} tour={listing} /> : <SupplierListingCard key={listing.id} listing={listing} />)}</ResultsGrid>}
            <SupplierCataloguePages path={href} query={raw} next={supplierPage.next} unavailable={supplierPage.unavailable} />
          </Section>
        )}
        {collections.length ? (
          <div className="space-y-3">
            {supplierPage.listings.length > 0 && <p className="text-label font-semibold text-muted-foreground">Sample listings</p>}
            <div className={sparse ? "destination-sparse grid max-w-3xl gap-5 sm:grid-cols-2" : "space-y-section"}>
              {collections.map(({ id: groupId, title, listings }) => (
              <DestinationCollection key={groupId} id={groupId} title={title}
                listings={listings} destinationId={id} sparse={sparse} />
              ))}
            </div>
          </div>
        ) : (!supplierPage.listings.length && !supplierPage.next && !supplierPage.unavailable && (
          <EmptyState heading="h2" title={query ? "No matching examples" : "No catalogue examples yet"}
            description={query ? "Try a different search or clear it to see this destination’s examples." : "Explore nearby destinations or plan a custom trip."} />
        ))}

        {nearby.length > 0 && (
          <HorizontalCarousel title="Nearby destinations" size="discovery-places">
            {nearby.map(({ id }) => <PlaceCard key={id} id={id} media={destinationPhotos[id].media} landscape />)}
          </HorizontalCarousel>
        )}
        <Section aria-labelledby="destination-quote" className="space-y-2.5 sm:space-y-3">
          <SectionHeading id="destination-quote" title="Custom travel quotations" compact />
          <OfferBanner title={`Planning a group trip to ${label}?`}
            description="See the status of custom trip requests for group travel and multi-stop itineraries."
            href={marketplaceLinks.quotations.href} actionLabel={marketplaceLinks.quotations.label} />
        </Section>
        <details className="border-t pt-2 text-label text-muted-foreground">
          <summary className="focus-ring w-fit cursor-pointer rounded-sm py-3 font-medium text-link">Destination photo credits</summary>
          <p>Photos resized and converted to WebP. Listing photo credits appear on the product pages.</p>
          <ul className="mt-2 space-y-2">
            {credits.map(({ title, author, url, license, licenseUrl }) => (
              <li key={url}><a href={url} className="text-link underline">{title}</a> by {author},{" "}
                <a href={licenseUrl} className="text-link underline">{license}</a>.</li>
            ))}
          </ul>
        </details>
      </Container>
    </div>
  );
}
