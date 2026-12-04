import Image from "next/image";
import Link from "next/link";
import {
  Building2, Disc3, GalleryVerticalEnd, Landmark, Mic, Mountain, Music, Palette, ShoppingBasket,
  Tent, Theater, Trees, Trophy, Utensils, type LucideIcon,
} from "lucide-react";
import { HorizontalCarousel } from "@/components/layout/horizontal-carousel";
import { Container, ResponsiveGrid, Section, SectionHeading } from "@/components/layout/layout";
import { CategoryCard, PlaceCard } from "@/components/marketplace/discovery-cards";
import { PriceDisplay, TicketCard, TicketResultCard } from "@/components/marketplace/listing-cards";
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

const icons: Record<TicketIcon, LucideIcon> = {
  landmark: Landmark, gallery: GalleryVerticalEnd, trees: Trees, mountain: Mountain,
  disc: Disc3, music: Music, mic: Mic, roof: Building2, tent: Tent,
  basket: ShoppingBasket, food: Utensils, palette: Palette, theater: Theater, trophy: Trophy,
};

interface TicketPageProps {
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

export function TicketLanding({ category, content }: TicketPageProps) {
  const path = category.searchRoute;
  const attraction = category.id === "attraction-tickets";
  const [featuredDestination] = content.destinations;
  const titleId = attraction ? "attractions-title" : "ticket-title";
  const subtypesId = attraction ? "attractions-subtypes" : "ticket-subtypes";
  const grid = attraction ? "[--container-page:var(--attractions-content-width)] max-sm:[--page-gutter:1.25rem]"
    : "[--container-page:72.5rem] max-sm:[--page-gutter:1.25rem]";
  const description = "Catalogue preview. Example admission and prices in NPR per ticket.";
  const browseAll = <Button asChild size="sm" variant="outline" className="h-touch"><Link href={path}>Browse all</Link></Button>;

  return (
    <div data-page={attraction ? "attractions-landing" : category.id}>
      <section data-slot={attraction ? "attractions-hero" : "ticket-hero"} aria-labelledby={titleId}
        className="relative isolate bg-foreground text-white">
        <Image src={content.hero.src} alt="" fill sizes="100vw" preload className="object-cover object-center" />
        <div aria-hidden className={attraction
          ? "absolute inset-0 bg-linear-to-t from-black/80 via-black/60 to-black/40 sm:bg-linear-to-r sm:from-black/80 sm:via-black/55 sm:to-black/10"
          : "absolute inset-0 bg-black/65"} />
        <Container className={`relative ${grid}`}>
          <TicketSearchForm path={path} label={`Search ${category.name}`} keywordLabel={content.keywordLabel}
            placeholder={content.placeholder} dateLabel={content.dateLabel} destinations={content.destinations}
            heroHeading={
              <div className="max-w-xl space-y-1">
                <h1 id={titleId} className={attraction
                  ? "text-2xl leading-7 font-semibold sm:text-(length:--attractions-display-size) sm:leading-(--attractions-display-leading)"
                  : "text-3xl leading-tight font-semibold sm:text-[2.75rem]"}>{category.name}</h1>
                <p className="text-meta leading-5 sm:text-body sm:leading-6">{content.description}</p>
              </div>
            } />
        </Container>
      </section>

      <Container className={`space-y-7 pt-3 pb-section sm:space-y-8 sm:pt-9 ${grid}`}>
        <div className={attraction ? undefined : "grid items-start gap-5 lg:grid-cols-[minmax(0,40rem)_minmax(0,1fr)] lg:gap-8"}>
          <section aria-labelledby={subtypesId} className={attraction ? undefined : "space-y-3"}>
            {attraction ? <h2 id={subtypesId} className="sr-only">{content.browseHeading}</h2>
              : <SectionHeading id={subtypesId} title={content.browseHeading} />}
            <ul className={attraction
              ? "grid grid-cols-4 gap-2 sm:grid-cols-[repeat(4,var(--attractions-subtype-width))] sm:gap-5"
              : "grid grid-cols-2 gap-2 min-[375px]:grid-cols-4 sm:max-w-[40rem] sm:gap-4"}>
              {content.types.map(({ id, label, icon }) => {
                const Icon = icons[icon];
                return (
                  <li key={id} className="min-w-0">
                    <CategoryCard variant={attraction ? "attraction-subtype" : undefined}
                      className={attraction ? "h-full" : "h-full min-h-16 gap-1 px-0.5 py-2 min-[375px]:min-h-20 min-[375px]:gap-2 sm:px-2"} title={label} icon={<Icon />}
                      href={ticketSearchHref(path, { filters: [id] })} />
                  </li>
                );
              })}
            </ul>
          </section>
          {content.collectionHeading && (
            <Section aria-labelledby="ticket-collection">
              <SectionHeading id="ticket-collection" title={content.collectionHeading} />
              <ul className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                {content.facet.options.map(({ id, label }) => (
                  <li key={id}>
                    <Button asChild variant="outline" className="min-h-touch w-full px-2 text-label whitespace-normal sm:w-auto sm:px-4">
                      <Link href={ticketSearchHref(path, { filters: [id] })}>{label}</Link>
                    </Button>
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </div>

        {attraction ? (
          <HorizontalCarousel title={content.featuredHeading} size="attraction-discovery" description={description} action={browseAll}>
            {featuredDestination && (
              <PlaceCard id={featuredDestination.id} media={featuredDestination.media} description={featuredDestination.region} compact />
            )}
            {content.listings.map((listing) => {
              const detail = findListingBySource(category.id, listing.id);
              return <SampleTicket key={listing.id} listing={listing} content={content}
                href={detail ? listingHref(detail) : ticketSearchHref(path, {}, listing.id)} />;
            })}
          </HorizontalCarousel>
        ) : (
          <Section aria-labelledby="ticket-ideas">
            <SectionHeading id="ticket-ideas" title={content.featuredHeading} description={description} action={browseAll} compact />
            <ResponsiveGrid variant="results" className="gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {content.listings.map((listing) => {
                const detail = findListingBySource(category.id, listing.id);
                return <TicketResultCard key={listing.id} title={listing.title} media={listing.media}
                  href={detail ? listingHref(detail) : ticketSearchHref(path, {}, listing.id)}
                  location={listing.venue} ticketType={content.types.find(({ id }) => id === listing.type)?.label ?? category.name}
                  admission={listing.admission} tier={listing.tier} price={{ amountMinor: listing.amountMinor }} />;
              })}
            </ResponsiveGrid>
          </Section>
        )}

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

export function TicketResults({ category, content, searchParams }: TicketPageProps & { searchParams: TicketSearchParams }) {
  const { criteria, invalidDate, unknownDestination, example } = parseTicketSearch(searchParams, content);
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
    <Section id="ticket-example" aria-labelledby="ticket-example-title" className="scroll-mt-4 rounded-xl border bg-muted p-4 sm:p-6">
      <SectionHeading id="ticket-example-title" title={preview.title} description="Example admission"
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

  return <TicketResultsView category={category} content={content} criteria={criteria} listings={listings}
    emptyDescription={emptyDescription} preview={ticketPreview} credits={<TicketCredits content={content} />} />;
}
