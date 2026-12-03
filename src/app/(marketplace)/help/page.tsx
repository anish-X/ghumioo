import type { Metadata } from "next";
import Link from "next/link";
import { Container } from "@/components/layout/layout";
import { marketplaceDestinationsHref, marketplaceLinks } from "@/config/marketplace-navigation";

export const metadata: Metadata = { title: "Help · Ghumioo" };

const topics = [
  {
    title: "Finding a place or experience",
    description: "Search for a place, a category or a listing by name. You can also browse all destinations.",
    link: { href: marketplaceDestinationsHref, label: "Browse destinations" },
  },
  {
    title: "Trips and bookings",
    description: "The current catalogue shows sample itineraries and rates. My Trips is where reservations will appear when booking opens.",
    link: marketplaceLinks.bookings,
  },
  {
    title: "Custom trip quotations",
    description: "Travel Bidding explains the planned process for requesting and comparing private supplier offers.",
    link: marketplaceLinks.quotations,
  },
];

export default function HelpPage() {
  return (
    <Container className="py-section">
      <h1 className="text-title font-bold tracking-tight">Help</h1>
      <p className="mt-2 text-muted-foreground">Find answers about browsing and planning your trip with Ghumioo.</p>
      <ul className="mt-6 max-w-2xl divide-y border-y">
        {topics.map(({ title, description, link }) => (
          <li key={title} className="space-y-2 py-4">
            <h2 className="text-card-title font-semibold">{title}</h2>
            <p className="text-label text-muted-foreground">{description}</p>
            <Link href={link.href} className="inline-flex min-h-touch items-center rounded-sm text-label font-semibold text-link hover:underline">
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </Container>
  );
}
