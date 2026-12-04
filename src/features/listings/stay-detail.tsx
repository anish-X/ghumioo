import Link from "next/link";
import { ArrowLeft, MapPin } from "lucide-react";
import { Breadcrumb, Container, Section, SectionHeading } from "@/components/layout/layout";
import { Button } from "@/components/ui/button";
import { destinationHref } from "@/config/destinations";
import { CatalogueDiscoveryCard } from "@/features/catalogue/discovery-listing-card";
import { StayPhotoCredits } from "@/features/catalogue/stays/photo-credits";
import { StayPlanner } from "@/features/catalogue/stays/planner";
import { stayKindNames, staySearchHref } from "@/features/catalogue/stays/search";
import type { readStayPreference } from "@/features/catalogue/stays/preferences";
import type { StayProperty } from "@/features/catalogue/stays/types";
import { listingHref } from "@/server/listings/catalogue";
import { stayProperties, type StayProduct } from "@/server/listings/stays";
import { DetailOverview, RelatedProducts } from "./detail-layout";
import { ProductGallery } from "./product-gallery";
import { ProductHeading } from "./product-heading";
import { ProductSectionNav } from "./product-section-nav";

export function StayDetail({ listing, initial }: { listing: StayProduct; initial: ReturnType<typeof readStayPreference> }) {
  const { credits, destination, category, name } = listing;
  const property: StayProperty = listing;
  const { criteria, roomId, rateId, adjusted } = initial;
  const related = stayProperties.filter(({ id }) => id !== listing.id)
    .sort((a, b) => Number(b.destinationId === destination.id) - Number(a.destinationId === destination.id)).slice(0, 3);
  const sections = [
    { id: "overview", label: "Overview" }, { id: "rooms", label: "Rooms and rates" },
    { id: "policies", label: "Stay policies" }, { id: "related", label: "Related stays" },
  ];

  return (
    <Container data-product-detail data-page="stay-detail" className="space-y-4 pt-2 pb-section sm:space-y-5 sm:pt-4">
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: category.name, href: category.route }]} current={name} compact />
      <ProductHeading title={name} location={
        <div className="flex flex-wrap items-center gap-x-3 text-label text-muted-foreground">
          <span>{stayKindNames[listing.kind]}</span>
          <span className="inline-flex items-center gap-1.5"><MapPin aria-hidden className="size-4" />{listing.area}</span>
          <Link href={destinationHref(destination.id)} className="inline-flex min-h-touch items-center text-link hover:underline">
            {destination.label}
          </Link>
        </div>
      } />
      <StayPlanner property={property} canonical={listingHref(listing)} initial={criteria} initialRoomId={roomId} initialRateId={rateId}
        intro={<>
          <figure className="space-y-1.5">
            <ProductGallery title={name} photos={property.photos?.length ? property.photos : [listing.illustratedBy]} variant="stay" />
            {!property.photos?.length && <figcaption className="text-meta text-muted-foreground">Area photograph · {listing.illustratedBy.alt}</figcaption>}
          </figure>
          <ProductSectionNav sections={related.length ? sections : sections.slice(0, -1)} label="Property sections" />
          <DetailOverview>
            <p className="max-w-prose text-body">{listing.description}</p>
            {property.amenities?.length ? <p className="text-label">{property.amenities.join(" · ")}</p> : null}
            {adjusted && <p className="rounded-md bg-muted p-3 text-label" role="status">Some shared preferences were reset. Review the dates, guests and rate before continuing.</p>}
          </DetailOverview>
        </>}>
        <Section id="policies" tabIndex={-1} aria-labelledby="stay-policies-title" className="scroll-mt-16 space-y-2 border-t pt-5 sm:space-y-2">
          <SectionHeading id="stay-policies-title" title="Stay policies" />
          {property.checkInPolicy && <p className="text-label">{property.checkInPolicy}</p>}
          {property.checkOutPolicy && <p className="text-label">{property.checkOutPolicy}</p>}
          {property.policies?.map((policy) => <p key={policy} className="text-label">{policy}</p>)}
          <p className="max-w-prose text-label text-muted-foreground">Check-in and check-out times, child policies, cancellation conditions and fees need supplier confirmation. The room options show the example adult capacity and meal terms.</p>
        </Section>
        {related.length > 0 && <RelatedProducts title="Related stays">
          {related.map((stay) => <CatalogueDiscoveryCard key={stay.id} listing={stay}
            href={staySearchHref(listingHref(stay), { ...criteria, q: "", destination: "", filters: [], sort: "recommended" })} />)}
        </RelatedProducts>}
        <Button variant="link" asChild className="px-0"><Link href={staySearchHref(category.searchRoute, criteria)}>
          <ArrowLeft aria-hidden />Back to stay results
        </Link></Button>
        <StayPhotoCredits credits={credits} />
      </StayPlanner>
    </Container>
  );
}
