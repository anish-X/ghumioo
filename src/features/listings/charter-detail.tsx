import Link from "next/link";
import { ArrowLeft, MapPin } from "lucide-react";
import { Breadcrumb, Container, Section, SectionHeading } from "@/components/layout/layout";
import { Button } from "@/components/ui/button";
import { destinationHref } from "@/config/destinations";
import { CharterCard } from "@/features/catalogue/charters/cards";
import { CharterPhotoCredits } from "@/features/catalogue/charters/pages";
import { CharterPlanner } from "@/features/catalogue/charters/planner";
import {
  charterDetailRoute, charterHref, charterSearchPath, compareCharters, defaultCharterCriteria,
} from "@/features/catalogue/charters/search";
import type { CharterPreference } from "@/features/catalogue/charters/types";
import { listingHref } from "@/server/listings/catalogue";
import { charterServices, type CharterProduct } from "@/server/listings/charters";
import { ProductGallery } from "./product-gallery";
import { ProductHeading } from "./product-heading";

export function CharterDetail({ listing, initial, adjusted }: {
  listing: CharterProduct; initial: CharterPreference; adjusted: string;
}) {
  const route = charterDetailRoute(listing.routes, initial) ?? listing.routes[0];
  const relatedCriteria = { ...defaultCharterCriteria, ...initial, origin: route.origin.id, destination: route.destination.id };
  const related = compareCharters(charterServices.filter(({ id }) => id !== listing.id), relatedCriteria);
  const alternatives = related.length ? related : compareCharters(charterServices.filter(({ id }) => id !== listing.id),
    defaultCharterCriteria);

  return (
    <Container data-page="charter-detail" className="space-y-5 py-4 pb-36 sm:space-y-7 lg:pb-section">
      <Breadcrumb items={[{ label: "Home", href: "/" }, { label: "Bus Rentals", href: listing.category.route }]} current={listing.title} />
      <ProductHeading title={listing.title} location={
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-label text-muted-foreground">
          <span>{listing.vehicle.label} · Group charter</span>
          {[route.origin, route.destination].map(({ id, destinationId, label }) => (
            <Link key={id} href={destinationHref(destinationId)} className="inline-flex min-h-touch items-center gap-1 font-medium text-link hover:underline">
              <MapPin className="size-4" aria-hidden /> {label}
            </Link>
          ))}
        </div>
      } />
      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_19rem] lg:gap-6">
        <div className="min-w-0">
          <ProductGallery title={listing.title} photos={[listing.media]} />
          <p className="mt-1 text-meta text-muted-foreground">Illustrative {listing.vehicle.label.toLowerCase()} photo</p>
        </div>
        <div className="space-y-2 rounded-xl border p-4">
          <h2 className="text-card-title font-title">Route overview</h2>
          <p className="text-label text-muted-foreground">{listing.description}</p>
        </div>
      </div>
      <CharterPlanner service={{ id: listing.id, title: listing.title, routes: listing.routes, vehicle: listing.vehicle, terms: listing.terms }}
        canonical={listingHref(listing)} initial={initial} adjusted={adjusted} />
      <Section aria-labelledby="related-charters">
        <SectionHeading id="related-charters" title={related.length ? "More charters on this route" : "Other charter examples"} />
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {alternatives.map(({ service, route: direction }) => (
            <CharterCard compact key={service.id} service={service} route={direction} href={charterHref(listingHref(service), {
              ...initial, origin: direction.origin.id, destination: direction.destination.id,
            })} />
          ))}
        </div>
      </Section>
      <Button asChild variant="outline"><Link href={charterHref(charterSearchPath, initial)}><ArrowLeft aria-hidden /> Back to charter results</Link></Button>
      <CharterPhotoCredits />
    </Container>
  );
}
