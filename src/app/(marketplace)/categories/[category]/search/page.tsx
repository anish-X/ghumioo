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
import { readPublishedSupplierTours } from "@/server/listings/public-supplier-tours";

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

  if (category.id === "transport") return <TransportResults searchParams={await searchParams} />;
  if (category.template === "rental") return <RentalResults category={category} searchParams={await searchParams} />;

  if (isLeisureCategory(category)) {
    return <LeisureResults category={category} content={leisureFixtures[category.id]} searchParams={await searchParams} />;
  }

  if (category.id === "bus-rentals") return <CharterResults searchParams={await searchParams} />;

  if (isTicketBatchCategory(category)) {
    return <TicketResults category={category} content={ticketFixtures[category.id]} searchParams={await searchParams} />;
  }

  if (category.template === "stay") return <StayResults category={category} searchParams={await searchParams} />;

  return (
    <ExperienceResults
      category={category}
      content={experienceFixtures[category.id]}
      searchParams={await searchParams}
      supplierTours={category.id === "tours-experiences" ? await readPublishedSupplierTours() : []}
    />
  );
}
