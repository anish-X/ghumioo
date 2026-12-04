import Link from "next/link";
import { Clock, MapPin, Users } from "lucide-react";
import { Breadcrumb, Container, Section, SectionHeading } from "@/components/layout/layout";
import { CatalogueDiscoveryCard } from "@/features/catalogue/discovery-listing-card";
import { Button } from "@/components/ui/button";
import { destinationHref } from "@/config/destinations";
import { listingHref, relatedExperiences, type ExperienceProduct } from "@/server/listings/catalogue";
import { ProductGallery } from "./product-gallery";
import { ProductHeading } from "./product-heading";
import { experienceTravelDay, type ExperiencePreference } from "@/features/catalogue/experiences/packages";
import { ExperienceSelection } from "./experience-selection";
import { ItineraryTimeline } from "./itinerary-timeline";
import { PackageOffer } from "./package-offer";
import { RelatedProducts } from "./detail-layout";
import { ProductSectionNav } from "./product-section-nav";

export function ExperienceDetail({ listing, initial, adjusted }: { listing: ExperienceProduct; initial: ExperiencePreference; adjusted: boolean }) {
  const {
    source, destination, category, credits, gallery, attributes, highlights, itinerary,
    meetingPoint, pickup, inclusions, exclusions, eligibility, cancellation, activityRequirements,
  } = listing;
  const sample = listing.package;
  const pilot = listing.id === "demo-tour-001";
  const related = relatedExperiences(listing);
  const sections = [
    { id: "overview-title", label: "Overview" },
    { id: "package-title", label: "Packages" },
    ...(itinerary ? [{ id: "itinerary-title", label: "Itinerary" }] : []),
    ...(meetingPoint || pickup ? [{ id: "meeting-title", label: "Meeting and pickup" }] : []),
    { id: "conditions-title", label: "Good to know" },
    ...(related.length ? [{ id: "related", label: "Related" }] : []),
  ];
  const heading = <ProductHeading title={source.title} location={
    <div className="flex flex-wrap items-center gap-x-3 text-label text-muted-foreground">
      <Link href={destinationHref(destination.id)}
        className="inline-flex min-h-touch items-center gap-1.5 rounded-sm font-medium text-link hover:underline">
        <MapPin aria-hidden className="size-4" />{destination.label}, Nepal
      </Link>
      <span className="flex items-center gap-1.5"><Clock className="size-4" aria-hidden />{source.duration}</span>
    </div>
  } />;
  const terms = (inclusions || exclusions) && (
    <div className="grid gap-4 text-label sm:grid-cols-2">
      {inclusions && <div className="space-y-1">
        <h4 className="font-semibold">Included</h4>
        <ul className="list-disc pl-5">{inclusions.map((term) => <li key={term}>{term}</li>)}</ul>
      </div>}
      {exclusions && <div className="space-y-1">
        <h4 className="font-semibold">Not included</h4>
        <ul className="list-disc pl-5">{exclusions.map((term) => <li key={term}>{term}</li>)}</ul>
      </div>}
    </div>
  );

  return (
    <Container data-product-detail data-page={pilot ? "tour-pilot" : "experience-detail"}
      data-compact-single-gallery={!pilot && category.id !== "tours-experiences" ? "" : undefined} className="pt-2 sm:pt-4 lg:pb-section">
      <div className={pilot ? "space-y-2 pb-4" : "space-y-4 pb-6"}>
        <Breadcrumb items={[{ label: "Home", href: "/" }, { label: category.name, href: category.route }]} current={source.title} compact />
        <ProductGallery title={source.title} photos={gallery} />
        <p className="text-meta text-muted-foreground">Photos illustrate the destination or activity.</p>
      </div>

      <ExperienceSelection canonical={listingHref(listing)} terms={source.terms} sample={sample} title={source.title} duration={source.duration} initial={initial}
        adjusted={adjusted} today={experienceTravelDay()}
        offer={<PackageOffer name={sample.name} terms={`Up to ${sample.maxGuests} guests`}
          price={{ amountMinor: sample.amountMinor, unit: "guest" }}
          control={<Button asChild size="sm" variant="outline" className="h-touch"><a href="#plan">Plan this package</a></Button>} details={terms || <p>{source.terms}</p>} />}
        intro={<>
        {heading}<ProductSectionNav sections={sections} label="Experience sections" />
        <Section aria-label="Overview">
          <div id="overview-title" tabIndex={-1} className="scroll-mt-16"><SectionHeading title="Overview" /></div>
          <p className="max-w-prose text-body">{source.description}</p>
          <ul className="flex flex-wrap gap-x-5 gap-y-2 text-label text-muted-foreground">
            <li className="flex items-center gap-1.5"><Users className="size-4" aria-hidden />Example group up to {source.maxGuests}</li>
            {attributes.filter(({ label }) => label !== "Duration").map(({ label, value }) => <li key={label}>{label}: {value}</li>)}
          </ul>
          {highlights && <div className="space-y-2">
            <h3 className="text-card-title font-title">Highlights</h3>
            <ul className="list-disc space-y-1 pl-5 text-label">
              {highlights.map((highlight) => <li key={highlight}>{highlight}</li>)}
            </ul>
          </div>}
        </Section>

      </>}>
        {itinerary && <Section id="itinerary-title" tabIndex={-1}
          aria-labelledby="tour-itinerary-heading" className="scroll-mt-16 border-t pt-5">
          <SectionHeading id="tour-itinerary-heading" title="Example itinerary" />
          <ItineraryTimeline stages={itinerary} />
        </Section>}
        {(meetingPoint || pickup) && <Section id="meeting-title" tabIndex={-1} aria-labelledby="meeting-heading" className="scroll-mt-16 border-t pt-5">
          <SectionHeading id="meeting-heading" title="Meeting and pickup" />
          {meetingPoint && <p className="text-body">{meetingPoint}</p>}
          {pickup && <p className="text-body">{pickup}</p>}
        </Section>}
        <Section id="conditions-title" tabIndex={-1} aria-labelledby="conditions-heading" className="scroll-mt-16 border-t pt-5">
          <SectionHeading id="conditions-heading" title="Good to know" />
          <p className="max-w-prose text-label">{source.terms}</p>
          {activityRequirements && <ul className="list-disc pl-5 text-label">
            {activityRequirements.map((requirement) => <li key={requirement}>{requirement}</li>)}
          </ul>}
          {eligibility && <p className="text-label"><strong>Eligibility</strong> {eligibility}</p>}
          {cancellation && <p className="text-label"><strong>Cancellation</strong> {cancellation}</p>}
        </Section>
        {related.length > 0 && <RelatedProducts title="Related experiences">
          {related.map((item) => <CatalogueDiscoveryCard key={item.id} listing={item} />)}
        </RelatedProducts>}
        <details className="border-t pt-2 text-label text-muted-foreground">
          <summary className="w-fit cursor-pointer rounded-sm py-3 font-medium text-link">Photo credits</summary>
          <p>Photos converted to WebP and may be cropped in the layout.</p>
          <ul className="mt-2 space-y-2">
            {credits.map(({ title, author, url, license, licenseUrl }) => (
              <li key={url}><a href={url} className="text-link underline">{title}</a> by {author},{" "}
                <a href={licenseUrl} className="text-link underline">{license}</a>.</li>
            ))}
          </ul>
          <Link href={category.route} className="inline-flex min-h-touch items-center text-link underline">Category photo credits</Link>
        </details>
      </ExperienceSelection>
    </Container>
  );
}
