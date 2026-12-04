import Image from "next/image";
import Link from "next/link";
import {
  Bike, Bird, CarFront, Compass, Footprints, House, Landmark, Mountain, Sailboat, Trees, Waves,
  type LucideIcon,
} from "lucide-react";
import { HorizontalCarousel } from "@/components/layout/horizontal-carousel";
import { Container, ResponsiveGrid, Section, SectionHeading } from "@/components/layout/layout";
import { CategoryCard, PlaceCard } from "@/components/marketplace/discovery-cards";
import { Button } from "@/components/ui/button";
import { ExperienceSearchForm } from "./search-form";
import { experienceSearchHref } from "./search";
import { ExperienceListingCard } from "./listing-preview";
import type { ExperienceCategory, ExperienceCategoryContent, ExperienceIcon } from "./types";

const icons: Record<ExperienceIcon, LucideIcon> = {
  landmark: Landmark, walk: Footprints, compass: Compass, village: House,
  mountain: Mountain, waves: Waves, bike: Bike, car: CarFront, bird: Bird, trees: Trees, boat: Sailboat,
};

interface PhotoCredit {
  title: string;
  author: string;
  url: string;
  license: string;
  licenseUrl: string;
}

interface ExperienceLandingProps {
  category: ExperienceCategory;
  content: ExperienceCategoryContent;
  credits: readonly PhotoCredit[];
}

export function ExperienceLanding({ category, content, credits }: ExperienceLandingProps) {
  const { name, searchRoute } = category;
  const { description, hero, destinations, activities } = content;

  return (
    <>
      <section data-page="experience-landing" aria-labelledby="category-title" className="relative isolate bg-foreground text-white">
        <Image src={hero.src} alt="" fill sizes="100vw" preload className="object-cover" />
        <div className="absolute inset-0 bg-black/65 sm:bg-linear-to-r sm:from-black/75 sm:via-black/55 sm:to-black/20" aria-hidden />
        <Container className="relative flex flex-col justify-center gap-3 py-4 sm:min-h-70 sm:gap-5 sm:py-8">
          <div className="max-w-xl space-y-2">
            <h1 id="category-title" className="text-title font-bold tracking-tight">{name}</h1>
            <p className="text-body">{description}</p>
          </div>
          <ExperienceSearchForm
            searchRoute={searchRoute}
            label={`Search ${name}`}
            placeholder={content.keywordPlaceholder}
            destinations={destinations}
            parkSearch={category.id === "wildlife"}
            className="border-transparent"
          />
        </Container>
      </section>

      <Container className="space-y-section py-6 sm:pt-8 sm:pb-section">
        <div className="space-y-5 sm:space-y-6">
          <section aria-labelledby="activity-title" className="space-y-3 sm:space-y-4">
            <SectionHeading id="activity-title" title={content.activityHeading} />
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3 lg:max-w-160">
              {activities.map(({ id, label, icon }) => {
                const Icon = icons[icon];
                return (
                  <li key={id} className="min-w-0">
                    <CategoryCard
                      title={label} icon={<Icon />}
                      href={experienceSearchHref(searchRoute, { filters: [id] })}
                    className="h-full min-h-17 px-2 py-2 lg:min-h-17"
                    />
                  </li>
                );
              })}
            </ul>
          </section>

          <Section aria-labelledby="sample-title">
            <div className="space-y-1">
              <SectionHeading
                id="sample-title" title={content.listingHeading} compact
                action={<Button variant="outline" size="sm" asChild><Link href={searchRoute}>Browse all</Link></Button>}
              />
              <p className="text-label text-muted-foreground">Catalogue preview. Example itineraries and prices in NPR per guest.</p>
            </div>
            <ResponsiveGrid className="gap-3 sm:gap-4">
              {content.listings.slice(0, 4).map((listing) => (
                <div key={listing.id} className="min-w-0 [&>article]:h-full">
                  <ExperienceListingCard
                    listing={listing}
                    content={content}
                    categoryId={category.id}
                    previewHref={experienceSearchHref(searchRoute, {}, listing.id)}
                  />
                </div>
              ))}
            </ResponsiveGrid>
          </Section>
        </div>

        <HorizontalCarousel title={content.destinationHeading} size="compact">
          {destinations.map(({ id, region, media }) => (
            <PlaceCard key={id} id={id} description={region} media={media} />
          ))}
        </HorizontalCarousel>

        {category.id === "tours-experiences" && (
          <Section aria-labelledby="day-trips-title">
            <SectionHeading id="day-trips-title" title="Day trips"
              action={<Button variant="outline" size="sm" asChild>
                <Link href={experienceSearchHref(searchRoute, { filters: ["day-trip"] })}>Browse day trips</Link>
              </Button>} />
            <ResponsiveGrid className="gap-3 sm:gap-4">
              {content.listings.filter(({ activity }) => activity === "day-trip").map((listing) => (
                <ExperienceListingCard key={listing.id} listing={listing} content={content} categoryId={category.id}
                  previewHref={experienceSearchHref(searchRoute, {}, listing.id)} />
              ))}
            </ResponsiveGrid>
          </Section>
        )}

        <Section aria-labelledby="planning-title">
          <SectionHeading id="planning-title" title="Before you go" />
          <div className="space-y-2 rounded-xl border bg-muted p-4 sm:p-6">
            <h3 className="text-card-title font-title">{content.planning.title}</h3>
            <p className="max-w-prose text-label text-muted-foreground">{content.planning.description}</p>
          </div>
        </Section>

        <details className="border-t pt-3 text-label text-muted-foreground">
          <summary className="w-fit cursor-pointer rounded-sm py-3 font-medium text-link">Photo credits</summary>
          <p className="mt-2">Photos resized, converted to WebP and cropped in the layout.</p>
          <ul className="mt-2 space-y-2">
            {credits.map(({ title, author, url, license, licenseUrl }) => (
              <li key={url}>
                <a href={url} className="text-link underline">{title}</a> by {author},{" "}
                <a href={licenseUrl} className="text-link underline">{license}</a>.
              </li>
            ))}
          </ul>
        </details>
      </Container>
    </>
  );
}
