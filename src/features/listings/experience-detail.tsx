import Link from "next/link";
import { Clock, MapPin, Users } from "lucide-react";
import { Breadcrumb, Container, ResponsiveGrid, Section, SectionHeading } from "@/components/layout/layout";
import { ExperienceCard, PriceDisplay } from "@/components/marketplace/listing-cards";
import { Button } from "@/components/ui/button";
import { destinationHref } from "@/config/destinations";
import { listingHref, relatedExperiences, type ExperienceProduct } from "@/server/listings/catalogue";
import { ProductGallery } from "./product-gallery";
import { ProductHeading } from "./product-heading";
import { experienceTravelDay, type ExperiencePreference } from "@/features/catalogue/experiences/packages";
import { ExperienceSelection } from "./experience-selection";

export function ExperienceDetail({ listing, initial, adjusted }: { listing: ExperienceProduct; initial: ExperiencePreference; adjusted: boolean }) {
  const {
    source, destination, category, credits, gallery, attributes, highlights, itinerary,
    meetingPoint, pickup, inclusions, exclusions, eligibility, cancellation, activityRequirements,
  } = listing;
  const sample = listing.package;

  return (
    <Container data-page="experience-detail" className="pt-2 sm:pt-4 lg:pb-section">
      <div className="space-y-4 pb-6 sm:space-y-4 sm:pb-6">
        <Breadcrumb items={[{ label: "Home", href: "/" }, { label: category.name, href: category.route }]} current={source.title} compact />
        <ProductHeading title={source.title} location={
          <Link href={destinationHref(destination.id)}
            className="inline-flex min-h-touch items-center gap-1.5 rounded-sm text-label font-medium text-link hover:underline">
            <MapPin aria-hidden className="size-4" />{destination.label}, Nepal
          </Link>
        } />
        <ProductGallery title={source.title} photos={gallery} variant="experience" />
        <p className="text-label text-muted-foreground">Example itinerary and price. Photos illustrate the destination or activity.</p>
        <nav aria-label="Experience sections" className="flex flex-wrap gap-x-5 border-y">
          {[
            { id: "overview-title", label: "Overview" },
            { id: "package-title", label: "Package options" },
            ...(itinerary ? [{ id: "itinerary-title", label: "Itinerary" }] : []),
            { id: "conditions-title", label: "Good to know" },
          ].map(({ id, label }) => (
            <a key={id} href={`#${id}`} className="inline-flex min-h-touch items-center rounded-sm text-label font-semibold text-link hover:underline">{label}</a>
          ))}
        </nav>
      </div>

      <ExperienceSelection sample={sample} title={source.title} duration={source.duration} initial={initial}
        adjusted={adjusted} today={experienceTravelDay()} intro={<>
        <Section aria-labelledby="overview-title">
          <SectionHeading id="overview-title" title="Overview" />
          <p className="max-w-prose text-body">{source.description}</p>
          <ul className="flex flex-wrap gap-x-5 gap-y-2 text-label text-muted-foreground">
            <li className="flex items-center gap-1.5"><Clock className="size-4" aria-hidden />{source.duration}</li>
            <li className="flex items-center gap-1.5"><Users className="size-4" aria-hidden />Example group up to {source.maxGuests}</li>
            {attributes.map(({ label, value }) => <li key={label}>{label}: {value}</li>)}
          </ul>
          {highlights && <div className="space-y-2">
            <h3 className="text-card-title font-title">Highlights</h3>
            <ul className="list-disc space-y-1 pl-5 text-label">
              {highlights.map((highlight) => <li key={highlight}>{highlight}</li>)}
            </ul>
          </div>}
        </Section>

        <Section aria-labelledby="package-title">
          <SectionHeading id="package-title" title="Package options" />
          <article className="space-y-3 rounded-lg border p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <h3 className="text-card-title font-title">{sample.name}</h3>
                <PriceDisplay amountMinor={sample.amountMinor} unit="guest" />
              </div>
              <Button asChild size="sm" variant="outline"><a href="#plan">Plan this package</a></Button>
            </div>
            {(inclusions || exclusions) && <details className="border-t pt-2">
              <summary className="w-fit cursor-pointer rounded-sm py-3 text-label font-semibold text-link">Package details</summary>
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
            </details>}
          </article>
        </Section>
      </>}>
        {itinerary && <Section aria-labelledby="itinerary-title" className="border-t pt-5">
          <SectionHeading id="itinerary-title" title="Example itinerary" />
          <ol className="list-decimal space-y-2 pl-5 text-body">
            {itinerary.map((stop) => <li key={stop}>{stop}</li>)}
          </ol>
        </Section>}
        {(meetingPoint || pickup) && <Section aria-labelledby="meeting-title" className="border-t pt-5">
          <SectionHeading id="meeting-title" title="Meeting and pickup" />
          {meetingPoint && <p className="text-body">{meetingPoint}</p>}
          {pickup && <p className="text-body">{pickup}</p>}
        </Section>}
        <Section aria-labelledby="conditions-title" className="border-t pt-5">
          <SectionHeading id="conditions-title" title="Good to know" />
          <p className="max-w-prose text-label">{source.terms}</p>
          {activityRequirements && <ul className="list-disc pl-5 text-label">
            {activityRequirements.map((requirement) => <li key={requirement}>{requirement}</li>)}
          </ul>}
          {eligibility && <p className="text-label"><strong>Eligibility</strong> {eligibility}</p>}
          {cancellation && <p className="text-label"><strong>Cancellation</strong> {cancellation}</p>}
        </Section>
        <Section aria-labelledby="related-title">
          <SectionHeading id="related-title" title="Related experiences" />
          <ResponsiveGrid className="lg:grid-cols-3">
            {relatedExperiences(listing).map((related) => (
              <ExperienceCard key={related.id} href={listingHref(related)} title={related.source.title}
                location={related.destination.label} duration={related.source.duration} media={related.cardPhoto ?? related.gallery[0]}
                experienceType={related.kind} price={{ amountMinor: related.source.amountMinor }} />
            ))}
          </ResponsiveGrid>
        </Section>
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
