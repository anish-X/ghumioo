import type { CategoryContent } from "@/features/editorial/contract";
import { supplierSearchDestinations } from "@/features/listings/supplier-listing-search";
import type { PublishedCategoryListing } from "@/server/listings/public-supplier-listings";
import {
  Bike, Bird, CarFront, Compass, Footprints, House, Landmark, Mountain, Sailboat, Trees, Waves,
  type LucideIcon,
} from "lucide-react";
import { HorizontalCarousel } from "@/components/layout/horizontal-carousel";
import { Container, Section, SectionHeading } from "@/components/layout/layout";
import { PlaceCard } from "@/components/marketplace/discovery-cards";
import { DiscoveryHero, DiscoveryProducts, DiscoverySearchPanel, DiscoveryShortcuts } from "@/components/marketplace/discovery-layout";
import { SupplierTourCard } from "@/features/listings/supplier-tour-detail";
import { experienceListings } from "@/server/listings/catalogue";
import type { PublishedSupplierTour } from "@/server/listings/public-supplier-listings";
import { CatalogueDiscoveryCard } from "../discovery-listing-card";
import { ExperienceSearchForm } from "./search-form";
import { experienceSearchHref } from "./search";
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
  editorial?: CategoryContent;
  supplierListings?: React.ReactNode;
  publishedListings?: readonly PublishedCategoryListing[];
  supplierTours?: readonly PublishedSupplierTour[];
  category: ExperienceCategory;
  content: ExperienceCategoryContent;
  credits: readonly PhotoCredit[];
}

export function ExperienceLanding({ editorial, category, content, credits, supplierListings, publishedListings, supplierTours = [] }: ExperienceLandingProps) {
  const { name, searchRoute } = category;
  const { description, hero, activities } = content;
  const destinations = supplierSearchDestinations(content.destinations, [...supplierTours, ...publishedListings ?? []]);

  const listings = experienceListings.filter((listing) => listing.category.id === category.id);
  const collection = {
    "tours-experiences": { title: "Day trips", filter: "day-trip", activities: ["day-trip"] },
    adventure: { title: "Paddling and cycling", activities: ["paddle", "cycle"] },
    wildlife: { title: "Birdwatching and river outings", activities: ["birding", "canoe"] },
  }[category.id];
  const featured = listings.filter(({ source }) => !collection.activities.includes(source.activity)).slice(0, category.id === "wildlife" ? 2 : 4);
  const collectionListings = listings.filter(({ source }) => collection.activities.includes(source.activity));

  return (
    <div data-discovery="experience" data-page="experience-landing">
      <DiscoveryHero title={editorial?.heading ?? name} description={editorial?.description ?? description} media={hero} crop="object-[center_48%]" />
      <DiscoverySearchPanel>
        <ExperienceSearchForm searchRoute={searchRoute} label={`Search ${name}`}
          placeholder={content.keywordPlaceholder} destinations={destinations} parkSearch={category.id === "wildlife"} />
      </DiscoverySearchPanel>

      <Container className="space-y-section pt-5 pb-section sm:pt-7">
        {supplierListings}
        {supplierTours.length > 0 && <DiscoveryProducts title="Supplier tours" href={searchRoute}>
          {supplierTours.slice(0, 4).map(tour => <SupplierTourCard key={tour.id} tour={tour} />)}
        </DiscoveryProducts>}
        <HorizontalCarousel title={content.destinationHeading} size="discovery-places">
          {destinations.map(({ id, region, media }) => (
            <PlaceCard key={id} id={id} description={region} media={media} landscape />
          ))}
        </HorizontalCarousel>
        <DiscoveryProducts title={content.listingHeading} href={searchRoute}
          description="Catalogue preview. Example itineraries and prices in NPR per guest.">
          {featured.map((listing) => <CatalogueDiscoveryCard key={listing.id} listing={listing} />)}
        </DiscoveryProducts>
        <DiscoveryShortcuts id="activity-title" title={content.activityHeading} items={activities.map(({ id, label, icon }) => {
          const Icon = icons[icon];
          return { label, icon: <Icon />, href: experienceSearchHref(searchRoute, { filters: [id] }) };
        })} />
        <DiscoveryProducts title={collection.title}
          description={category.id === "tours-experiences" && supplierTours.length > 0 ? "Example itineraries and prices." : undefined}
          href={collection.filter ? experienceSearchHref(searchRoute, { filters: [collection.filter] }) : undefined}
          actionLabel="Browse day trips">
          {collectionListings.map((listing) => <CatalogueDiscoveryCard key={listing.id} listing={listing} />)}
        </DiscoveryProducts>

        <Section aria-labelledby="planning-title">
          <SectionHeading id="planning-title" title="Before you go" />
          <div className="space-y-2 rounded-lg bg-muted p-4">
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
    </div>
  );
}
