import type { CategoryContent } from "@/features/editorial/contract";
import { supplierSearchDestinations } from "@/features/listings/supplier-listing-search";
import type { PublishedCategoryListing } from "@/server/listings/public-supplier-listings";
import Link from "next/link";
import { ResultsGrid, ResultsPage } from "@/components/search/results-layout";
import { Building2, Clock3, Flower2, Hand, Leaf, Sparkles, Sun, Waves, type LucideIcon } from "lucide-react";
import { HorizontalCarousel } from "@/components/layout/horizontal-carousel";
import { Container, Section, SectionHeading } from "@/components/layout/layout";
import { PlaceCard } from "@/components/marketplace/discovery-cards";
import { DiscoveryHero, DiscoveryProducts, DiscoverySearchPanel, DiscoveryShortcuts } from "@/components/marketplace/discovery-layout";
import { CatalogueDiscoveryCard } from "../discovery-listing-card";
import { MarketplaceResultCard, PriceDisplay } from "@/components/marketplace/listing-cards";
import { EmptyState } from "@/components/states/states";
import { Button } from "@/components/ui/button";
import type { LeisureCategory } from "@/config/categories";
import { leisurePhotoCredits } from "@/data/fixtures/leisure/catalogue";
import { LeisureResultsControls } from "./results-controls";
import { LeisureSearchEditor, LeisureSearchForm } from "./search-form";
import {
  dayPeriods, exampleTotal, findLeisureExamples, leisureFilterGroups, leisureHref, parseLeisureSearch,
  type LeisureSearchParams,
} from "./search";
import { listingHref } from "@/server/listings/catalogue";
import { findLeisureListing } from "@/server/listings/leisure";
import { formatNpr } from "@/lib/money";
import { leisurePreferenceHref, leisureSearchPreference } from "./selection";
import type { LeisureContent, LeisureExample, LeisureIcon } from "./types";

const icons: Record<LeisureIcon, LucideIcon> = {
  waves: Waves, sun: Sun, building: Building2, clock: Clock3, hand: Hand, leaf: Leaf, flower: Flower2, sparkles: Sparkles,
};
const dateLabel = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Asia/Kathmandu" });

interface LeisurePageProps {
  editorial?: CategoryContent;
  supplierListings?: React.ReactNode;
  publishedListings?: readonly PublishedCategoryListing[];
  category: LeisureCategory;
  content: LeisureContent;
}

function locationName(content: LeisureContent, id: string) {
  return content.destinations.find(({ id: placeId }) => placeId === id)?.label;
}

function exampleAccess(example: LeisureExample) {
  return example.kind === "wellness" ? `${example.duration} minutes` : example.access === "day-pass" ? "Day pass" : "Timed entry";
}

export function LeisurePhotoCredits({ content }: { content: LeisureContent }) {
  return (
    <details className="border-t pt-2 text-label text-muted-foreground">
      <summary className="w-fit cursor-pointer rounded-sm py-3 font-medium text-link">Photo credits</summary>
      <p className="mt-2">Illustrative photos resized, converted to WebP and cropped in the layout.</p>
      <ul className="mt-2 space-y-2">
        {leisurePhotoCredits.filter(({ title }) => content.photoCredits.includes(title)).map(({ title, author, url, license, licenseUrl }) => (
          <li key={url}><a href={url} className="text-link underline">{title}</a> by {author},{" "}
            <a href={licenseUrl} className="text-link underline">{license}</a>.</li>
        ))}
      </ul>
    </details>
  );
}

const previewCopy = {
  pool: "Example adult admission prices. Pool photos are illustrative.",
  wellness: "Example prices per participant for one session. Photos are illustrative.",
};

export function LeisureLanding({ editorial, supplierListings, publishedListings, category, content }: LeisurePageProps) {
  const path = category.searchRoute;
  const pool = category.id === "swimming-pools";
  const featured = pool ? [...content.examples.filter(({ id }) => id !== "kathmandu-family"),
    ...content.examples.filter(({ id }) => id === "kathmandu-family")] : content.examples;

  return (
    <div data-discovery={pool ? "pool" : "wellness"}>
      <DiscoveryHero title={editorial?.heading ?? category.name} description={editorial?.description ?? content.description} media={content.hero}
        crop={pool ? "object-[center_52%]" : "object-[center_45%]"} />
      <DiscoverySearchPanel>
        <LeisureSearchForm path={path} label={`Search ${category.name}`} keywordLabel={content.keywordLabel}
          placeholder={content.placeholder} destinations={supplierSearchDestinations(content.destinations, publishedListings)} pool={pool} className="discovery-query" />
      </DiscoverySearchPanel>
      <Container className="space-y-section pt-5 pb-section sm:pt-7">
        {supplierListings}
        <div className="flex flex-col gap-2 lg:flex-row lg:items-end lg:gap-x-6">
          <DiscoveryShortcuts id="service-formats" title={content.browseHeading} items={content.formats.map(({ id, label, icon }) => {
            const Icon = icons[icon];
            return { label, icon: <Icon />, href: leisureHref(path, { filters: [id] }) };
          })} />
          {!pool && <DiscoveryShortcuts id="service-duration" title="Browse by duration" items={content.facet.options.map(({ id, label }) => ({
            label, href: leisureHref(path, { filters: [id] }),
          }))} />}
        </div>
        <DiscoveryProducts title={content.featuredHeading} description={pool ? previewCopy.pool : previewCopy.wellness} href={path}>
          {featured.map(({ id }) => {
            const listing = findLeisureListing(category.id, id);
            return <CatalogueDiscoveryCard key={listing.id} listing={listing} />;
          })}
        </DiscoveryProducts>
        <HorizontalCarousel title={content.destinationHeading} size="discovery-places">
          {content.destinations.map(({ id, region, media }) => <PlaceCard key={id} id={id} description={region} media={media} landscape />)}
        </HorizontalCarousel>
        <Section aria-labelledby="service-planning">
          <SectionHeading id="service-planning" title={pool ? "Before you swim" : "Before your session"} />
          <p className="rounded-lg bg-muted p-4 text-label text-muted-foreground">{content.planning}</p>
        </Section>
        <LeisurePhotoCredits content={content} />
      </Container>
    </div>
  );
}

export function LeisureResults({ supplierListings, publishedListings, category, content, searchParams }: LeisurePageProps & { searchParams: LeisureSearchParams }) {
  const pool = category.id === "swimming-pools";
  const { criteria, error, exampleId } = parseLeisureSearch(searchParams, content, pool);
  const matches = error ? [] : findLeisureExamples(content, criteria);
  const preview = matches.find(({ id }) => id === exampleId);
  const path = category.searchRoute;
  const totalGuests = criteria.adults + criteria.children;
  const summary = [
    locationName(content, criteria.destination) ?? "Any destination",
    criteria.date ? dateLabel.format(new Date(`${criteria.date}T00:00:00Z`)) : undefined,
    dayPeriods.find(({ id }) => id === criteria.period)?.label,
    pool ? `${criteria.adults} ${criteria.adults === 1 ? "adult" : "adults"}` : `${criteria.adults} ${criteria.adults === 1 ? "guest" : "guests"}`,
    criteria.children ? `${criteria.children} ${criteria.children === 1 ? "child" : "children"}` : undefined,
  ].filter(Boolean).join(" · ");

  return (
    <ResultsPage supplierListings={supplierListings} title={`${category.name} search`} category={category}
      disclosure={pool ? previewCopy.pool : "Example prices per participant. The supplier confirms appointment times."}
      search={<LeisureSearchEditor path={path} label={`Search ${category.name}`}
        keywordLabel={content.keywordLabel} placeholder={content.placeholder} destinations={supplierSearchDestinations(content.destinations, publishedListings)}
        pool={pool} initial={criteria} summary={summary} />}>
      <Section id="results" aria-labelledby="service-matches" className="scroll-mt-4">
        <h2 id="service-matches" className="sr-only">Search results</h2>
        <LeisureResultsControls path={path} criteria={criteria} groups={leisureFilterGroups(content)} count={matches.length}>
          {matches.length ? (
            <ResultsGrid>
              {matches.map((example) => {
                const listing = findLeisureListing(category.id, example.id);
                const windows = dayPeriods.filter(({ id }) => example.periods.includes(id)).map(({ label }) => label).join(", ");
                const details = example.kind === "pool"
                  ? `${listing.package.label} · ${windows}`
                  : `${example.duration} minutes · Example windows: ${windows}`;
                return <MarketplaceResultCard key={listing.id} title={example.title} media={example.media}
                  kind={listing.classification.label} location={`${example.area} · ${listing.destination.label}`} details={details}
                  price={{ amountMinor: example.amountMinor }} unit={example.kind === "pool" ? "adult admission" : "participant"}
                  estimate={totalGuests > 1 && (
                    <p className="text-meta text-muted-foreground">
                      {example.kind === "pool" && criteria.children > 0 && example.childAmountMinor !== undefined && (
                        <span className="block">{formatNpr(example.childAmountMinor)} per child admission</span>
                      )}
                      <strong className="text-foreground tabular-nums">{formatNpr(exampleTotal(example, criteria))}</strong>
                      {` estimated total for ${totalGuests} guests`}
                    </p>
                  )}
                  href={leisurePreferenceHref(listingHref(listing), leisureSearchPreference(criteria))} />;
              })}
            </ResultsGrid>
          ) : (
            <EmptyState title={pool ? "No matching pool examples" : "No matching wellness examples"}
              description={error || (pool && criteria.children > 0
                ? "No pass matches these criteria with a child rate. Try another location or visit window."
                : "Try changing the time, guest count, destination or filters.")}
              action={<Button asChild variant="outline"><Link href={path}>Clear search</Link></Button>} />
          )}
        </LeisureResultsControls>
      </Section>
      {preview && (
        <Section id="service-example" aria-labelledby="service-example-title" className="scroll-mt-4 space-y-3 rounded-xl border bg-card p-4">
          <SectionHeading id="service-example-title" title={preview.title}
            description={preview.kind === "pool" ? "Example pool admission" : "Example wellness session"}
            action={<Button asChild size="sm" variant="outline"><Link href={`${leisureHref(path, criteria)}#results`}>Close preview</Link></Button>} />
          <div className="space-y-2">
            <p className="text-body">{exampleAccess(preview)} · {preview.periods.map((period) => dayPeriods.find(({ id }) => id === period)?.label).join(", ")}</p>
            {preview.kind === "wellness" && <p className="text-label">{preview.inclusions}</p>}
            <p className="text-label text-muted-foreground">{preview.terms}</p>
            {preview.kind === "pool" ? (
              <dl className="flex flex-wrap gap-5 text-label">
                <div><dt>Adult admission</dt><dd><PriceDisplay amountMinor={preview.amountMinor} unit="ticket" /></dd></div>
                {preview.childAmountMinor !== undefined && (
                  <div><dt>Child admission</dt><dd><PriceDisplay amountMinor={preview.childAmountMinor} unit="ticket" /></dd></div>
                )}
              </dl>
            ) : <PriceDisplay amountMinor={preview.amountMinor} unit="guest" />}
            <Button asChild size="sm"><Link href={leisurePreferenceHref(listingHref(findLeisureListing(category.id, preview.id)), leisureSearchPreference(criteria))}>View full details</Link></Button>
            {totalGuests > 1 && <p className="text-label">
              <strong className="tabular-nums">{formatNpr(exampleTotal(preview, criteria))}</strong>
              {` example total for ${totalGuests} guests.`}
            </p>}
          </div>
        </Section>
      )}

      <LeisurePhotoCredits content={content} />
    </ResultsPage>
  );
}
