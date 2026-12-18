import Link from "next/link";
import { Container } from "@/components/layout/layout";
import { marketplaceDestinationsHref, marketplaceLinks } from "@/config/marketplace-navigation";
import { helpDefaults, helpTopicKeys, type HelpContent } from "./contract";

const destinations = {
  finding: marketplaceDestinationsHref,
  trips: marketplaceLinks.bookings.href,
  quotations: marketplaceLinks.quotations.href,
};

export function HelpView({ editorial = helpDefaults }: { editorial?: HelpContent }) {
  return (
    <Container className="py-section">
      <h1 className="wrap-anywhere text-title font-bold tracking-tight">{editorial.heading}</h1>
      <p className="mt-2 wrap-anywhere text-muted-foreground">{editorial.description}</p>
      <ul className="mt-6 max-w-2xl divide-y border-y">
        {helpTopicKeys.map(key => {
          const { title, description, label } = editorial[key];
          return <li key={key} className="space-y-2 py-4">
            <h2 className="wrap-anywhere text-card-title font-semibold">{title}</h2>
            <p className="wrap-anywhere text-label text-muted-foreground">{description}</p>
            <Link href={destinations[key]} className="inline-flex min-h-touch items-center rounded-sm text-label font-semibold text-link hover:underline">
              {label}
            </Link>
          </li>;
        })}
      </ul>
    </Container>
  );
}
