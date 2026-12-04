import Link from "next/link";
import { MapPin } from "lucide-react";
import { Breadcrumb, Container, Section, SectionHeading } from "@/components/layout/layout";
import { destinationHref } from "@/config/destinations";
import { leisureFixtures } from "@/data/fixtures/leisure/catalogue";
import { CatalogueDiscoveryCard } from "@/features/catalogue/discovery-listing-card";
import { LeisurePhotoCredits } from "@/features/catalogue/leisure/pages";
import type { LeisurePreference } from "@/features/catalogue/leisure/selection";
import { listingHref } from "@/server/listings/catalogue";
import { leisureListings, type LeisureProduct } from "@/server/listings/leisure";
import { DetailOverview, RelatedProducts } from "./detail-layout";
import { ProductGallery } from "./product-gallery";
import { ProductHeading } from "./product-heading";
import { ProductSectionNav } from "./product-section-nav";
import { LeisureSelection } from "./leisure-selection";

export function LeisureDetail({ listing, initial, adjusted }: { listing: LeisureProduct; initial: LeisurePreference; adjusted: string }) {
  const { source, category, destination, description } = listing;
  const pool = source.kind === "pool";
  const imageCaption = source.format === "meditation" ? "Bhaktapur destination photo."
    : source.format === "yoga" ? "Illustrative yoga photo from Begnas."
      : pool ? "Illustrative pool photo."
        : "Illustrative treatment room in Laos.";
  const related = leisureListings.filter(({ id, category: itemCategory }) => id !== listing.id && itemCategory.id === category.id);
  const sections = [
    { id: "overview", label: "Overview" }, { id: "leisure-options", label: pool ? "Admission options" : "Treatment options" },
    { id: "leisure-terms", label: pool ? "Entry information" : "Session terms" },
    ...(related.length ? [{ id: "related", label: "Related" }] : []),
  ];

  return (
    <Container data-product-detail data-page="leisure-detail" data-compact-single-gallery className="space-y-4 pt-2 pb-section sm:space-y-5 sm:pt-4">
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: category.name, href: category.route }]} current={source.title} compact />
      <figure className="space-y-1.5">
        <ProductGallery title={source.title} photos={listing.gallery} />
        {listing.gallery.length > 0 && <figcaption className="text-meta text-muted-foreground">
          {imageCaption}
        </figcaption>}
      </figure>
      <LeisureSelection source={source} canonical={listingHref(listing)} initial={initial} adjusted={adjusted}
        intro={<>
          <ProductHeading title={source.title} location={
            <div className="flex flex-wrap items-center gap-x-3 text-label text-muted-foreground">
              <Link href={destinationHref(destination.id)} className="inline-flex min-h-touch items-center gap-1.5 font-medium text-link hover:underline">
                <MapPin className="size-4" aria-hidden /> {source.area}, {destination.label}
              </Link>
              <span>{listing.classification.label}{!pool && ` · ${source.duration} minutes`}</span>
            </div>
          } />
          <ProductSectionNav sections={sections} label={pool ? "Pool sections" : "Wellness sections"} />
          <DetailOverview title={pool ? "Pool overview" : "Service overview"}>
            <p className="max-w-prose text-body">{description}</p>
          </DetailOverview>
        </>}>
        <Section id="leisure-terms" tabIndex={-1} aria-labelledby="leisure-terms-title" className="scroll-mt-16 space-y-2 border-t pt-5 sm:space-y-2">
          <SectionHeading id="leisure-terms-title" title={pool ? "Entry and facilities" : "Before your session"} />
          <p className="max-w-prose text-label text-muted-foreground">{source.terms}</p>
          <p className="max-w-prose text-label text-muted-foreground">
            {pool ? "Exact venue, opening hours, entry rules and facility access require supplier confirmation."
              : "Exact venue, suitability requirements and appointment arrangements require supplier confirmation."}
          </p>
        </Section>
        {related.length > 0 && <RelatedProducts title={pool ? "More pool experiences" : "More wellness experiences"}>
          {related.map((item) => <CatalogueDiscoveryCard key={item.id} listing={item} />)}
        </RelatedProducts>}
        <LeisurePhotoCredits content={leisureFixtures[category.id]} />
      </LeisureSelection>
    </Container>
  );
}
