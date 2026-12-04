import Link from "next/link";
import { ArrowLeft, MapPin } from "lucide-react";
import { Breadcrumb, Container, Section, SectionHeading } from "@/components/layout/layout";
import { Button } from "@/components/ui/button";
import { destinationHref } from "@/config/destinations";
import { RentalCard } from "@/features/catalogue/rentals/cards";
import { RentalPhotoCredits } from "@/features/catalogue/rentals/pages";
import { RentalPlanner } from "@/features/catalogue/rentals/planner";
import { rentalHref, rentalNotice, type RentalFacets } from "@/features/catalogue/rentals/search";
import type { RentalPreference } from "@/features/catalogue/rentals/types";
import { listingHref } from "@/server/listings/catalogue";
import { rentalsForCategory, type RentalProduct } from "@/server/listings/rentals";
import { ProductGallery } from "./product-gallery";
import { ProductHeading } from "./product-heading";

export function RentalDetail({ listing, initial, facets, adjusted }: {
  listing: RentalProduct; initial: RentalPreference; facets: RentalFacets; adjusted: boolean;
}) {
  const canonical = listingHref(listing);
  const related = rentalsForCategory(listing.category.id).filter(({ id }) => id !== listing.id)
    .sort((a, b) => Number(b.pickup.id === listing.pickup.id) - Number(a.pickup.id === listing.pickup.id));
  const { id, slug, category, title, description, destination, pickup, returns, photos, option } = listing;
  return (
    <Container data-page="rental-detail" className="space-y-5 py-4 pb-26 sm:space-y-7 lg:pb-section">
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: category.name, href: category.route }]} current={title} />
      <ProductHeading title={title} location={
        <div className="flex flex-wrap items-center gap-x-3 text-label text-muted-foreground">
          <span>{option.vehicleClass.label} class</span>
          <Link href={destinationHref(destination.id)} className="inline-flex min-h-touch items-center gap-1 font-medium text-link hover:underline">
            <MapPin className="size-4" aria-hidden />{pickup.label} pickup
          </Link>
        </div>
      } />
      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-6">
        <div className="min-w-0">
          <ProductGallery variant="rental" title={title} photos={photos} />
          <p className="mt-1 text-meta text-muted-foreground">Illustrative class photographs. Ask the operator which vehicle they can supply.</p>
        </div>
        <div className="space-y-2 rounded-xl border p-4">
          <h2 className="text-card-title font-title">About this vehicle</h2>
          <p className="text-label">{description}</p>
          <p className="text-label text-muted-foreground">{rentalNotice}</p>
          <Button asChild variant="outline" size="sm"><a href="#rental-options">See rental options</a></Button>
        </div>
      </div>
      <RentalPlanner offer={{ id, slug, category, title, description, destination, pickup, returns, photos, option }}
        canonical={canonical} initial={initial} facets={facets} adjusted={adjusted} />
      <Section aria-labelledby="related-rentals">
        <SectionHeading id="related-rentals" title={category.id === "self-drive-cars" ? "Other self-drive cars" : "Other scooters and motorcycles"} />
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {related.map((offer) => (
            <RentalCard compact key={offer.id} offer={offer} href={rentalHref(listingHref(offer), {
              ...initial, origin: offer.pickup.id,
              destination: offer.returns.some(({ id }) => id === initial.destination) ? initial.destination : "",
            })} />
          ))}
        </div>
      </Section>
      <Button asChild variant="outline"><Link href={rentalHref(category.searchRoute, { ...initial, ...facets })}><ArrowLeft aria-hidden /> Back to rental results</Link></Button>
      <RentalPhotoCredits category={category} />
    </Container>
  );
}
