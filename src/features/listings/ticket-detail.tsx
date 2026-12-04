import Link from "next/link";
import { MapPin, Ticket } from "lucide-react";
import { Breadcrumb, Container, ResponsiveGrid } from "@/components/layout/layout";
import { TicketCard } from "@/components/marketplace/listing-cards";
import { destinationHref } from "@/config/destinations";
import type { TicketPreference } from "@/features/catalogue/tickets/packages";
import { relatedTickets, type CanonicalTicketListing } from "@/server/listings/tickets";
import { listingHref } from "@/server/listings/catalogue";
import { TicketSelection } from "./ticket-selection";
import { ProductGallery } from "./product-gallery";
import { ProductHeading } from "./product-heading";

const sections = [
  { id: "overview", label: "Overview" },
  { id: "packages", label: "Packages" },
  { id: "entry-terms", label: "Entry & terms" },
  { id: "related", label: "Related" },
];

export function TicketDetail({ listing, initial, adjusted }: {
  listing: CanonicalTicketListing;
  initial: TicketPreference;
  adjusted: boolean;
}) {
  const { category, destination, source, overview, highlights, credit, gallery, packages, schedule } = listing;
  const nearby = relatedTickets(listing);

  return (
    <Container data-page={schedule ? "ticket-detail" : "attraction-detail"} className="pt-1 max-sm:[--page-gutter:1.25rem] sm:pt-3 lg:pb-section">
      <div className="space-y-2 pb-3 sm:pb-5">
        <Breadcrumb items={[{ label: "Home", href: "/" }, { label: category.name, href: category.route }]} current={source.title} compact />
        <div>
          <ProductGallery title={source.title} photos={gallery} variant="attraction" />
          <p className="mt-1.5 text-meta text-muted-foreground">{schedule ? "Illustrative photo" : "Illustrative destination photo"}</p>
        </div>
      </div>
      <TicketSelection packages={packages} schedule={schedule} initial={initial} adjusted={adjusted}
        intro={
          <>
            <ProductHeading title={source.title} variant="attraction" location={
              <div className="flex flex-wrap items-center gap-x-4 text-label text-muted-foreground">
                <Link href={destinationHref(destination.id)}
                  className="inline-flex min-h-touch items-center gap-1.5 rounded-sm font-medium text-link hover:underline">
                  <MapPin className="size-4 shrink-0" aria-hidden />{destination.label}, Nepal
                </Link>
                <span className="inline-flex items-center gap-1.5"><Ticket className="size-4 shrink-0" aria-hidden />{listing.typeLabel}</span>
              </div>
            } />
            <p className="mb-3 text-label text-muted-foreground sm:mb-4">Catalogue preview. Prices and admission terms are examples.</p>
            <nav aria-label="On this page"
              className="sticky top-0 z-(--layer-sticky) -mx-(--page-gutter) border-y bg-background px-(--page-gutter) sm:mx-0 sm:px-0">
              <ul className="flex flex-wrap items-center justify-between gap-x-2 sm:justify-start sm:gap-x-8">
                {sections.map(({ id, label }) => (
                  <li key={id}><a href={`#${id}`}
                    className="inline-flex min-h-(--attraction-detail-nav-height) items-center rounded-sm text-meta font-semibold hover:text-primary hover:underline sm:text-label">{label}</a></li>
                ))}
              </ul>
            </nav>
            <section id="overview" tabIndex={-1} aria-labelledby="overview-title" className="scroll-mt-16 space-y-3 rounded-sm py-5 sm:py-6">
              <h2 id="overview-title" className="text-section font-title">Overview</h2>
              <p className="max-w-prose">{overview}</p>
              <p className="text-label text-muted-foreground">{source.venue}</p>
              {highlights?.length ? (
                <div className="space-y-1">
                  <h3 className="text-card-title font-title">Highlights</h3>
                  <ul className="list-disc pl-5 text-label">{highlights.map((highlight) => <li key={highlight}>{highlight}</li>)}</ul>
                </div>
              ) : null}
            </section>
          </>
        }>
        <section id="related" tabIndex={-1} aria-labelledby="related-title" className="scroll-mt-16 space-y-4 rounded-sm border-t py-5 sm:py-6">
          <h2 id="related-title" className="text-section font-title">{listing.relatedHeading}</h2>
          <ResponsiveGrid className="grid-cols-1 sm:grid-cols-3">
            {nearby.map((related) => (
              <TicketCard key={related.id} href={listingHref(related)} title={related.source.title}
                ticketType={related.typeLabel} location={related.destination.label} media={related.source.media}
                admission={related.source.admission} price={{ amountMinor: related.source.amountMinor }} />
            ))}
          </ResponsiveGrid>
        </section>
        {credit && (
          <details className="mb-5 border-t pt-1 text-label text-muted-foreground">
            <summary className="w-fit cursor-pointer rounded-sm py-3 font-medium text-link">Photo credit</summary>
            <p><a href={credit.url} className="text-link underline">{credit.title}</a> by {credit.author},{" "}
              <a href={credit.licenseUrl} className="text-link underline">{credit.license}</a>. Converted to WebP. Cropped in the layout.</p>
            <Link href={category.route} className="inline-flex min-h-touch items-center text-link underline">Category photo credits</Link>
          </details>
        )}
      </TicketSelection>
    </Container>
  );
}
