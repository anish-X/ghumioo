import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Container } from "@/components/layout/layout";
import { MarketplaceStatus } from "@/components/marketplace/shell/marketplace-status";
import { Button } from "@/components/ui/button";
import { marketplaceLinks } from "@/config/marketplace-navigation";
import { charterPath } from "@/features/catalogue/charters/search";
import { readCharterQuotation } from "@/features/catalogue/charters/quotation";
import { formatTransportDate } from "@/features/catalogue/transport/search";
import { charterPlaces, charterServices } from "@/server/listings/charters";

export const metadata: Metadata = {
  title: "Travel Bidding · Ghumioo",
  alternates: { canonical: marketplaceLinks.quotations.href },
  robots: { index: false, follow: true },
};

const itineraryLabels = {
  "one-way": "One-way", return: "Return trip", "multi-day": "Multi-day trip", "multiple-stops": "Multiple stops",
};

export default async function TravelBiddingPage({ searchParams }: PageProps<"/custom-trips">) {
  const { label: title, description } = marketplaceLinks.quotations;
  const context = readCharterQuotation(await searchParams, charterPlaces, charterServices);
  if (!context) return <MarketplaceStatus title={title} description={description} />;

  const location = (id: string) => charterPlaces.find((place) => place.id === id)?.label ?? "To be decided";
  const source = charterServices.find(({ id }) => id === context.sourceListingId);
  return (
    <Container>
      <section className="max-w-2xl space-y-4 py-section">
        <header className="space-y-2">
          <h1 className="text-title font-bold tracking-tight">{title}</h1>
          <p className="text-body text-muted-foreground">{description}</p>
        </header>
        <section aria-labelledby="charter-context" className="space-y-3 rounded-xl border bg-card p-4 sm:p-5">
          <h2 id="charter-context" className="text-card-title font-title">Your charter planning details</h2>
          <p className="text-label text-muted-foreground">Request submission is not available yet. You’ll be able to add stops, return or multi-day plans, and notes when requests open.</p>
          <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] gap-2 text-label">
            <dt>Category</dt><dd>Bus Rentals</dd>
            <dt>Pickup</dt><dd>{location(context.origin)}</dd>
            <dt>Drop-off</dt><dd>{location(context.destination)}</dd>
            {context.fromDate && <><dt>Departure date</dt><dd>{formatTransportDate(context.fromDate)}</dd></>}
            {context.fromTime && <><dt>Preferred pickup</dt><dd>{context.fromTime} Nepal time</dd></>}
            <dt>Group size</dt><dd>{context.passengers} {context.passengers === 1 ? "passenger" : "passengers"}</dd>
            <dt>Luggage</dt><dd>{context.bags} {context.bags === 1 ? "bag" : "bags"}</dd>
            {context.vehicle && <><dt>Vehicle preference</dt><dd className="capitalize">{context.vehicle}</dd></>}
            {context.itinerary && <><dt>Itinerary</dt><dd>{itineraryLabels[context.itinerary]}</dd></>}
            {source && <><dt>Charter example</dt><dd>{source.title}</dd></>}
          </dl>
        </section>
        <Button asChild variant="outline"><Link href={charterPath}><ArrowLeft aria-hidden /> Back to Bus Rentals</Link></Button>
      </section>
    </Container>
  );
}
