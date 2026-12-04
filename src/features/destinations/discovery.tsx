import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Breadcrumb, Container, Section, SectionHeading } from "@/components/layout/layout";
import { HorizontalCarousel } from "@/components/layout/horizontal-carousel";
import { OfferBanner, PlaceCard } from "@/components/marketplace/discovery-cards";
import { EmptyState } from "@/components/states/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { destinationHref, destinations, type Destination, type DestinationId } from "@/config/destinations";
import { findListingBySource, listingHref } from "@/server/listings/catalogue";
import { marketplaceLinks, marketplaceQueryLimit } from "@/config/marketplace-navigation";
import { destinationPhotos, getDestinationPhotoCredits } from "@/data/fixtures/destinations/photos";
import { getDestinationInventory, type DestinationInventory } from "./inventory";
import { transportHref } from "@/features/catalogue/transport/search";

const groups = [
  { id: "things-to-do", title: "Things to do" },
  { id: "stays", title: "Hotels & Stays" },
  { id: "transport", title: "Transport & rentals" },
] as const;

function DestinationCollection({ id, title, entries, destinationId }: {
  id: string;
  title: string;
  entries: DestinationInventory[];
  destinationId: DestinationId;
}) {
  if (!entries.length) return null;
  return (
    <Section aria-labelledby={id}>
      <SectionHeading id={id} title={title} />
      <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {entries.map(({ category, examples, href }) => (
          <li key={category.id} className="min-w-0 rounded-lg border bg-card px-4 pb-4">
            <h3 className="text-card-title font-title">
              <Link href={href} className="inline-flex min-h-touch items-center gap-2 rounded-sm text-link hover:underline">
                Browse {category.name}<ArrowRight className="size-4 shrink-0" aria-hidden />
              </Link>
            </h3>
            <ul className="space-y-1 text-label text-muted-foreground">
              {examples.map(({ id, title }) => {
                const listing = findListingBySource(category.id, id);
                const direction = (listing?.family === "transport" || listing?.family === "charter") ? listing.routes.find(({ origin }) => origin.id === destinationId) : undefined;
                const detailHref = listing && (direction ? transportHref(listingHref(listing),
                  { origin: direction.origin.id, destination: direction.destination.id }) : listingHref(listing));
                return (
                  <li key={id}>
                    {detailHref ? (
                      <Link href={detailHref} className="inline-flex min-h-touch items-center rounded-sm text-link hover:underline">{title}</Link>
                    ) : title}
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function getNearbyDestinations(destination: Destination) {
  const parent = "parent" in destination ? destination.parent : undefined;
  const neighbors = destinations.filter((place) => place.id !== destination.id && (
    place.id === parent || ("parent" in place && place.parent === destination.id) || place.region === destination.region
  ));
  return neighbors.slice(0, 4);
}

export function DestinationDiscovery({ destination, query }: { destination: Destination; query: string }) {
  const { id, label, region } = destination;
  const href = destinationHref(id);
  const { media } = destinationPhotos[id];
  const inventory = getDestinationInventory(id, query);
  const nearby = getNearbyDestinations(destination);
  const credits = getDestinationPhotoCredits([id, ...nearby.map(({ id }) => id)]);

  return (
    <Container className="space-y-6 pt-2 pb-section sm:space-y-10 sm:pt-4">
      <Breadcrumb items={[{ label: "Home", href: "/" }]} current={label} />
      <section aria-labelledby="destination-title" className="grid overflow-hidden rounded-xl border bg-card md:grid-cols-2">
        <div className="relative order-first aspect-video bg-muted md:order-last md:aspect-auto md:min-h-64">
          <Image src={media.src} alt={media.alt} fill sizes="(min-width: 768px) 600px, 100vw" preload className="object-cover" />
        </div>
        <div className="flex flex-col justify-center gap-4 px-4 py-6 sm:p-8">
          <div className="space-y-2">
            <p className="text-label text-muted-foreground">{region}, Nepal</p>
            <h1 id="destination-title" className="text-title font-bold tracking-tight">{label}</h1>
          </div>
          <form action={href} role="search" aria-label={`Search in ${label}`} className="space-y-2">
            <label htmlFor="destination-query" className="field-label">Search in {label}</label>
            <div className="flex gap-2">
              <Input id="destination-query" name="q" type="search" defaultValue={query} maxLength={marketplaceQueryLimit}
                placeholder="Try a guided walk" className="min-w-0 flex-1" />
              <Button type="submit">Search</Button>
            </div>
          </form>
        </div>
      </section>
      <div className="space-y-3">
        <p className="text-label text-muted-foreground">Catalogue preview. Listings are examples. Live availability and booking are unavailable.</p>
        {query && (
          <p className="wrap-anywhere text-label">
            Showing matches for <strong>“{query}”</strong>.{" "}
            <Link href={href} className="font-medium text-link underline">Clear search</Link>
          </p>
        )}
        {inventory.length > 0 && (
          <nav aria-label={`Categories in ${label}`} className="flex flex-wrap gap-2">
            {inventory.map(({ category, href }) => (
              <Button key={category.id} asChild variant="outline" size="sm"><Link href={href}>{category.name}</Link></Button>
            ))}
          </nav>
        )}
      </div>

      {inventory.length === 0 ? (
        <EmptyState heading="h2" title={query ? "No matching examples" : "No catalogue examples yet"}
          description={query ? "Try a different search or clear it to see this destination’s examples." : "Explore nearby destinations or plan a custom trip."} />
      ) : groups.map((group) => (
        <DestinationCollection key={group.id} id={group.id} title={group.title} destinationId={id} entries={inventory.filter(({ category }) => (
          group.id === "things-to-do" ? category.group === "things-to-do" || category.group === "events" : category.group === group.id
        ))} />
      ))}

      {nearby.length > 0 && (
        <HorizontalCarousel title="Nearby destinations" size="compact">
          {nearby.map(({ id }) => <PlaceCard key={id} id={id} media={destinationPhotos[id].media} />)}
        </HorizontalCarousel>
      )}
      <Section aria-labelledby="destination-quote">
        <SectionHeading id="destination-quote" title="Custom travel quotations" />
        <OfferBanner title={`Planning a group trip to ${label}?`}
          description="See the status of custom trip requests for group travel and multi-stop itineraries."
          href={marketplaceLinks.quotations.href} actionLabel={marketplaceLinks.quotations.label} />
      </Section>
      <details className="border-t pt-2 text-label text-muted-foreground">
        <summary className="w-fit cursor-pointer rounded-sm py-3 font-medium text-link">Destination photo credits</summary>
        <p>Photos resized and converted to WebP. Marketplace images may be cropped.</p>
        <ul className="mt-2 space-y-2">
          {credits.map(({ title, author, url, license, licenseUrl }) => (
            <li key={url}><a href={url} className="text-link underline">{title}</a> by {author},{" "}
              <a href={licenseUrl} className="text-link underline">{license}</a>.</li>
          ))}
        </ul>
      </details>
    </Container>
  );
}
