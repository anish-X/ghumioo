import Link from "next/link";
import { MapPin } from "lucide-react";
import { Breadcrumb, Container, ResponsiveGrid, Section, SectionHeading } from "@/components/layout/layout";
import { destinationHref } from "@/config/destinations";
import { leisureFixtures } from "@/data/fixtures/leisure/catalogue";
import { LeisureCard } from "@/features/catalogue/leisure/cards";
import { LeisurePhotoCredits } from "@/features/catalogue/leisure/pages";
import type { LeisurePreference } from "@/features/catalogue/leisure/selection";
import { listingHref } from "@/server/listings/catalogue";
import { leisureListings, type LeisureProduct } from "@/server/listings/leisure";
import { ProductGallery } from "./product-gallery";
import { ProductHeading } from "./product-heading";
import { LeisureSelection } from "./leisure-selection";

export function LeisureDetail({ listing, initial, adjusted }: {
  listing: LeisureProduct; initial: LeisurePreference; adjusted: string;
}) {
  const { source, category, destination, description } = listing;
  const pool = source.kind === "pool";
  const related = leisureListings.filter(({ id, category: itemCategory }) => id !== listing.id && itemCategory.id === category.id);
  return (
    <Container data-page="leisure-detail" className="space-y-5 pt-4 pb-32 sm:space-y-7 lg:pb-section">
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: category.name, href: category.route }]} current={source.title} />
      <ProductHeading title={source.title} location={
        <Link href={destinationHref(destination.id)} className="inline-flex min-h-touch items-center gap-1.5 text-label font-medium text-link hover:underline">
          <MapPin className="size-4" aria-hidden /> {source.area}, {destination.label}
        </Link>
      } />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_19rem] lg:gap-6">
        <div className="min-w-0">
          <ProductGallery title={source.title} photos={listing.gallery} variant="experience" />
          <p className="mt-1 text-meta text-muted-foreground">
            {source.format === "meditation" ? "Destination photo of Bhaktapur. The session venue is unspecified." : "Illustrative photo. Confirm the venue with the supplier."}
          </p>
        </div>
        <Section aria-labelledby="leisure-overview" className="min-w-0 rounded-xl border p-4">
          <h2 id="leisure-overview" className="text-card-title font-title">{pool ? "Pool overview" : "Service overview"}</h2>
          <p className="text-label text-muted-foreground">{description}</p>
          <p className="text-label font-medium">{listing.classification.label} · {listing.package.label}</p>
        </Section>
      </div>
      <LeisureSelection source={source} canonical={listingHref(listing)} initial={initial} adjusted={adjusted} />
      <Section aria-labelledby="leisure-terms">
        <SectionHeading id="leisure-terms" title={pool ? "Entry and facilities" : "Before your session"} />
        <p className="max-w-prose text-label text-muted-foreground">{source.terms}</p>
        <p className="max-w-prose text-label text-muted-foreground">
          {pool ? "Exact venue, opening hours, entry rules and facility access require supplier confirmation."
            : "Exact venue, suitability requirements and appointment arrangements require supplier confirmation."}
        </p>
      </Section>
      <Section aria-labelledby="related-leisure">
        <SectionHeading id="related-leisure" title={pool ? "More pool experiences" : "More wellness experiences"} />
        <ResponsiveGrid className="lg:grid-cols-3">
          {related.map((item) => <LeisureCard key={item.id} listing={item} href={listingHref(item)} />)}
        </ResponsiveGrid>
      </Section>
      <LeisurePhotoCredits content={leisureFixtures[category.id]} />
    </Container>
  );
}
