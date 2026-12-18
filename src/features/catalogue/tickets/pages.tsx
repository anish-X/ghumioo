import type { CategoryContent } from "@/features/editorial/contract";
import { supplierSearchDestinations } from "@/features/listings/supplier-listing-search";
import type { PublishedCategoryListing } from "@/server/listings/public-supplier-listings";
import Image from "next/image";
import Link from "next/link";
import {
  Building2, Disc3, GalleryVerticalEnd, Landmark, Mic, Mountain, Music, Palette, ShoppingBasket,
  Tent, Theater, Trees, Trophy, Utensils, type LucideIcon,
} from "lucide-react";
import { HorizontalCarousel } from "@/components/layout/horizontal-carousel";
import { Container, Section, SectionHeading } from "@/components/layout/layout";
import { CategoryCard, PlaceCard } from "@/components/marketplace/discovery-cards";
import { PriceDisplay, TicketCard } from "@/components/marketplace/listing-cards";
import { DiscoveryHero, DiscoveryProducts, DiscoverySearchPanel, DiscoveryShortcuts } from "@/components/marketplace/discovery-layout";
import { CatalogueDiscoveryCard } from "../discovery-listing-card";
import { ticketListings } from "@/server/listings/tickets";
import { Button } from "@/components/ui/button";
import type { TicketBatchCategory } from "@/config/categories";
import { ticketPhotoCredits } from "@/data/fixtures/tickets/catalogue";
import { formatNpr } from "@/lib/money";
import { findListingBySource, listingHref } from "@/server/listings/catalogue";
import { TicketResultsView } from "./results";
import { ticketPreferenceHref } from "./packages";
import { TicketSearchForm } from "./search-form";
import { findTicketListings, parseTicketSearch, ticketSearchHref, type TicketSearchParams } from "./search";
import type { TicketContent, TicketIcon, TicketListing } from "./types";

const attractionTypeColors: Record<string, string> = {
  heritage: "#b74a1a",
  museum: "#6b50bb",
  garden: "#08795f",
  viewpoint: "#2862ba",
};

const icons: Record<TicketIcon, LucideIcon> = {
  landmark: Landmark, gallery: GalleryVerticalEnd, trees: Trees, mountain: Mountain,
  disc: Disc3, music: Music, mic: Mic, roof: Building2, tent: Tent,
  basket: ShoppingBasket, food: Utensils, palette: Palette, theater: Theater, trophy: Trophy,
};

interface TicketPageProps {
  editorial?: CategoryContent;
  supplierListings?: React.ReactNode;
  publishedListings?: readonly PublishedCategoryListing[];
  category: TicketBatchCategory;
  content: TicketContent;
}

function TicketCredits({ content }: { content: TicketContent }) {
  const credits = ticketPhotoCredits.filter(({ title }) => content.photoCredits.includes(title));
  return (
    <details className="border-t pt-2 text-label text-muted-foreground">
      <summary className="w-fit cursor-pointer rounded-sm py-3 font-medium text-link">Photo credits</summary>
      <p className="mt-2">Illustrative photos resized, converted to WebP and cropped in the layout.</p>
      <ul className="mt-2 space-y-2">
        {credits.map(({ title, author, url, license, licenseUrl }) => (
          <li key={url}><a href={url} className="text-link underline">{title}</a> by {author},{" "}
            <a href={licenseUrl} className="text-link underline">{license}</a>.</li>
        ))}
      </ul>
    </details>
  );
}

function SampleTicket({ listing, content, href }: { listing: TicketListing; content: TicketContent; href: string }) {
  const destination = content.destinations.find(({ id }) => id === listing.destination);
  const type = content.types.find(({ id }) => id === listing.type);

  return (
    <TicketCard title={listing.title} href={href} location={destination?.label ?? listing.venue}
      ticketType={type?.label} admission={listing.admission} media={listing.media} compact
      price={{ amountMinor: listing.amountMinor }} />
  );
}

function EventTicketLanding({ editorial, supplierListings, publishedListings, category, content }: TicketPageProps) {
  const path = category.searchRoute;
  const examples = ticketListings.filter((listing) => listing.category.id === category.id);
  const featured = category.id === "club-tickets"
    ? [...examples.filter(({ source }) => source.facet === "late-night"), ...examples.filter(({ source }) => source.facet === "evening")]
    : examples;

  return (
    <div data-page={category.id} data-discovery="tickets">
      <DiscoveryHero title={editorial?.heading ?? category.name} description={editorial?.description ?? content.description} media={content.hero}
        crop={category.id === "club-tickets" ? "object-[center_52%]" : "object-[center_45%]"} />
      <DiscoverySearchPanel>
        <TicketSearchForm path={path} label={`Search ${category.name}`} keywordLabel={content.keywordLabel}
          placeholder={content.placeholder} destinations={supplierSearchDestinations(content.destinations, publishedListings)} className="discovery-query" />
      </DiscoverySearchPanel>
      <Container className="space-y-section pt-5 pb-section sm:pt-7">
        {supplierListings}
        <div className="flex flex-col gap-2 lg:flex-row lg:items-end lg:gap-x-6">
          <DiscoveryShortcuts id="ticket-subtypes" title={content.browseHeading} items={content.types.map(({ id, label, icon }) => {
            const Icon = icons[icon];
            return { label, icon: <Icon />, href: ticketSearchHref(path, { filters: [id] }) };
          })} />
          {content.collectionHeading && (
            <DiscoveryShortcuts id="ticket-collection" title={content.collectionHeading} items={content.facet.options.map(({ id, label }) => ({
              label, href: ticketSearchHref(path, { filters: [id] }),
            }))} />
          )}
        </div>
        <DiscoveryProducts title={content.featuredHeading} href={path}
          description="Catalogue preview. Example admission and prices in NPR per ticket. Photos are illustrative.">
          {featured.map((listing) => <CatalogueDiscoveryCard key={listing.id} listing={listing} />)}
        </DiscoveryProducts>
        <HorizontalCarousel title={content.destinationHeading} size="discovery-places">
          {content.destinations.map(({ id, region, media }) => <PlaceCard key={id} id={id} description={region} media={media} landscape />)}
        </HorizontalCarousel>
        <Section aria-labelledby="ticket-planning">
          <SectionHeading id="ticket-planning" title="Before you go" />
          <p className="rounded-lg bg-muted p-4 text-label text-muted-foreground">{content.planning}</p>
        </Section>
        <TicketCredits content={content} />
      </Container>
    </div>
  );
}

export function TicketLanding({ editorial, supplierListings, publishedListings, category, content }: TicketPageProps) {
  if (category.id !== "attraction-tickets") return <EventTicketLanding editorial={editorial} supplierListings={supplierListings} publishedListings={publishedListings} category={category} content={content} />;

  const path = category.searchRoute;
  const [featuredDestination] = content.destinations;
  const grid = "[--container-page:var(--attractions-content-width)] max-sm:[--page-gutter:1.25rem]";
  const browseAll = <Button asChild size="sm" variant="outline" className="h-touch"><Link href={path}>Browse all</Link></Button>;

  return (
    <div data-page="attractions-landing">
      <section data-slot="attractions-hero" aria-labelledby="attractions-title" className="relative isolate bg-foreground text-white">
        <Image src={content.hero.src} alt="" fill sizes="100vw" preload className="object-cover object-center" />
        <div aria-hidden className="attractions-hero-shade absolute inset-0" />
        <Container className={`relative ${grid}`}>
          <TicketSearchForm path={path} label={`Search ${category.name}`} keywordLabel={content.keywordLabel}
            placeholder={content.placeholder} dateLabel={content.dateLabel} destinations={supplierSearchDestinations(content.destinations, publishedListings)}
            heroHeading={
              <div className="max-w-xl space-y-1">
                <h1 id="attractions-title" className="text-2xl leading-7 font-semibold sm:text-(length:--attractions-display-size) sm:leading-(--attractions-display-leading) wrap-anywhere">{editorial?.heading ?? category.name}</h1>
                <p className="text-meta leading-5 sm:text-body sm:leading-6 wrap-anywhere">{editorial?.description ?? content.description}</p>
              </div>
            } />
        </Container>
      </section>

      <Container className={`space-y-7 pt-3 pb-section sm:space-y-8 sm:pt-9 ${grid}`}>
        {supplierListings}
        <div>
          <section aria-labelledby="attractions-subtypes">
            <h2 id="attractions-subtypes" className="mb-3 text-card-title font-semibold">{content.browseHeading}</h2>
            <ul className="grid grid-cols-4 gap-2 sm:grid-cols-[repeat(4,var(--attractions-subtype-width))] sm:gap-5">
              {content.types.map(({ id, label, icon }) => {
                const Icon = icons[icon];
                return (
                  <li key={id} className="min-w-0">
                    <CategoryCard variant="attraction-subtype" className="h-full" title={label}
                      icon={<Icon style={{ color: attractionTypeColors[id] }} strokeWidth={2} />}
                      href={ticketSearchHref(path, { filters: [id] })} />
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
        <HorizontalCarousel title={content.featuredHeading} size="attraction-discovery"
          description="Catalogue preview. Example admission and prices in NPR per ticket." action={browseAll}>
          {featuredDestination && (
            <PlaceCard id={featuredDestination.id} media={featuredDestination.media} description={featuredDestination.region} compact />
          )}
          {content.listings.map((listing) => {
            const detail = findListingBySource(category.id, listing.id);
            return <SampleTicket key={listing.id} listing={listing} content={content}
              href={detail ? listingHref(detail) : ticketSearchHref(path, {}, listing.id)} />;
          })}
        </HorizontalCarousel>
        <HorizontalCarousel title={content.destinationHeading} size="compact">
          {content.destinations.map(({ id, region, media }) => (
            <PlaceCard key={id} id={id} description={region} media={media} />
          ))}
        </HorizontalCarousel>
        <Section aria-labelledby="ticket-planning">
          <SectionHeading id="ticket-planning" title="Before you go" />
          <p className="rounded-xl border bg-muted p-4 text-label text-muted-foreground sm:p-6">{content.planning}</p>
        </Section>
        <TicketCredits content={content} />
      </Container>
    </div>
  );
}

export function TicketResults({ supplierListings, publishedListings, category, content, searchParams }: TicketPageProps & { searchParams: TicketSearchParams }) {
  const searchContent = { ...content, destinations: supplierSearchDestinations(content.destinations, publishedListings) };
  const { criteria, invalidDate, unknownDestination, example } = parseTicketSearch(searchParams, searchContent);
  const listings = invalidDate || unknownDestination ? [] : findTicketListings(content, criteria);
  const preview = example && !invalidDate && !unknownDestination
    ? findTicketListings(content, content.schedule ? { ...criteria, date: "" } : criteria).find(({ id }) => id === example)
    : undefined;
  const previewDetail = preview ? findListingBySource(category.id, preview.id) : undefined;
  const path = category.searchRoute;
  const { quantity } = criteria;

  let emptyDescription = "Try another keyword, destination or filter.";
  if (invalidDate) emptyDescription = "Choose today or a future date.";
  else if (unknownDestination) emptyDescription = "This destination is outside the preview catalogue.";
  else if (content.schedule && criteria.date) emptyDescription = "No examples have a published schedule for this date.";

  const ticketPreview = preview && (
    <Section id="ticket-example" aria-labelledby="ticket-example-title" className="scroll-mt-4 space-y-3 rounded-xl border bg-card p-4">
      <SectionHeading id="ticket-example-title" compact title={preview.title} description="Example admission"
        action={<Button asChild size="sm" variant="outline"><Link href={`${ticketSearchHref(path, criteria)}#results`}>Close preview</Link></Button>} />
      <div className="space-y-2">
        <dl className="flex flex-wrap gap-x-6 gap-y-2 text-label">
          <div><dt className="font-semibold">Venue area</dt><dd>{preview.venue}</dd></div>
          <div><dt className="font-semibold">Admission tier</dt><dd>{preview.tier}</dd></div>
          <div><dt className="font-semibold">Entry window</dt><dd>{preview.admission}</dd></div>
        </dl>
        <p className="text-label text-muted-foreground">{preview.terms}</p>
        <PriceDisplay amountMinor={preview.amountMinor} unit="ticket" />
        {quantity > 1 && <p className="text-label">
          <strong className="tabular-nums">{formatNpr(preview.amountMinor * quantity)}</strong>
          {` estimated total for ${quantity} tickets, before fees.`}
        </p>}
        {previewDetail && (
          <Button asChild size="sm" variant="outline">
            <Link href={ticketPreferenceHref(listingHref(previewDetail), content.schedule ? { quantity, date: "" } : criteria)}>View full details</Link>
          </Button>
        )}
      </div>
    </Section>
  );

  return <TicketResultsView supplierListings={supplierListings} category={category} content={searchContent} criteria={criteria} listings={listings}
    emptyDescription={emptyDescription} preview={ticketPreview} credits={<TicketCredits content={content} />} />;
}
