import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Breadcrumb, Container } from "@/components/layout/layout";
import { Button } from "@/components/ui/button";
import { CharterCapacity } from "@/features/catalogue/charters/cards";
import { CharterPhotoCredits } from "@/features/catalogue/charters/pages";
import { CharterPlanner } from "@/features/catalogue/charters/planner";
import { charterPlanningHref } from "@/features/catalogue/charters/quotation";
import { charterDetailRoute, charterHref, charterSearchPath, compareCharters, defaultCharterCriteria } from "@/features/catalogue/charters/search";
import type { CharterItinerary, CharterPreference } from "@/features/catalogue/charters/types";
import { CatalogueDiscoveryCard } from "@/features/catalogue/discovery-listing-card";
import { listingHref } from "@/server/listings/catalogue";
import { charterServices, type CharterProduct } from "@/server/listings/charters";
import { DetailOverview, RelatedProducts } from "./detail-layout";
import { ProductGallery } from "./product-gallery";
import { ProductHeading } from "./product-heading";
import { ProductSectionNav } from "./product-section-nav";

export function CharterDetail({ listing, initial, adjusted, itinerary }: {
  listing: CharterProduct; initial: CharterPreference; adjusted: string; itinerary?: CharterItinerary;
}) {
  const route = charterDetailRoute(listing.routes, initial) ?? listing.routes[0];
  const relatedCriteria = { ...defaultCharterCriteria, ...initial, origin: route.origin.id, destination: route.destination.id };
  const related = compareCharters(charterServices.filter(({ id }) => id !== listing.id), relatedCriteria);
  const alternatives = related.length ? related : compareCharters(charterServices.filter(({ id }) => id !== listing.id), defaultCharterCriteria);
  const sections = [
    { id: "overview", label: "Overview" }, { id: "charter-planner", label: "Plan your charter" },
    { id: "charter-terms", label: "Charter terms" }, { id: "related", label: "Related charters" },
  ];

  return (
    <Container data-product-detail data-page="charter-detail" className="space-y-4 pt-2 pb-section sm:space-y-5 sm:pt-4">
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: "Bus Rentals", href: listing.category.route }]} current={listing.title} compact />
      <ProductHeading title={listing.title} location={
        <CharterCapacity service={listing} />
      } />
      <CharterPlanner service={{ id: listing.id, title: listing.title, routes: listing.routes, vehicle: listing.vehicle, terms: listing.terms }}
        canonical={listingHref(listing)} initial={initial} adjusted={adjusted} initialItinerary={itinerary}
        intro={<>
          <figure className="space-y-1.5">
            <ProductGallery variant="vehicle" title={listing.title} photos={[listing.media]} />
            <figcaption className="text-meta text-muted-foreground">Illustrative {listing.vehicle.label.toLowerCase()} photo</figcaption>
          </figure>
          <ProductSectionNav sections={alternatives.length ? sections : sections.slice(0, -1)} label="Charter sections" />
          <DetailOverview><p className="max-w-prose text-body">{listing.description}</p></DetailOverview>
        </>}>
        {alternatives.length > 0 && <RelatedProducts title={related.length ? "More charters on this route" : "Other charter examples"}>
          {alternatives.map(({ service, route: direction }) => <CatalogueDiscoveryCard key={service.id} listing={service} route={direction}
            href={charterPlanningHref(listingHref(service), { ...initial, origin: direction.origin.id, destination: direction.destination.id }, itinerary)} />)}
        </RelatedProducts>}
        <Button asChild variant="link" className="px-0"><Link href={charterHref(charterSearchPath, initial)}>
          <ArrowLeft aria-hidden /> Back to charter results
        </Link></Button>
        <CharterPhotoCredits />
      </CharterPlanner>
    </Container>
  );
}
