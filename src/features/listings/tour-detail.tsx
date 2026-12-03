import Link from "next/link";
import { Clock, Languages, MapPin, Users } from "lucide-react";
import { Breadcrumb, Container, ResponsiveGrid, Section, SectionHeading } from "@/components/layout/layout";
import { ExperienceCard, PriceDisplay } from "@/components/marketplace/listing-cards";
import { Button } from "@/components/ui/button";
import { destinationHref } from "@/config/destinations";
import { listingHref, relatedTours, type TourListing } from "@/server/listings/catalogue";
import { ProductGallery } from "./product-gallery";
import { TourPlanning } from "./tour-planning";

export function TourDetail({ listing }: { listing: TourListing }) {
  const { source, destination, category, credits, gallery, guides, highlights, inclusions, exclusions } = listing;
  const sample = listing.package;

  return (
    <Container className="pt-2 sm:pt-4 lg:pb-section">
      <div className="space-y-5 pb-6 sm:space-y-6 sm:pb-8">
        <Breadcrumb items={[
          { label: "Home", href: "/" },
          { label: category.name, href: category.route },
        ]} current={source.title} />
        <div className="space-y-2">
          <h1 className="text-title font-bold tracking-tight">{source.title}</h1>
          <Link href={destinationHref(destination.id)}
            className="inline-flex min-h-touch items-center gap-1.5 rounded-sm text-label font-medium text-link hover:underline">
            <MapPin aria-hidden className="size-4" />{destination.label}, Nepal
          </Link>
        </div>
        <ProductGallery title={source.title} photos={gallery} />
        <p className="text-label text-muted-foreground">Catalogue preview. Itineraries and prices are examples.</p>
      </div>

      <TourPlanning key={listing.id} sample={sample}>
        <Section aria-labelledby="overview-title">
          <SectionHeading id="overview-title" title="Overview" />
          <p className="max-w-prose text-body">{source.description}</p>
          <ul className="flex flex-wrap gap-x-5 gap-y-2 text-label text-muted-foreground">
            <li className="flex items-center gap-1.5"><Clock className="size-4" aria-hidden />{source.duration}</li>
            <li className="flex items-center gap-1.5"><Users className="size-4" aria-hidden />Example group up to {source.maxGuests}</li>
            {guides && <li className="flex items-center gap-1.5"><Languages className="size-4" aria-hidden />{guides}</li>}
          </ul>
          <div className="space-y-2">
            <h3 className="text-card-title font-title">Highlights</h3>
            <ul className="list-disc space-y-1 pl-5 text-label">
              {highlights.map((highlight) => <li key={highlight}>{highlight}</li>)}
            </ul>
          </div>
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
            <details className="border-t pt-2">
              <summary className="w-fit cursor-pointer rounded-sm py-3 text-label font-semibold text-link">Package details</summary>
              <div className="grid gap-4 text-label sm:grid-cols-2">
                <div className="space-y-1">
                  <h4 className="font-semibold">Included</h4>
                  {inclusions ? <ul className="list-disc pl-5">{inclusions.map((term) => <li key={term}>{term}</li>)}</ul>
                    : <p>Inclusions are unspecified for this example.</p>}
                </div>
                <div className="space-y-1">
                  <h4 className="font-semibold">Not included</h4>
                  {exclusions ? <ul className="list-disc pl-5">{exclusions.map((term) => <li key={term}>{term}</li>)}</ul>
                    : <p>Exclusions are unspecified for this example.</p>}
                </div>
              </div>
            </details>
          </article>
        </Section>

        <Section aria-labelledby="conditions-title">
          <SectionHeading id="conditions-title" title="Good to know" />
          <p className="max-w-prose text-label">{source.terms}</p>
        </Section>
        <Section aria-labelledby="related-title">
          <SectionHeading id="related-title" title="Related experiences" />
          <ResponsiveGrid className="lg:grid-cols-3">
            {relatedTours(listing).map((related) => (
              <ExperienceCard key={related.id} href={listingHref(related)} title={related.source.title}
                location={related.destination.label} duration={related.source.duration} media={related.source.media}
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
      </TourPlanning>
    </Container>
  );
}
