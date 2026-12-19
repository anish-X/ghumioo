import { z } from "zod";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDestination } from "@/config/destinations";
import { normalizeMarketplaceQuery } from "@/config/marketplace-navigation";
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
import { isPublishedSupplierTour, readPublishedSupplierListings, type PublicListingCriteria, type PublicListingPage } from "@/server/listings/public-supplier-listings";
import { SupplierCataloguePages } from "@/features/listings/supplier-catalogue-pages";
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
  const query = await searchParams;
  const single = (key: string) => typeof query[key] === "string" ? query[key] : undefined;
  const origin = single("origin");
  const destination = single("destination");
  const date = single("date") || single("fromDate");
  const requestedSort = single("sort");
  const modes = { "nightly-asc": "price-asc", "nightly-desc": "price-desc", "price-asc": "price-asc",
    "price-desc": "price-desc", "duration-asc": "duration-asc" } as const;
  const order = Object.entries(modes).find(([key]) => key === requestedSort)?.[1];
  const criteria: PublicListingCriteria = {
    categories: [category.id], destination: getDestination(destination ?? "")?.id,
    origin: getDestination(origin ?? "")?.id, date: z.iso.date().safeParse(date).data,
    words: category.id !== "tours-experiences" && single("q") ? normalizeMarketplaceQuery(single("q") ?? "")
      .toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean) : undefined,
    order, after: single("supplierAfter"),
  };
  const validScope = (!origin || criteria.origin) && (!destination || criteria.destination) && (!date || criteria.date) &&
    !["origin", "destination", "date", "fromDate"].some(key => Array.isArray(query[key]));
  const [page, options]: [PublicListingPage, PublicListingPage] = await Promise.all([
    validScope ? readPublishedSupplierListings(criteria) : { listings: [], enabled: false },
    readPublishedSupplierListings({ categories: [category.id] }),
  ]);
  const supplierTours = page.listings.filter(isPublishedSupplierTour);
  const optionListings = [...new Map([...options.listings, ...page.listings].map(listing => [listing.id, listing])).values()];
  const otherListings = optionListings.filter(listing => !isPublishedSupplierTour(listing));
  const resultListings = page.listings.filter(listing => !isPublishedSupplierTour(listing));
  const matches = findCategorySupplierListings(resultListings, query);
  const pagination = page.enabled && (page.next || page.unavailable || criteria.after)
    ? <SupplierCataloguePages path={category.searchRoute} query={query} next={page.next} unavailable={page.unavailable} /> : undefined;
  const supplierListings = (matches.length > 0 || pagination) ? <>
    <SupplierListingSection category={category} listings={matches} results sampleFilters={category.id !== "hotels-stays" && Boolean(query.filter)} />
    {pagination}
  </> : undefined;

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
      supplierTourOptions={optionListings.filter(isPublishedSupplierTour)}
      publishedListings={otherListings}
      supplierListings={supplierListings}
    />
  );
}
