import Image from "next/image";
import Link from "next/link";
import { HorizontalCarousel } from "@/components/layout/horizontal-carousel";
import { Breadcrumb, Container, Section, SectionHeading } from "@/components/layout/layout";
import { DestinationCard } from "@/components/marketplace/discovery-cards";
import { PriceDisplay, VehicleCard } from "@/components/marketplace/listing-cards";
import { EmptyState } from "@/components/states/states";
import { Button } from "@/components/ui/button";
import type { MobilityCategory } from "@/config/categories";
import { marketplaceLinks } from "@/config/marketplace-navigation";
import { mobilityPhotoCredits } from "@/data/fixtures/mobility/catalogue";
import { MobilityResultsControls } from "./results-controls";
import { MobilitySearchForm } from "./search-form";
import { findMobilityListings, mobilityHref, parseMobilitySearch, rentalDays, type MobilityCriteria, type MobilitySearchParams } from "./search";
import type { MobilityContent, MobilityListing } from "./types";

interface MobilityPageProps {
  category: MobilityCategory;
  content: MobilityContent;
}

const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "NPR", currencyDisplay: "code", maximumFractionDigits: 0 });
const dateLabel = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Asia/Kathmandu" });

function placeLabel(content: MobilityContent, id: string) {
  return content.places.find((place) => place.id === id)?.label ?? id;
}

function vehicleRoute(listing: MobilityListing, content: MobilityContent, criteria?: MobilityCriteria) {
  let from = listing.origin;
  let to = listing.destination;
  if (to && listing.reversible && (criteria?.origin === to || criteria?.destination === from)) {
    [from, to] = [to, from];
  }
  if (!to && criteria?.destination === listing.alternateReturn) to = listing.alternateReturn;
  return to ? `${placeLabel(content, from)} to ${placeLabel(content, to)}` : placeLabel(content, from);
}

function PhotoCredits({ content }: { content: MobilityContent }) {
  return (
    <details className="border-t pt-2 text-label text-muted-foreground">
      <summary className="w-fit cursor-pointer rounded-sm py-3 font-medium text-link">Photo credits</summary>
      <p className="mt-2">Illustrative photos resized, converted to WebP and cropped in the layout.</p>
      <ul className="mt-2 space-y-2">
        {mobilityPhotoCredits.filter(({ title }) => content.photoCredits.includes(title)).map(({ title, author, url, license, licenseUrl }) => (
          <li key={url}><a href={url} className="text-link underline">{title}</a> by {author},{" "}
            <a href={licenseUrl} className="text-link underline">{license}</a>.</li>
        ))}
      </ul>
    </details>
  );
}

function SampleVehicle({ listing, content, href, rental, criteria }: {
  listing: MobilityListing; content: MobilityContent; href: string; rental: boolean; criteria?: MobilityCriteria;
}) {
  const vehicleGroup = content.filters.find(({ id }) => id === "vehicle" || id === "class");
  const vehicleType = vehicleGroup?.options.find(({ id }) => listing.filters.includes(id))?.label ?? "Vehicle";

  return (
    <VehicleCard title={listing.title} href={href} location={vehicleRoute(listing, content, criteria)}
      vehicleType={vehicleType} media={listing.media} seats={listing.seats} luggage={listing.bags}
      transmission={listing.transmission} price={{ amountMinor: listing.amountMinor }}
      pricing={rental ? "vehicle per day" : "trip"} />
  );
}

export function MobilityLanding({ category, content }: MobilityPageProps) {
  const path = category.searchRoute;
  const rental = category.template === "rental";
  const group = category.template === "group-transport";
  const shortcuts = content.filters[0]?.options ?? [];

  return (
    <>
      <section aria-labelledby="mobility-title" className="relative isolate bg-foreground text-white">
        <Image src={content.hero.src} alt="" fill sizes="100vw" preload className="object-cover" />
        <div aria-hidden className="absolute inset-0 bg-linear-to-r from-black/90 via-black/80 to-black/70 sm:to-black/25" />
        <Container className="relative flex min-h-44 flex-col justify-center gap-2 pt-5 pb-15 sm:min-h-58">
          <h1 id="mobility-title" className="text-title font-bold tracking-tight">{category.name}</h1>
          <p className="max-w-lg text-body">{content.description}</p>
        </Container>
      </section>

      <Container className="relative -mt-8 space-y-section pb-section">
        <MobilitySearchForm category={category} places={content.places} />
        <Section aria-labelledby="mobility-examples">
          <div className="space-y-1">
            <SectionHeading id="mobility-examples" title={content.featuredHeading} />
            <p className="text-label text-muted-foreground">
              Catalogue preview. Example prices in NPR {rental ? "per vehicle per day" : "per trip"}.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {shortcuts.map(({ id, label }) => (
              <Button key={id} asChild size="sm" variant="outline">
                <Link href={mobilityHref(path, { filters: [id] })}>{label}</Link>
              </Button>
            ))}
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            {content.listings.slice(0, 2).map((listing) => (
              <SampleVehicle key={listing.id} listing={listing} content={content} rental={rental} href={mobilityHref(path, {}, listing.id)} />
            ))}
          </div>
          <Button asChild variant="outline"><Link href={path}>Browse all examples</Link></Button>
        </Section>

        <HorizontalCarousel title={content.discoveryHeading} size="compact">
          {content.discovery.map(({ label, description, origin, destination, media }) => (
            <DestinationCard key={label} title={label} description={description} media={media}
              href={mobilityHref(path, { origin, destination })} />
          ))}
        </HorizontalCarousel>

        <Section aria-labelledby="mobility-planning">
          <SectionHeading id="mobility-planning" title={group ? "Planning a group charter?" : "Before you go"} />
          <div className="space-y-3 rounded-xl border bg-muted p-4 sm:p-6">
            <p className="text-label text-muted-foreground">{content.planning}</p>
            {group && <Button asChild variant="outline"><Link href={marketplaceLinks.quotations.href}>Explore custom trip quotes</Link></Button>}
          </div>
        </Section>
        <PhotoCredits content={content} />
      </Container>
    </>
  );
}

export function MobilityResults({ category, content, searchParams }: MobilityPageProps & { searchParams: MobilitySearchParams }) {
  const { criteria, error, example } = parseMobilitySearch(searchParams, category, content);
  const rental = category.template === "rental";
  const group = category.template === "group-transport";
  const path = category.searchRoute;
  const results = error ? [] : findMobilityListings(content, criteria, rental);
  const preview = results.find(({ id }) => id === example);
  const { filters, sort, ...formCriteria } = criteria;
  const days = rental && criteria.fromDate && criteria.toDate && !error ? rentalDays(criteria) : 0;

  return (
    <Container className="space-y-6 py-4 sm:space-y-8 sm:py-6">
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: category.name, href: category.route }]} current="Search" />
      <section aria-labelledby="mobility-results-title" className="space-y-4">
        <div className="space-y-2">
          <h1 id="mobility-results-title" className="text-title font-bold tracking-tight">{category.name} search</h1>
          <p className="text-label text-muted-foreground">Catalogue preview. Prices are examples in NPR {rental ? "per vehicle per day" : "per trip"}. Times are planning preferences.</p>
        </div>
        <MobilitySearchForm key={JSON.stringify(formCriteria)} category={category} places={content.places} initial={{ ...formCriteria, filters, sort }} />
        {criteria.fromDate && !error && <p className="text-label text-muted-foreground">
          Pickup preference {dateLabel.format(new Date(`${criteria.fromDate}T00:00:00Z`))} at {criteria.fromTime} Nepal time
          {days > 0 && ` · ${days} estimated rental ${days === 1 ? "day" : "days"}`}
        </p>}
      </section>

      {preview && (
        <Section id="vehicle-example" aria-labelledby="vehicle-example-title" className="scroll-mt-4 rounded-xl border bg-muted p-4 sm:p-6">
          <SectionHeading id="vehicle-example-title" title={preview.title} description="Example vehicle and terms"
            action={<Button asChild size="sm" variant="outline"><Link href={`${mobilityHref(path, criteria)}#results`}>Close preview</Link></Button>} />
          <div className="space-y-3">
            <p className="text-body">{vehicleRoute(preview, content, criteria)} · {preview.seats} seats</p>
            <p className="text-label text-muted-foreground">{preview.terms}</p>
            {rental && criteria.licence === "other" && (
              <p className="text-label text-muted-foreground">Ask the operator which foreign licence documents and translations they accept.</p>
            )}
            <PriceDisplay amountMinor={preview.amountMinor} unit={rental ? "vehicle per day" : "trip"} />
            {days > 0 && <p className="text-label">
              <strong className="tabular-nums">{currency.format(preview.amountMinor * days / 100)}</strong>
              {` estimated for ${days} ${days === 1 ? "day" : "days"} at the example daily rate, before fees and deposit.`}
            </p>}
            {group && <Button asChild variant="outline"><Link href={marketplaceLinks.quotations.href}>Explore custom trip quotes</Link></Button>}
          </div>
        </Section>
      )}

      <Section id="results" aria-labelledby="mobility-examples-title" className="scroll-mt-4">
        <SectionHeading id="mobility-examples-title" title="Search results" />
        <MobilityResultsControls path={path} criteria={criteria} groups={content.filters} count={results.length}>
          {results.length ? (
            <div className="grid gap-4">
              {results.map((listing) => (
                <SampleVehicle key={listing.id} listing={listing} content={content} rental={rental} criteria={criteria}
                  href={mobilityHref(path, criteria, listing.id)} />
              ))}
            </div>
          ) : (
            <EmptyState title="No matching vehicle examples" description={error || "Try a different route, capacity or vehicle filter."}
              action={<div className="flex flex-wrap justify-center gap-2">
                <Button asChild variant="outline"><Link href={path}>Clear search</Link></Button>
                {group && <Button asChild><Link href={marketplaceLinks.quotations.href}>Explore custom trip quotes</Link></Button>}
              </div>} />
          )}
        </MobilityResultsControls>
      </Section>
      <PhotoCredits content={content} />
    </Container>
  );
}
