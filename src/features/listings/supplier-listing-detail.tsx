import { Container, Section, SectionHeading } from "@/components/layout/layout";
import { DiscoveryProducts } from "@/components/marketplace/discovery-layout";
import { MarketplaceResultCard, PriceDisplay } from "@/components/marketplace/listing-cards";
import { ResultsGrid } from "@/components/search/results-layout";
import { categories, type Category } from "@/config/categories";
import { getDestination } from "@/config/destinations";
import { listingHref } from "@/server/listings/catalogue";
import type { PublishedCategoryListing } from "@/server/listings/public-supplier-listings";
import { ProductGallery } from "./product-gallery";
import { supplierListingTemplates, type OtherSupplierCategory, type OtherSupplierContent } from "./supplier-listing";
import { upcomingTourDates } from "./supplier-tour";

const dateFormat = new Intl.DateTimeFormat("en-NP", { dateStyle: "medium", timeZone: "Asia/Kathmandu" });

export function SupplierListingCard({ listing }: { listing: PublishedCategoryListing }) {
  const { content, destination, category } = listing;
  const origin = typeof content.details.origin === "string" ? getDestination(content.details.origin)?.label : undefined;
  return <MarketplaceResultCard href={listingHref(listing)} title={content.title}
    location={origin ? `${origin} → ${destination.label}` : destination.label} kind="Supplier listing"
    unit={supplierListingTemplates[category].unit} media={content.photos[0]} price={{ amountMinor: content.priceNpr * 100 }} />;
}

export function SupplierListingSection({ category, listings, results, sampleFilters }: {
  category: Category; listings: readonly PublishedCategoryListing[]; results?: boolean; sampleFilters?: boolean;
}) {
  if (!listings.length) return null;
  if (!results) return <DiscoveryProducts title="Supplier listings" description="The other collections on this page show sample listings." href={category.searchRoute}>
    {listings.slice(0, 4).map(listing => <SupplierListingCard key={listing.id} listing={listing} />)}
  </DiscoveryProducts>;
  return <Section aria-labelledby="supplier-listing-results">
    <SectionHeading id="supplier-listing-results" title="Supplier listings" compact
      description={sampleFilters ? "The selected catalogue filters apply to the samples below." : undefined} />
    <ResultsGrid>{listings.map(listing => <SupplierListingCard key={listing.id} listing={listing} />)}</ResultsGrid>
  </Section>;
}

export function SupplierListingDetails({ category, content }: { category: OtherSupplierCategory; content: OtherSupplierContent }) {
  const template = supplierListingTemplates[category];
  const available = upcomingTourDates(content.dates);
  return <div className="space-y-5">
    <ProductGallery title={content.title} photos={content.photos} />
    <p className="max-w-prose whitespace-pre-line wrap-anywhere">{content.description}</p>
    <dl className="grid gap-4 rounded-xl border bg-card p-4 sm:grid-cols-2">
      <div><dt className="text-label font-semibold">Price</dt>
        <dd><PriceDisplay amountMinor={content.priceNpr * 100} unit={template.unit} /></dd></div>
      <div><dt className="text-label font-semibold">{template.dateLabel}</dt>
        <dd>{available.length ? available.map(date => dateFormat.format(new Date(`${date}T00:00:00Z`))).join(", ") : "No upcoming dates listed."}</dd></div>
      {template.fields.map(field => {
        const value = content.details[field.key];
        const display = field.kind === "destination" ? getDestination(String(value))?.label
          : field.kind === "choice" ? field.options[String(value)]
            : field.key === "deposit" ? `NPR ${Number(value).toLocaleString("en-IN")}` : value;
        return <div key={field.key} className={field.kind === "notes" ? "sm:col-span-2" : undefined}>
          <dt className="text-label font-semibold">{field.label}</dt>
          <dd className="whitespace-pre-line wrap-anywhere">{display}</dd>
        </div>;
      })}
    </dl>
  </div>;
}

export function SupplierListingDetail({ listing }: { listing: PublishedCategoryListing }) {
  const category = categories.find(entry => entry.id === listing.category);
  return <Container className="space-y-5 py-section" data-page="supplier-listing-detail">
    <header className="space-y-2">
      <p className="text-label text-muted-foreground">{category?.name} · {listing.destination.label} · Offered by {listing.supplier}</p>
      <h1 className="wrap-anywhere text-title font-title font-semibold">{listing.content.title}</h1>
      <p className="text-label text-muted-foreground">Online booking is currently unavailable.</p>
    </header>
    <SupplierListingDetails category={listing.category} content={listing.content} />
  </Container>;
}
