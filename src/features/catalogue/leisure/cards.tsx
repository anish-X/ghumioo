import { ExperienceCard, TicketCard } from "@/components/marketplace/listing-cards";
import type { LeisureProduct } from "@/server/listings/leisure";

export function LeisureCard({ listing, href }: { listing: LeisureProduct; href: string }) {
  const { source, destination, classification } = listing;
  const props = {
    title: source.title, href, location: `${source.area} · ${destination.label}`,
    media: source.media, price: { amountMinor: source.amountMinor },
  };

  return source.kind === "pool" ? (
    <TicketCard {...props} ticketType={classification.label} admission={`${listing.package.label} · Adult rate`} />
  ) : (
    <ExperienceCard {...props} discovery experienceType={classification.label} duration={`${source.duration} minutes`} />
  );
}
