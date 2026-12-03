import Image from "next/image";
import Link from "next/link";
import { Building2, Clock3, Flower2, Hand, Leaf, Sparkles, Sun, Waves, type LucideIcon } from "lucide-react";
import { HorizontalCarousel } from "@/components/layout/horizontal-carousel";
import { Breadcrumb, Container, ResponsiveGrid, Section, SectionHeading } from "@/components/layout/layout";
import { CategoryCard, PlaceCard } from "@/components/marketplace/discovery-cards";
import { ExperienceCard, PriceDisplay, TicketCard } from "@/components/marketplace/listing-cards";
import { EmptyState } from "@/components/states/states";
import { Button } from "@/components/ui/button";
import type { LeisureCategory } from "@/config/categories";
import { leisurePhotoCredits } from "@/data/fixtures/leisure/catalogue";
import { LeisureResultsControls } from "./results-controls";
import { LeisureSearchForm } from "./search-form";
import {
  dayPeriods, exampleTotal, findLeisureExamples, leisureFilterGroups, leisureHref, parseLeisureSearch,
  type LeisureSearchParams,
} from "./search";
import type { LeisureContent, LeisureExample, LeisureIcon } from "./types";

const icons: Record<LeisureIcon, LucideIcon> = {
  waves: Waves, sun: Sun, building: Building2, clock: Clock3, hand: Hand, leaf: Leaf, flower: Flower2, sparkles: Sparkles,
};
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "NPR", currencyDisplay: "code", minimumFractionDigits: 0, maximumFractionDigits: 2 });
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

function PhotoCredits({ content }: { content: LeisureContent }) {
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

function SampleService({ example, content, href }: { example: LeisureExample; content: LeisureContent; href: string }) {
  const service = content.formats.find(({ id }) => id === example.format)?.label;
  const props = {
    title: example.title, href, location: `${example.area} · ${locationName(content, example.destination) ?? example.destination}`,
    media: example.media, price: { amountMinor: example.amountMinor },
  };

  return example.kind === "pool" ? (
    <TicketCard {...props} ticketType={service} admission={`${exampleAccess(example)} · Adult rate`} />
  ) : (
    <ExperienceCard {...props} experienceType={service} duration={exampleAccess(example)} />
  );
}

const previewCopy = {
  pool: "Catalogue preview. Example adult prices in NPR per ticket.",
  wellness: "Catalogue preview. Example prices in NPR per guest for one session.",
};

export function LeisureLanding({ category, content }: LeisurePageProps) {
  const path = category.searchRoute;
  const pool = category.id === "swimming-pools";

  return (
    <>
      <section aria-labelledby="service-title" className="relative isolate bg-foreground text-white">
        <Image src={content.hero.src} alt="" fill sizes="100vw" preload className="object-cover" />
        <div aria-hidden className="absolute inset-0 bg-linear-to-t from-black/90 via-black/70 to-black/20 sm:bg-linear-to-r sm:from-black/85 sm:via-black/75 sm:to-black/20" />
        <Container className="relative flex flex-col justify-center gap-4 py-4 sm:min-h-85 sm:py-5">
          <div className="max-w-xl space-y-2">
            <h1 id="service-title" className="text-title font-bold tracking-tight">{category.name}</h1>
            <p className="text-body">{content.description}</p>
          </div>
          <LeisureSearchForm path={path} label={`Search ${category.name}`} keywordLabel={content.keywordLabel}
            placeholder={content.placeholder} destinations={content.destinations} pool={pool}
            className="order-first sm:order-none" />
        </Container>
      </section>

      <Container className="space-y-section py-6 sm:py-8">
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
          </section>

          <Section aria-labelledby="service-ideas" className="space-y-3 sm:space-y-4">
            <div className="space-y-1">
              <SectionHeading id="service-ideas" title={content.featuredHeading}
                action={<Button asChild size="sm" variant="outline"><Link href={path}>Browse all</Link></Button>} />
              <p className="text-label text-muted-foreground">{pool ? previewCopy.pool : previewCopy.wellness}</p>
            </div>
            <ResponsiveGrid>
              {content.examples.map((example) => (
                <div key={example.id} className="min-w-0 [&>article]:h-full">
                  <SampleService example={example} content={content} href={leisureHref(path, {}, example.id)} />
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

        <Section aria-labelledby="service-planning">
          <SectionHeading id="service-planning" title={pool ? "Before you swim" : "Before your session"} />
          <p className="rounded-xl border bg-muted p-4 text-label text-muted-foreground sm:p-6">{content.planning}</p>
        </Section>

        <PhotoCredits content={content} />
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
  const { filters, sort, ...formCriteria } = criteria;
  const totalGuests = criteria.adults + criteria.children;
  const summary = [
    locationName(content, criteria.destination),
    criteria.date ? dateLabel.format(new Date(`${criteria.date}T00:00:00Z`)) : undefined,
    dayPeriods.find(({ id }) => id === criteria.period)?.label,
    pool ? `${criteria.adults} ${criteria.adults === 1 ? "adult" : "adults"}` : `${criteria.adults} ${criteria.adults === 1 ? "guest" : "guests"}`,
    criteria.children ? `${criteria.children} ${criteria.children === 1 ? "child" : "children"}` : undefined,
  ].filter(Boolean).join(" · ");

  return (
    <Container className="space-y-6 py-4 sm:space-y-8 sm:py-6">
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: category.name, href: category.route }]} current="Search" />
      <section aria-labelledby="service-search-title" className="space-y-4">
        <div className="space-y-2">
          <h1 id="service-search-title" className="text-title font-bold tracking-tight">{category.name} search</h1>
          <p className="text-label text-muted-foreground">{pool ? previewCopy.pool : previewCopy.wellness} Dates are planning preferences.</p>
        </div>
        <LeisureSearchForm key={JSON.stringify(formCriteria)} path={path} label={`Search ${category.name}`}
          keywordLabel={content.keywordLabel} placeholder={content.placeholder} destinations={content.destinations}
          pool={pool} initial={{ ...formCriteria, filters, sort }} />
        <p className="text-label text-muted-foreground">{summary}</p>
      </section>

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
            {totalGuests > 1 && <p className="text-label">
              <strong className="tabular-nums">{money.format(exampleTotal(preview, criteria) / 100)}</strong>
              {` estimated for ${totalGuests} guests, before fees.`}
            </p>}
          </div>
        </Section>
      )}

      <Section id="results" aria-labelledby="service-matches" className="scroll-mt-4">
        <SectionHeading id="service-matches" title="Search results" />
        <LeisureResultsControls path={path} criteria={criteria} groups={leisureFilterGroups(content)} count={matches.length}>
          {matches.length ? (
            <ResponsiveGrid className="lg:grid-cols-3">
              {matches.map((example) => (
                <div key={example.id} className="min-w-0 [&>article]:h-full">
                  <SampleService example={example} content={content} href={leisureHref(path, criteria, example.id)} />
                </div>
              ))}
            </ResponsiveGrid>
          ) : (
            <EmptyState title={pool ? "No matching pool examples" : "No matching wellness examples"}
              description={error || "Try changing the time, guest count, destination or filters."}
              action={<Button asChild variant="outline"><Link href={path}>Clear search</Link></Button>} />
          )}
        </LeisureResultsControls>
      </Section>
      <PhotoCredits content={content} />
    </Container>
  );
}
