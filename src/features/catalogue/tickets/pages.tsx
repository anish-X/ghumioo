import Image from "next/image";
import Link from "next/link";
import {
  Building2, Disc3, GalleryVerticalEnd, Landmark, Mic, Mountain, Music, Palette, ShoppingBasket,
  Tent, Theater, Trees, Trophy, Utensils, type LucideIcon,
} from "lucide-react";
import { HorizontalCarousel } from "@/components/layout/horizontal-carousel";
import { Breadcrumb, Container, ResponsiveGrid, Section, SectionHeading } from "@/components/layout/layout";
import { CategoryCard, PlaceCard } from "@/components/marketplace/discovery-cards";
import { PriceDisplay, TicketCard } from "@/components/marketplace/listing-cards";
import { EmptyState } from "@/components/states/states";
import { Button } from "@/components/ui/button";
import type { TicketBatchCategory } from "@/config/categories";
import { ticketPhotoCredits } from "@/data/fixtures/tickets/catalogue";
import { TicketResultsControls } from "./results-controls";
import { TicketSearchForm } from "./search-form";
import { findTicketListings, parseTicketSearch, ticketFilterGroups, ticketSearchHref, type TicketSearchParams } from "./search";
import type { TicketContent, TicketIcon, TicketListing } from "./types";

const icons: Record<TicketIcon, LucideIcon> = {
  landmark: Landmark, gallery: GalleryVerticalEnd, trees: Trees, mountain: Mountain,
  disc: Disc3, music: Music, mic: Mic, roof: Building2, tent: Tent,
  basket: ShoppingBasket, food: Utensils, palette: Palette, theater: Theater, trophy: Trophy,
};

const ticketPrice = new Intl.NumberFormat("en-IN", {
  style: "currency", currency: "NPR", currencyDisplay: "code", maximumFractionDigits: 0,
});
const preferredDateLabel = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Asia/Kathmandu" });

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

function SampleTicket({ listing, content, href, compact }: { listing: TicketListing; content: TicketContent; href: string; compact?: boolean }) {
  const destination = content.destinations.find(({ id }) => id === listing.destination);
  const type = content.types.find(({ id }) => id === listing.type);

  return (
    <TicketCard title={listing.title} href={href} location={destination?.label ?? listing.venue}
      ticketType={type?.label} admission={listing.admission} media={listing.media} compact={compact}
      price={{ amountMinor: listing.amountMinor }} />
  );
}

function AttractionsLanding({ category, content }: TicketPageProps) {
  const path = category.searchRoute;
  const [featuredDestination] = content.destinations;
  const grid = "[--container-page:var(--attractions-content-width)] max-sm:[--page-gutter:1.25rem]";

  return (
    <div data-page="attractions-landing">
      <section data-slot="attractions-hero" aria-labelledby="attractions-title" className="relative isolate bg-foreground text-white">
        <Image src={content.hero.src} alt="" fill sizes="100vw" preload
          className="object-cover object-center" />
        <div aria-hidden className="absolute inset-0 bg-linear-to-t from-black/80 via-black/60 to-black/40 sm:bg-linear-to-r sm:from-black/80 sm:via-black/55 sm:to-black/10" />
        <Container className={`relative ${grid}`}>
          <TicketSearchForm path={path} label={`Search ${category.name}`} keywordLabel={content.keywordLabel}
            placeholder={content.placeholder} dateLabel={content.dateLabel} destinations={content.destinations}
            heroHeading={
              <div className="max-w-xl space-y-1">
                <h1 id="attractions-title" className="text-2xl leading-7 font-semibold sm:text-(length:--attractions-display-size) sm:leading-(--attractions-display-leading)">
                  {category.name}
                </h1>
                <p className="text-meta leading-5 sm:text-body sm:leading-6">{content.description}</p>
              </div>
            } />
        </Container>
      </section>

      <Container className={`space-y-7 pt-3 pb-section sm:space-y-8 sm:pt-9 ${grid}`}>
        <section aria-labelledby="attractions-subtypes">
          <h2 id="attractions-subtypes" className="sr-only">{content.browseHeading}</h2>
          <ul className="grid grid-cols-4 gap-2 sm:grid-cols-[repeat(4,var(--attractions-subtype-width))] sm:gap-5">
            {content.types.map(({ id, label, icon }) => {
              const Icon = icons[icon];
              return (
                <li key={id} className="min-w-0">
                  <CategoryCard variant="attraction-subtype" className="h-full" title={label} icon={<Icon />}
                    href={ticketSearchHref(path, { filters: [id] })} />
                </li>
              );
            })}
          </ul>
        </section>

        <HorizontalCarousel title={content.featuredHeading} size="attraction-discovery"
          description="Catalogue preview. Example admission and prices in NPR per ticket."
          action={<Button asChild size="sm" variant="outline" className="h-touch"><Link href={path}>Browse all</Link></Button>}>
          {featuredDestination && (
            <PlaceCard id={featuredDestination.id} media={featuredDestination.media} description={featuredDestination.region} compact />
          )}
          {content.listings.map((listing) => (
            <SampleTicket key={listing.id} listing={listing} content={content}
              href={ticketSearchHref(path, {}, listing.id)} compact />
          ))}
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

export function TicketLanding({ category, content }: TicketPageProps) {
  if (category.id === "attraction-tickets") return <AttractionsLanding category={category} content={content} />;
  const path = category.searchRoute;

  return (
    <>
      <section aria-labelledby="ticket-title" className="relative isolate bg-foreground text-white">
        <Image src={content.hero.src} alt="" fill sizes="100vw" preload className="object-cover" />
        <div aria-hidden className="absolute inset-0 bg-linear-to-t from-black/90 via-black/65 to-black/20 sm:bg-linear-to-r sm:from-black/85 sm:via-black/75 sm:to-black/20" />
        <Container className="relative flex flex-col justify-center gap-4 py-4 sm:min-h-85 sm:py-5">
          <div className="max-w-xl space-y-2">
            <h1 id="ticket-title" className="text-title font-bold tracking-tight">{category.name}</h1>
            <p className="text-body">{content.description}</p>
          </div>
          <TicketSearchForm path={path} label={`Search ${category.name}`} keywordLabel={content.keywordLabel}
            placeholder={content.placeholder} dateLabel={content.dateLabel} destinations={content.destinations}
            className="order-first sm:order-none" />
        </Container>
      </section>

      <Container className="space-y-section py-6 sm:py-8">
        <div className="space-y-6 sm:space-y-8">
          <section aria-labelledby="ticket-browse" className="space-y-3">
            <SectionHeading id="ticket-browse" title={content.browseHeading} />
            <ul className="grid grid-cols-2 gap-2 min-[375px]:grid-cols-4 sm:gap-4 lg:max-w-160">
              {content.types.map(({ id, label, icon }) => {
                const Icon = icons[icon];
                return (
                  <li key={id} className="min-w-0">
                    <CategoryCard className="h-full min-h-20 px-0.5 py-2 sm:px-2" title={label} icon={<Icon />}
                      href={ticketSearchHref(path, { filters: [id] })} />
                  </li>
                );
              })}
            </ul>
          </section>

          <Section aria-labelledby="ticket-ideas">
            <div className="space-y-1">
              <SectionHeading id="ticket-ideas" title={content.featuredHeading}
                action={<Button asChild size="sm" variant="outline"><Link href={path}>Browse all</Link></Button>} />
              <p className="text-label text-muted-foreground">Catalogue preview. Example admission and prices in NPR per ticket.</p>
            </div>
            <ResponsiveGrid>
              {content.listings.map((listing) => (
                <div key={listing.id} className="min-w-0 [&>article]:h-full">
                  <SampleTicket listing={listing} content={content} href={ticketSearchHref(path, {}, listing.id)} />
                </div>
              ))}
            </ResponsiveGrid>
          </Section>
        </div>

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
    </>
  );
}

export function TicketResults({ category, content, searchParams }: TicketPageProps & { searchParams: TicketSearchParams }) {
  const { criteria, invalidDate, unknownDestination, example } = parseTicketSearch(searchParams, content);
  const listings = invalidDate || unknownDestination ? [] : findTicketListings(content, criteria);
  const preview = listings.find(({ id }) => id === example);
  const path = category.searchRoute;
  const { q, destination, date, quantity } = criteria;

  return (
    <Container className="space-y-6 py-4 sm:space-y-8 sm:py-6">
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: category.name, href: category.route }]} current="Search" />
      <section aria-labelledby="ticket-search-title" className="space-y-4">
        <div className="space-y-2">
          <h1 id="ticket-search-title" className="text-title font-bold tracking-tight">{category.name} search</h1>
          <p className="text-label text-muted-foreground">Catalogue preview. Dates are planning preferences. Prices and entry terms are examples.</p>
        </div>
        <TicketSearchForm key={JSON.stringify([q, destination, date, quantity])} path={path}
          label={`Search ${category.name}`} keywordLabel={content.keywordLabel} placeholder={content.placeholder}
          dateLabel={content.dateLabel} destinations={content.destinations} initial={criteria} />
        {date && <p className="text-label text-muted-foreground">Preferred date {preferredDateLabel.format(new Date(`${date}T00:00:00Z`))}</p>}
      </section>

      {preview && (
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
              <strong className="tabular-nums">{ticketPrice.format(preview.amountMinor * quantity / 100)}</strong>
              {` estimated total for ${quantity} tickets, before fees.`}
            </p>}
          </div>
        </Section>
      )}

      <Section id="results" aria-labelledby="ticket-results-title" className="scroll-mt-4">
        <SectionHeading id="ticket-results-title" title="Search results" />
        <TicketResultsControls criteria={criteria} path={path} groups={ticketFilterGroups(content)} count={listings.length}>
          {listings.length > 0 ? (
            <ResponsiveGrid className="lg:grid-cols-3">
              {listings.map((listing) => (
                <div key={listing.id} className="min-w-0 [&>article]:h-full">
                  <SampleTicket listing={listing} content={content} href={ticketSearchHref(path, criteria, listing.id)} />
                </div>
              ))}
            </ResponsiveGrid>
          ) : (
            <EmptyState title="No matching ticket examples"
              description={invalidDate ? "Choose today or a future date." : unknownDestination
                ? "This destination is outside the preview catalogue."
                : "Try another keyword, destination or filter."}
              action={<Button asChild variant="outline"><Link href={path}>Clear search</Link></Button>} />
          )}
        </TicketResultsControls>
      </Section>
      <TicketCredits content={content} />
    </Container>
  );
}
