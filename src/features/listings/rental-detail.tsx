import Link from "next/link";
import { ArrowLeft, MapPin } from "lucide-react";
import { Breadcrumb, Container } from "@/components/layout/layout";
import { Button } from "@/components/ui/button";
import { destinationHref } from "@/config/destinations";
import { CatalogueDiscoveryCard } from "@/features/catalogue/discovery-listing-card";
import { RentalSpecificationList } from "@/features/catalogue/rentals/cards";
import { RentalPhotoCredits } from "@/features/catalogue/rentals/pages";
import { RentalPlanner } from "@/features/catalogue/rentals/planner";
import { rentalHref, type RentalFacets } from "@/features/catalogue/rentals/search";
import type { RentalPreference } from "@/features/catalogue/rentals/types";
import { listingHref } from "@/server/listings/catalogue";
import { rentalsForCategory, type RentalProduct } from "@/server/listings/rentals";
import { DetailOverview, RelatedProducts } from "./detail-layout";
import { ProductGallery } from "./product-gallery";
import { ProductHeading } from "./product-heading";
import { ProductSectionNav } from "./product-section-nav";

export function RentalDetail({ listing, initial, facets, adjusted }: {
  listing: RentalProduct; initial: RentalPreference; facets: RentalFacets; adjusted: boolean;
}) {
  const related = rentalsForCategory(listing.category.id).filter(({ id }) => id !== listing.id)
    .sort((a, b) => Number(b.pickup.id === listing.pickup.id) - Number(a.pickup.id === listing.pickup.id));
  const { category, title, description, destination, pickup, photos, option } = listing;
  const sections = [
    { id: "overview", label: "Overview" }, { id: "rental-options", label: "Rental options" },
    { id: "rental-conditions", label: "Rental conditions" }, { id: "related", label: "Related rentals" },
  ];

  return (
    <Container data-product-detail data-page="rental-detail" className="space-y-4 pt-2 pb-section sm:space-y-5 sm:pt-4">
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: category.name, href: category.route }]} current={title} compact />
      <ProductHeading title={title} location={
        <div className="flex flex-wrap items-center gap-x-3 text-label text-muted-foreground">
          <Link href={destinationHref(destination.id)} className="inline-flex min-h-touch items-center gap-1.5 font-medium text-link hover:underline">
            <MapPin className="size-4" aria-hidden />{pickup.label} pickup
          </Link>
          <RentalSpecificationList specifications={option.specifications} />
        </div>
      } />
      <RentalPlanner offer={listing} canonical={listingHref(listing)} initial={initial} facets={facets} adjusted={adjusted}
        intro={<>
          <figure className="space-y-1.5">
            <ProductGallery variant="vehicle" title={title} photos={photos} />
            {photos.length > 0 && <figcaption className="text-meta text-muted-foreground">Illustrative class photographs. Ask the operator which vehicle they can supply.</figcaption>}
          </figure>
          <ProductSectionNav sections={related.length ? sections : sections.slice(0, -1)} label="Rental sections" />
          <DetailOverview><p className="max-w-prose text-body">{description}</p></DetailOverview>
        </>}>
        {related.length > 0 && <RelatedProducts title={category.id === "self-drive-cars" ? "Other self-drive cars" : "Other scooters and motorcycles"}>
          {related.map((offer) => <CatalogueDiscoveryCard key={offer.id} listing={offer} href={rentalHref(listingHref(offer), {
            ...initial, origin: offer.pickup.id,
            destination: offer.returns.some(({ id }) => id === initial.destination) ? initial.destination : "",
          })} />)}
        </RelatedProducts>}
        <Button asChild variant="link" className="px-0"><Link href={rentalHref(category.searchRoute, { ...initial, ...facets })}>
          <ArrowLeft aria-hidden /> Back to rental results
        </Link></Button>
        <RentalPhotoCredits category={category} />
      </RentalPlanner>
    </Container>
  );
}
