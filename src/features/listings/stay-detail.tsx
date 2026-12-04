import Link from "next/link";
import { ArrowLeft, MapPin } from "lucide-react";
import { Breadcrumb, Container, Section, SectionHeading } from "@/components/layout/layout";
import { Button } from "@/components/ui/button";
import { destinationHref } from "@/config/destinations";
import { StayCard } from "@/features/catalogue/stays/cards";
import { StayPhotoCredits } from "@/features/catalogue/stays/photo-credits";
import { StayPlanner } from "@/features/catalogue/stays/planner";
import { stayKindNames, staySearchHref } from "@/features/catalogue/stays/search";
import { stayExampleNotice } from "@/features/catalogue/stays/selection";
import type { readStayPreference } from "@/features/catalogue/stays/preferences";
import type { StayProperty } from "@/features/catalogue/stays/types";
import { listingHref } from "@/server/listings/catalogue";
import { stayProperties, type StayProduct } from "@/server/listings/stays";
import { ProductGallery } from "./product-gallery";
import { ProductHeading } from "./product-heading";

export function StayDetail({ listing, initial }: { listing: StayProduct; initial: ReturnType<typeof readStayPreference> }) {
  const { credits, destination, category } = listing;
  const property: StayProperty = listing;
  const { criteria, roomId, rateId, adjusted } = initial;
  const results = staySearchHref(category.searchRoute, criteria);
  const related = stayProperties.filter(({ id }) => id !== property.id)
    .sort((a, b) => Number(b.destinationId === destination.id) - Number(a.destinationId === destination.id)).slice(0, 3);

  return (
    <Container className="space-y-5 pt-2 pb-24 sm:space-y-7 sm:pt-4 sm:pb-section">
      <div className="flex flex-wrap justify-between gap-x-3">
        <Breadcrumb items={[{ label: "Home", href: "/" }, { label: category.name, href: category.route }]} current={property.name} />
        <Button variant="link" asChild className="px-0"><Link href={results}><ArrowLeft aria-hidden />Back to stay results</Link></Button>
      </div>
      <ProductHeading title={property.name} location={
        <div className="flex flex-wrap items-center gap-x-3 text-label text-muted-foreground">
          <span>{stayKindNames[property.kind]}</span>
          <span className="inline-flex items-center gap-1.5"><MapPin aria-hidden className="size-4" />{property.area}, <Link href={destinationHref(destination.id)} className="text-link hover:underline">{destination.label}</Link></span>
        </div>
      } />
      <figure className="space-y-2">
        <ProductGallery title={property.name} photos={property.photos ?? [property.illustratedBy]} variant="stay" />
        {!property.photos?.length && <figcaption className="text-meta text-muted-foreground">Area photograph · {property.illustratedBy.alt}</figcaption>}
      </figure>
      <nav aria-label="Property sections" className="flex flex-wrap gap-1 border-y py-1 sm:gap-3">
        {[["overview", "Overview"], ["rooms", "Rooms and rates"], ["policies", "Policies"], ["related-stays", "Related stays"]].map(([id, label]) => (
          <Button asChild variant="ghost" key={id} className="min-h-touch px-2 sm:px-3"><a href={`#${id}`}>{label}</a></Button>
        ))}
      </nav>
      <Section id="overview" aria-labelledby="stay-overview-title" className="scroll-mt-4 space-y-2 sm:space-y-2">
        <SectionHeading id="stay-overview-title" title="Overview" />
        <p className="max-w-2xl text-body">{property.description}</p>
        <p className="text-label text-muted-foreground">{stayExampleNotice}</p>
        {property.amenities?.length ? <p className="text-label">{property.amenities.join(" · ")}</p> : null}
        {adjusted && <p className="rounded-md bg-muted p-3 text-label" role="status">Some shared preferences were reset. Review the dates, guests and rate before continuing.</p>}
      </Section>
      <StayPlanner property={property} canonical={listingHref(listing)} initial={criteria} initialRoomId={roomId} initialRateId={rateId} />

      <Section id="policies" aria-labelledby="stay-policies-title" className="scroll-mt-4 space-y-2 border-t pt-6 sm:space-y-2">
        <SectionHeading id="stay-policies-title" title="Stay policies" />
        {property.checkInPolicy && <p className="text-label">{property.checkInPolicy}</p>}
        {property.checkOutPolicy && <p className="text-label">{property.checkOutPolicy}</p>}
        {property.policies?.map((policy) => <p key={policy} className="text-label">{policy}</p>)}
        <p className="max-w-2xl text-label text-muted-foreground">Check-in and check-out times, child policies, cancellation conditions and fees need supplier confirmation. The room options show the example adult capacity and meal terms.</p>
      </Section>

      <section id="related-stays" aria-labelledby="related-stays-title" className="scroll-mt-4 space-y-3 border-t pt-6">
        <SectionHeading id="related-stays-title" title="Related stays" />
        <div className="grid gap-3 sm:grid-cols-3 sm:gap-4">
          {related.map((stay) => <StayCard key={stay.id} stay={stay} criteria={{ ...criteria, q: "", destination: "", filters: [], sort: "recommended" }} />)}
        </div>
      </section>
      <StayPhotoCredits credits={credits} />
    </Container>
  );
}
