import Image from "next/image";
import Link from "next/link";
import { Building2, Clock3, Flower2, Hand, Leaf, Sparkles, Sun, Waves, type LucideIcon } from "lucide-react";
import { HorizontalCarousel } from "@/components/layout/horizontal-carousel";
import { Breadcrumb, Container, ResponsiveGrid, Section, SectionHeading } from "@/components/layout/layout";
import { CategoryCard, PlaceCard } from "@/components/marketplace/discovery-cards";
import { PriceDisplay } from "@/components/marketplace/listing-cards";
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
import { LeisureCard } from "./cards";
import { leisurePreferenceHref, leisureSearchPreference } from "./selection";
import type { LeisureContent, LeisureExample, LeisureIcon } from "./types";

const icons: Record<LeisureIcon, LucideIcon> = {
  waves: Waves, sun: Sun, building: Building2, clock: Clock3, hand: Hand, leaf: Leaf, flower: Flower2, sparkles: Sparkles,
};
const dateLabel = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Asia/Kathmandu" });

interface LeisurePageProps {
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

export function LeisureLanding({ category, content }: LeisurePageProps) {
  const path = category.searchRoute;
  const pool = category.id === "swimming-pools";

  return (
    <>
      <section aria-labelledby="service-title" className="relative isolate bg-foreground text-white">
        <Image src={content.hero.src} alt="" fill sizes="100vw" preload className="object-cover object-center" />
        <div aria-hidden className="absolute inset-0 bg-black/55" />
        <Container className="relative flex min-h-46 items-center py-6 sm:min-h-64 sm:py-8">
          <div className="max-w-xl space-y-2">
            <h1 id="service-title" className="text-title font-bold tracking-tight">{category.name}</h1>
            <p className="text-body">{content.description}</p>
          </div>
        </Container>
      </section>

      <Container className="space-y-7 pt-4 pb-section sm:space-y-10 sm:pt-5">
        <LeisureSearchForm path={path} label={`Search ${category.name}`} keywordLabel={content.keywordLabel}
          placeholder={content.placeholder} destinations={content.destinations} pool={pool} />
        <div className="space-y-6">
          <section aria-labelledby="service-formats" className="space-y-3">
            <SectionHeading id="service-formats" title={content.browseHeading} />
            <ul className="grid grid-cols-2 gap-2 min-[375px]:grid-cols-4 sm:gap-4 lg:max-w-160">
              {content.formats.map(({ id, label, icon }) => {
                const Icon = icons[icon];
                return (
                  <li key={id} className="min-w-0">
                    <CategoryCard className="h-full min-h-20 px-0.5 py-2 sm:px-2" title={label} icon={<Icon />}
                      href={leisureHref(path, { filters: [id] })} />
                  </li>
                );
              })}
            </ul>
            {!pool && (
              <ul aria-label="Browse by duration" className="flex flex-wrap gap-2">
                {content.facet.options.map(({ id, label }) => (
                  <li key={id}><Button asChild variant="outline" className="min-h-touch"><Link href={leisureHref(path, { filters: [id] })}>{label}</Link></Button></li>
                ))}
              </ul>
            )}
          </section>

          <Section aria-labelledby="service-ideas" className="space-y-3 sm:space-y-4">
            <div className="space-y-1">
              <SectionHeading id="service-ideas" title={content.featuredHeading}
                action={<Button asChild size="sm" variant="outline"><Link href={path}>Browse all</Link></Button>} />
              <p className="text-label text-muted-foreground">{pool ? previewCopy.pool : previewCopy.wellness}</p>
            </div>
            <ResponsiveGrid>
              {content.examples.map((example) => {
                const listing = findLeisureListing(category.id, example.id);
                return <LeisureCard key={listing.id} listing={listing} href={listingHref(listing)} />;
              })}
            </ResponsiveGrid>
          </Section>
        </div>

        <HorizontalCarousel title={content.destinationHeading} size="compact">
          {content.destinations.map(({ id, region, media }) => (
            <PlaceCard key={id} id={id} description={region} media={media} />
          ))}
        </HorizontalCarousel>

        <Section aria-labelledby="service-planning">
          <SectionHeading id="service-planning" title={pool ? "Before you swim" : "Before your session"} />
          <p className="rounded-xl border bg-muted p-4 text-label text-muted-foreground sm:p-6">{content.planning}</p>
        </Section>

        <LeisurePhotoCredits content={content} />
      </Container>
    </>
  );
}

export function LeisureResults({ category, content, searchParams }: LeisurePageProps & { searchParams: LeisureSearchParams }) {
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
    <Container className="space-y-4 py-4 sm:space-y-5 sm:py-5">
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: category.name, href: category.route }]} current="Search" />
      <section aria-labelledby="service-search-title" className="space-y-4">
        <div className="space-y-2">
          <h1 id="service-search-title" className="text-title font-bold tracking-tight">{category.name} search</h1>
          <p className="text-label text-muted-foreground">{pool ? previewCopy.pool : previewCopy.wellness} Dates are planning preferences.</p>
        </div>
        <LeisureSearchEditor path={path} label={`Search ${category.name}`}
          keywordLabel={content.keywordLabel} placeholder={content.placeholder} destinations={content.destinations}
          pool={pool} initial={criteria} summary={summary} />
      </section>

      <Section id="results" aria-labelledby="service-matches" className="scroll-mt-4">
        <h2 id="service-matches" className="sr-only">Search results</h2>
        <LeisureResultsControls path={path} criteria={criteria} groups={leisureFilterGroups(content)} count={matches.length}>
          {matches.length ? (
            <ResponsiveGrid variant="results" className="sm:grid-cols-2 lg:grid-cols-3">
              {matches.map((example) => {
                const listing = findLeisureListing(category.id, example.id);
                return <LeisureCard key={listing.id} listing={listing}
                  href={leisurePreferenceHref(listingHref(listing), leisureSearchPreference(criteria))} />;
              })}
            </ResponsiveGrid>
          ) : (
            <EmptyState title={pool ? "No matching pool examples" : "No matching wellness examples"}
              description={error || "Try changing the time, guest count, destination or filters."}
              action={<Button asChild variant="outline"><Link href={path}>Clear search</Link></Button>} />
          )}
        </LeisureResultsControls>
      </Section>
      {preview && (
        <Section id="service-example" aria-labelledby="service-example-title" className="scroll-mt-4 rounded-xl border bg-muted p-4 sm:p-6">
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
    </Container>
  );
}
