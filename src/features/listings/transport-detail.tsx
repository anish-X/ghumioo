import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Breadcrumb, Container } from "@/components/layout/layout";
import { Button } from "@/components/ui/button";
import { CatalogueDiscoveryCard } from "@/features/catalogue/discovery-listing-card";
import { TransportPhotoCredits } from "@/features/catalogue/transport/pages";
import { TransportPlanner } from "@/features/catalogue/transport/planner";
import { matchesTransportRoute, transportHref, transportSearchPath } from "@/features/catalogue/transport/search";
import type { TransportPreference } from "@/features/catalogue/transport/types";
import { listingHref } from "@/server/listings/catalogue";
import { transportServices, type TransportProduct } from "@/server/listings/transport";
import { DetailOverview, RelatedProducts } from "./detail-layout";
import { ProductGallery } from "./product-gallery";
import { ProductHeading } from "./product-heading";
import { ProductSectionNav } from "./product-section-nav";

export function TransportDetail({ listing, initial, optionId, adjusted }: {
  listing: TransportProduct; initial: TransportPreference; optionId: string; adjusted: string;
}) {
  const route = listing.routes.find((route) => matchesTransportRoute(route, initial)) ?? listing.routes[0];
  const related = transportServices.filter(({ id }) => id !== listing.id).sort((a, b) =>
    Number(b.routes.some(({ id }) => id === route.id)) - Number(a.routes.some(({ id }) => id === route.id)));
  const hasVanPhoto = listing.media || related.some(({ media }) => media);
  const sections = [
    { id: "overview", label: "Overview" }, { id: "vehicle-options", label: "Vehicle options" },
    { id: "pickup", label: "Meeting and pickup" }, { id: "related", label: "Related rides" },
  ];

  return (
    <Container data-product-detail data-page="transport-detail" className="space-y-4 pt-2 pb-section sm:space-y-5 sm:pt-4">
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: "Transport", href: listing.category.route }]} current={listing.title} compact />
      <ProductHeading title={listing.title} location={
        <p className="text-label text-muted-foreground">{listing.classification.label} · Private vehicle</p>
      } />
      <TransportPlanner service={{ id: listing.id, title: listing.title, routes: listing.routes, options: listing.options }}
        canonical={listingHref(listing)} initial={initial} initialOptionId={optionId} adjusted={adjusted}
        intro={<>
          <figure className="space-y-1.5">
            <ProductGallery variant="vehicle" title={listing.title} photos={listing.media ? [listing.media] : []} />
            {listing.media && <figcaption className="text-meta text-muted-foreground">Illustrative vehicle-class photo</figcaption>}
          </figure>
          <ProductSectionNav sections={related.length ? sections : sections.slice(0, -1)} label="Journey sections" />
          <DetailOverview><p className="max-w-prose text-body">{listing.description}</p></DetailOverview>
        </>}>
        {related.length > 0 && <RelatedProducts title="Other private rides">
          {related.map((service) => {
            const candidate = service.routes.find(({ id }) => id === route.id) ?? service.routes[0];
            return <CatalogueDiscoveryCard key={service.id} listing={service} route={candidate}
              href={transportHref(listingHref(service), { ...initial, origin: candidate.origin.id, destination: candidate.destination.id })} />;
          })}
        </RelatedProducts>}
        <Button asChild variant="link" className="px-0"><Link href={transportHref(transportSearchPath, initial)}>
          <ArrowLeft aria-hidden /> Back to route results
        </Link></Button>
        {hasVanPhoto && <TransportPhotoCredits titles={["Toyota Hiace"]} />}
      </TransportPlanner>
    </Container>
  );
}
