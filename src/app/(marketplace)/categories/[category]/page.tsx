import { CategoryQuoteBanner } from "@/components/travel-requests/quote-entry";
import { Container } from "@/components/layout/layout";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { categories, isLeisureCategory, isMobilityCategory, isTicketBatchCategory } from "@/config/categories";
import { experienceFixtures, experiencePhotoCredits } from "@/data/fixtures/experiences/catalogue";
import { ExperienceLanding } from "@/features/catalogue/experiences/landing";
import { StayLanding, stayDescription } from "@/features/catalogue/stays/pages";
import { ticketFixtures } from "@/data/fixtures/tickets/catalogue";
import { TicketLanding } from "@/features/catalogue/tickets/pages";
import { mobilityFixtures } from "@/data/fixtures/mobility/catalogue";
import { CharterLanding } from "@/features/catalogue/charters/pages";
import { leisureFixtures } from "@/data/fixtures/leisure/catalogue";
import { LeisureLanding } from "@/features/catalogue/leisure/pages";
import { TransportLanding } from "@/features/catalogue/transport/pages";
import { RentalLanding } from "@/features/catalogue/rentals/pages";
import { isPublishedSupplierTour, readPublishedSupplierListings } from "@/server/listings/public-supplier-listings";
import { SupplierListingSection } from "@/features/listings/supplier-listing-detail";

type CategoryPageProps = PageProps<"/categories/[category]">;

export const dynamicParams = false;

export function generateStaticParams() {
  return categories.map(({ id }) => ({ category: id }));
}

async function getCategory(params: CategoryPageProps["params"]) {
  const { category } = await params;
  const entry = categories.find(({ id }) => id === category);
  if (!entry) notFound();
  return entry;
}

export async function generateMetadata({ params }: CategoryPageProps): Promise<Metadata> {
  const category = await getCategory(params);
  const title = `${category.name} · Ghumioo`;

  const description = isLeisureCategory(category) ? leisureFixtures[category.id].metadataDescription
      : isMobilityCategory(category) ? mobilityFixtures[category.id].metadataDescription
      : isTicketBatchCategory(category) ? ticketFixtures[category.id].metadataDescription
      : category.template === "stay" ? stayDescription : experienceFixtures[category.id].metadataDescription;
  return {
    title,
    description,
    alternates: { canonical: category.route },
    openGraph: { title, description, type: "website", locale: "en_NP" },
  };
}

export default async function CategoryPage({ params }: CategoryPageProps) {
  const category = await getCategory(params);
  const published = await readPublishedSupplierListings(category.id);
  const supplierTours = published.filter(isPublishedSupplierTour);
  const otherListings = published.filter(listing => !isPublishedSupplierTour(listing));
  const supplierListings = otherListings.length > 0
    ? <SupplierListingSection category={category} listings={otherListings} />
    : undefined;

  const withQuotes = (landing: React.ReactNode) => <>{landing}<Container className="pb-section"><CategoryQuoteBanner category={category.id} /></Container></>;

  if (category.id === "transport") return withQuotes(<TransportLanding supplierListings={supplierListings} publishedListings={otherListings} />);
  if (category.template === "rental") return <RentalLanding supplierListings={supplierListings} publishedListings={otherListings} category={category} />;

  if (isLeisureCategory(category)) {
    return <LeisureLanding supplierListings={supplierListings} publishedListings={otherListings} category={category} content={leisureFixtures[category.id]} />;
  }

  if (category.id === "bus-rentals") return withQuotes(<CharterLanding supplierListings={supplierListings} publishedListings={otherListings} />);

  if (isTicketBatchCategory(category)) return <TicketLanding supplierListings={supplierListings} publishedListings={otherListings} category={category} content={ticketFixtures[category.id]} />;

  if (category.template === "stay") return withQuotes(<StayLanding supplierListings={supplierListings} publishedListings={otherListings} category={category} />);

  const content = experienceFixtures[category.id];
  const credits = experiencePhotoCredits.filter(({ title }) => content.photoCredits.includes(title));
  const experience = <ExperienceLanding supplierListings={supplierListings} publishedListings={otherListings} category={category} content={content} credits={credits} supplierTours={supplierTours} />;
  return category.id === "tours-experiences" ? withQuotes(experience) : experience;
}
