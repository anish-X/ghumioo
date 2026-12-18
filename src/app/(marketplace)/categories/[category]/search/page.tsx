import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { categories, isLeisureCategory, isMobilityCategory, isTicketBatchCategory } from "@/config/categories";
import { experienceFixtures } from "@/data/fixtures/experiences/catalogue";
import { ExperienceResults } from "@/features/catalogue/experiences/results";
import { StayResults, stayDescription } from "@/features/catalogue/stays/pages";
import { ticketFixtures } from "@/data/fixtures/tickets/catalogue";
import { TicketResults } from "@/features/catalogue/tickets/pages";
import { mobilityFixtures } from "@/data/fixtures/mobility/catalogue";
import { CharterResults } from "@/features/catalogue/charters/pages";
import { leisureFixtures } from "@/data/fixtures/leisure/catalogue";
import { LeisureResults } from "@/features/catalogue/leisure/pages";
import { TransportResults } from "@/features/catalogue/transport/pages";
import { RentalResults } from "@/features/catalogue/rentals/pages";
import { isPublishedSupplierTour, readPublishedSupplierListings } from "@/server/listings/public-supplier-listings";
import { SupplierListingSection } from "@/features/listings/supplier-listing-detail";
import { findCategorySupplierListings } from "@/features/listings/supplier-listing-search";

type SearchPageProps = PageProps<"/categories/[category]/search">;

async function getCategory(params: SearchPageProps["params"]) {
  const { category } = await params;
  const entry = categories.find(({ id }) => id === category);
  if (!entry) notFound();
  return entry;
}

export async function generateMetadata({ params }: SearchPageProps): Promise<Metadata> {
  const category = await getCategory(params);
  return {
    title: `${category.name} search · Ghumioo`,
    description: isLeisureCategory(category) ? leisureFixtures[category.id].metadataDescription
      : isMobilityCategory(category) ? mobilityFixtures[category.id].metadataDescription
      : isTicketBatchCategory(category) ? ticketFixtures[category.id].metadataDescription
      : category.template === "stay" ? stayDescription : experienceFixtures[category.id].metadataDescription,
    robots: { index: false, follow: true },
  };
}

export default async function CategorySearchPage({ params, searchParams }: SearchPageProps) {
  const category = await getCategory(params);
  const published = await readPublishedSupplierListings(category.id);
  const supplierTours = published.filter(isPublishedSupplierTour);
  const otherListings = published.filter(listing => !isPublishedSupplierTour(listing));
  const query = await searchParams;
  const matches = findCategorySupplierListings(otherListings, query);
  const supplierListings = matches.length > 0
    ? <SupplierListingSection category={category} listings={matches} results sampleFilters={category.id !== "hotels-stays" && Boolean(query.filter)} />
    : undefined;

  if (category.id === "transport") return <TransportResults supplierListings={supplierListings} publishedListings={otherListings} searchParams={query} />;
  if (category.template === "rental") return <RentalResults supplierListings={supplierListings} publishedListings={otherListings} category={category} searchParams={query} />;

  if (isLeisureCategory(category)) {
    return <LeisureResults supplierListings={supplierListings} publishedListings={otherListings} category={category} content={leisureFixtures[category.id]} searchParams={query} />;
  }

  if (category.id === "bus-rentals") return <CharterResults supplierListings={supplierListings} publishedListings={otherListings} searchParams={query} />;

  if (isTicketBatchCategory(category)) {
    return <TicketResults supplierListings={supplierListings} publishedListings={otherListings} category={category} content={ticketFixtures[category.id]} searchParams={query} />;
  }

  if (category.template === "stay") return <StayResults supplierListings={supplierListings} publishedListings={otherListings} category={category} searchParams={query} />;

  return (
    <ExperienceResults
      category={category}
      content={experienceFixtures[category.id]}
      searchParams={query}
      supplierTours={supplierTours}
      publishedListings={otherListings}
      supplierListings={supplierListings}
    />
  );
}
