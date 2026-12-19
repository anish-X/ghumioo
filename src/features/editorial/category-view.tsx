import { CategoryQuoteBanner } from "@/components/travel-requests/quote-entry";
import { Container } from "@/components/layout/layout";
import { type Category, isLeisureCategory, isMobilityCategory, isTicketBatchCategory } from "@/config/categories";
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
import { SupplierCataloguePages } from "@/features/listings/supplier-catalogue-pages";
import { SupplierListingSection } from "@/features/listings/supplier-listing-detail";
import { categoryIntroDefaults, type CategoryContent } from "./contract";

export function categoryDefaults(category: Category): CategoryContent {
  if (isLeisureCategory(category) || isTicketBatchCategory(category)) {
    const content = isLeisureCategory(category) ? leisureFixtures[category.id] : ticketFixtures[category.id];
    return { heading: category.name, description: content.description, seoTitle: category.name, seoDescription: content.metadataDescription };
  }
  if (isMobilityCategory(category) || category.template === "stay") return {
    heading: category.name, description: categoryIntroDefaults[category.id], seoTitle: category.name,
    seoDescription: isMobilityCategory(category) ? mobilityFixtures[category.id].metadataDescription : stayDescription,
  };
  const content = experienceFixtures[category.id];
  return {
    heading: category.name, description: content.description, seoTitle: category.name, seoDescription: content.metadataDescription,
  };
}

export async function CategoryView({ category, editorial }: { category: Category; editorial?: CategoryContent }) {
  const { listings: published, unavailable } = await readPublishedSupplierListings({ categories: [category.id] });
  const supplierTours = published.filter(isPublishedSupplierTour);
  const otherListings = published.filter(listing => !isPublishedSupplierTour(listing));
  const supplierListings = unavailable
    ? <Container><SupplierCataloguePages path={category.route} query={{}} unavailable /></Container>
    : otherListings.length > 0 ? <SupplierListingSection category={category} listings={otherListings} /> : undefined;

  const withQuotes = (landing: React.ReactNode) => <>{landing}<Container className="pb-section"><CategoryQuoteBanner category={category.id} /></Container></>;

  if (category.id === "transport") return withQuotes(<TransportLanding supplierListings={supplierListings} publishedListings={otherListings} editorial={editorial} />);
  if (category.template === "rental") return <RentalLanding supplierListings={supplierListings} publishedListings={otherListings} category={category} editorial={editorial} />;

  if (isLeisureCategory(category)) {
    return <LeisureLanding supplierListings={supplierListings} publishedListings={otherListings} category={category} content={leisureFixtures[category.id]} editorial={editorial} />;
  }

  if (category.id === "bus-rentals") return withQuotes(<CharterLanding supplierListings={supplierListings} publishedListings={otherListings} editorial={editorial} />);

  if (isTicketBatchCategory(category)) return <TicketLanding supplierListings={supplierListings} publishedListings={otherListings} category={category} content={ticketFixtures[category.id]} editorial={editorial} />;

  if (category.template === "stay") return withQuotes(<StayLanding supplierListings={supplierListings} publishedListings={otherListings} category={category} editorial={editorial} />);

  const content = experienceFixtures[category.id];
  const credits = experiencePhotoCredits.filter(({ title }) => content.photoCredits.includes(title));
  const experience = <ExperienceLanding supplierListings={supplierListings} publishedListings={otherListings} category={category} content={content} credits={credits} supplierTours={supplierTours} editorial={editorial} />;
  return category.id === "tours-experiences" ? withQuotes(experience) : experience;
}
