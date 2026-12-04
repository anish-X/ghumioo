import Link from "next/link";
import { ArrowLeft, MapPin } from "lucide-react";
import { Breadcrumb, Container, Section, SectionHeading } from "@/components/layout/layout";
import { Button } from "@/components/ui/button";
import { destinationHref } from "@/config/destinations";
import { TransportCard } from "@/features/catalogue/transport/cards";
import { TransportPhotoCredits } from "@/features/catalogue/transport/pages";
import { TransportPlanner } from "@/features/catalogue/transport/planner";
import { matchesTransportRoute, transportExampleNotice, transportHref, transportSearchPath } from "@/features/catalogue/transport/search";
import type { TransportPreference } from "@/features/catalogue/transport/types";
import { listingHref } from "@/server/listings/catalogue";
import { transportServices, type TransportProduct } from "@/server/listings/transport";
import { ProductGallery } from "./product-gallery";
import { ProductHeading } from "./product-heading";

export function TransportDetail({ listing, initial, optionId, adjusted }: {
  listing: TransportProduct; initial: TransportPreference; optionId: string; adjusted: string;
}) {
  const canonical = listingHref(listing);
  const route = listing.routes.find((route) => matchesTransportRoute(route, initial)) ?? listing.routes[0];
  const related = transportServices.filter(({ id }) => id !== listing.id).sort((a, b) =>
    Number(b.routes.some(({ id }) => id === route.id)) - Number(a.routes.some(({ id }) => id === route.id)));
  const credit = listing.options[0].id === "van" ? "Toyota Hiace" : "Kathmandu taxi";
  return (
    <Container data-page="transport-detail" className="space-y-5 py-4 pb-section sm:space-y-7">
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: "Transport", href: listing.category.route }]} current={listing.title} />
      <ProductHeading title={listing.title} location={
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-label text-muted-foreground">
          <span>{listing.classification.label} · Private vehicle</span>
          {Array.from(new Set([route.origin.destinationId, route.destination.destinationId])).map((id) => {
            const location = [route.origin, route.destination].find((place) => place.id === id);
            return location && <Link key={id} href={destinationHref(id)} className="inline-flex min-h-touch items-center gap-1 font-medium text-link hover:underline">
              <MapPin aria-hidden className="size-4" />{location.label}
            </Link>;
          })}
        </div>
      } />
      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_19rem] lg:gap-6">
        <div className="min-w-0">
          <ProductGallery title={listing.title} photos={[listing.media]} />
          <p className="mt-1 text-meta text-muted-foreground">Illustrative vehicle photo</p>
        </div>
        <div className="space-y-2 rounded-xl border p-4">
          <h2 className="text-card-title font-title">About this ride</h2>
          <p className="text-label">{listing.description}</p>
          <p className="text-label text-muted-foreground">{transportExampleNotice}</p>
          <Button type="button" asChild variant="outline" size="sm"><a href="#vehicle-options">See vehicle options</a></Button>
        </div>
      </div>
      <TransportPlanner service={{
        id: listing.id, title: listing.title, routes: listing.routes, options: listing.options,
      }} canonical={canonical} initial={initial} initialOptionId={optionId} adjusted={adjusted} />
      <Section aria-labelledby="related-transport">
        <SectionHeading id="related-transport" title="Other private rides" />
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {related.map((service) => {
            const candidate = service.routes.find(({ id }) => id === route.id) ?? service.routes[0];
            return <TransportCard compact key={service.id} service={service} route={candidate} option={service.options[0]}
              href={transportHref(listingHref(service), {
                ...initial, origin: candidate.origin.id, destination: candidate.destination.id,
              })} />;
          })}
        </div>
      </Section>
      <Button asChild variant="outline"><Link href={transportHref(transportSearchPath, initial)}><ArrowLeft aria-hidden /> Back to route results</Link></Button>
      <TransportPhotoCredits titles={[credit, ...related.map(({ options }) => options[0].id === "van" ? "Toyota Hiace" : "Kathmandu taxi")]} />
    </Container>
  );
}
