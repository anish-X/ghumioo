import { Container, Section, SectionHeading } from "@/components/layout/layout";
import { MarketplaceResultCard, PriceDisplay } from "@/components/marketplace/listing-cards";
import { ProductGallery } from "@/features/listings/product-gallery";
import { Button } from "@/components/ui/button";
import { newRequestPath, publicPlanHref } from "@/features/travel-requests/planning";
import type { PublishedSupplierTour } from "@/server/listings/public-supplier-listings";
import { upcomingTourDates, type SupplierTourContent } from "./supplier-tour";

const dateFormat = new Intl.DateTimeFormat("en-NP", { dateStyle: "medium", timeZone: "Asia/Kathmandu" });

export function SupplierTourCard({ tour }: { tour: PublishedSupplierTour }) {
  const { content, destination } = tour;
  return <MarketplaceResultCard href={`/listings/${tour.id}/${tour.slug}`} title={content.title}
    location={destination.label} kind="Supplier listing" unit="guest" details={`${content.durationMinutes} min`}
    media={content.photos[0]} price={{ amountMinor: content.priceNpr * 100 }} />;
}

export function SupplierTourDetails({ content }: { content: SupplierTourContent }) {
  const dates = upcomingTourDates(content.dates);
  return <div className="space-y-6">
    <ProductGallery title={content.title} photos={content.photos} />
    <p className="max-w-prose whitespace-pre-line wrap-anywhere">{content.description}</p>
    <dl className="grid gap-4 rounded-xl border bg-card p-4 sm:grid-cols-2">
      <div><dt className="text-label font-semibold">Price</dt><dd><PriceDisplay amountMinor={content.priceNpr * 100} unit="guest" /></dd></div>
      <div><dt className="text-label font-semibold">Duration and group size</dt><dd>{content.durationMinutes} minutes · Up to {content.maxGuests} guests</dd></div>
      <div><dt className="text-label font-semibold">Meeting point</dt><dd className="wrap-anywhere">{content.meetingPoint}</dd></div>
      <div><dt className="text-label font-semibold">Supplier-listed departure dates</dt><dd>{dates.length
        ? dates.map(date => dateFormat.format(new Date(`${date}T00:00:00Z`))).join(", ") : "No upcoming dates listed."}</dd></div>
    </dl>
    <Section aria-labelledby="supplier-tour-itinerary">
      <SectionHeading id="supplier-tour-itinerary" title="Itinerary" />
      <p className="mt-2 whitespace-pre-line wrap-anywhere">{content.itinerary}</p>
    </Section>
    <div className="grid gap-4 sm:grid-cols-2">
      <section className="space-y-2 rounded-xl border p-4"><h2 className="text-card-title font-title">What’s included</h2>
        <p className="whitespace-pre-line wrap-anywhere">{content.inclusions}</p></section>
      <section className="space-y-2 rounded-xl border p-4"><h2 className="text-card-title font-title">What’s excluded</h2>
        <p className="whitespace-pre-line wrap-anywhere">{content.exclusions}</p></section>
    </div>
  </div>;
}

export function SupplierTourDetail({ tour }: { tour: PublishedSupplierTour }) {
  return <div data-page="supplier-tour-detail">
    <Container className="space-y-5 py-section">
      <header className="space-y-2">
        <p className="text-label text-muted-foreground">{tour.destination.label} · Offered by {tour.supplier}</p>
        <h1 className="wrap-anywhere text-title font-title font-semibold">{tour.content.title}</h1>
        <p className="text-label text-muted-foreground">Online booking is currently unavailable.</p>
      </header>
      <section aria-labelledby="tour-inquiry" className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card p-4 sm:p-5">
        <div className="max-w-2xl space-y-1">
          <h2 id="tour-inquiry" className="text-card-title font-title">Plan your own itinerary</h2>
          <p className="text-label text-muted-foreground">Start a private tour request for {tour.destination.label}. Add your trip details and share them for anonymous quotes when submission is available.</p>
        </div>
        <Button asChild><a href={publicPlanHref(newRequestPath, { destination: tour.destination.id, service: "tours-experiences" })}>Plan a tour inquiry</a></Button>
      </section>
      <SupplierTourDetails content={tour.content} />
    </Container>
  </div>;
}
