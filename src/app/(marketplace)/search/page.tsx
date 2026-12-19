import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, MapPin } from "lucide-react";
import { Container } from "@/components/layout/layout";
import { MarketplaceResultCard, type PriceDisplayProps } from "@/components/marketplace/listing-cards";
import { EmptyState } from "@/components/states/states";
import { cn } from "@/lib/utils";
import {
  findMarketplaceResults, marketplaceDestinationResults, marketplaceSearchLabels, normalizeMarketplaceQuery, type MarketplaceSearchResult,
} from "@/config/marketplace-navigation";
import { canonicalListings, listingHref } from "@/server/listings/catalogue";
import { marketplaceSearchListings } from "@/server/marketplace/search-index";
import { isPublishedSupplierTour, readPublishedSupplierListings, type PublishedSupplierListing } from "@/server/listings/public-supplier-listings";
import { getDestination } from "@/config/destinations";
import { categories, type CategoryId } from "@/config/categories";
import { SupplierCataloguePages } from "@/features/listings/supplier-catalogue-pages";
import { SupplierListingCard } from "@/features/listings/supplier-listing-detail";
import { SupplierTourCard } from "@/features/listings/supplier-tour-detail";

export const metadata: Metadata = { title: "Search · Ghumioo", robots: { index: false, follow: true } };

interface SearchPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const titles = {
  destination: "Destinations", category: "Categories", experience: "Experiences", attraction: "Attraction tickets",
  "club-ticket": "Club tickets", "mela-ticket": "Mela tickets", "event-ticket": "Event tickets",
  stay: "Stays", transport: "Transport", rental: "Rentals", charter: "Bus charters", pool: "Pools", wellness: "Spa & wellness",
} satisfies Record<MarketplaceSearchResult["kind"], string>;

const products = new Map(canonicalListings.map((listing) => [listing.id, listing]));
const priceUnits = {
  experience: "guest", ticket: "ticket", stay: "room per night", rental: "vehicle per day",
  transport: "vehicle / one-way trip", charter: "charter trip",
} satisfies Record<Exclude<(typeof canonicalListings)[number]["family"], "leisure">, PriceDisplayProps["unit"]>;

const supplierSearchKinds = {
  "tours-experiences": "experience", adventure: "experience", wildlife: "experience",
  "attraction-tickets": "attraction", "club-tickets": "club-ticket", "mela-tickets": "mela-ticket", "event-tickets": "event-ticket",
  "hotels-stays": "stay", transport: "transport", "bus-rentals": "charter",
  "self-drive-cars": "rental", "bike-scooter-rentals": "rental", "swimming-pools": "pool", "spa-wellness": "wellness",
} as const satisfies Record<CategoryId, MarketplaceSearchResult["kind"]>;

function SearchMatch({ result, supplierListing, showSamples }: {
  result: MarketplaceSearchResult; supplierListing?: PublishedSupplierListing; showSamples: boolean;
}) {
  if (supplierListing) return isPublishedSupplierTour(supplierListing)
    ? <SupplierTourCard tour={supplierListing} /> : <SupplierListingCard listing={supplierListing} />;
  const { kind, id, route, name } = result;
  const label = marketplaceSearchLabels[kind];
  const linkLabel = `${name} ${label}`;
  const product = kind === "destination" || kind === "category" ? undefined : products.get(id);
  if (!product) {
    return (
      <Link href={route} className="focus-ring flex min-h-20 items-center gap-3 rounded-lg border bg-card p-4 hover:border-input">
        {kind === "destination" && <MapPin className="size-5 shrink-0 text-primary" aria-hidden />}
        <span className="min-w-0 flex-1 wrap-anywhere">
          <span className="block font-semibold">{name}</span>{" "}
          <span className="block text-meta text-muted-foreground">{label}</span>
        </span>
        <ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </Link>
    );
  }

  const location = "routes" in product
    ? `${product.routes[0].origin.label} → ${product.routes[0].destination.label}`
    : product.destination.label;
  const media = product.family === "rental" ? product.photos[0]
    : product.family === "charter" || product.family === "transport" ? product.media
      : product.family === "experience" ? product.cardPhoto ?? product.gallery[0] : product.source.media;
  const unit = product.family === "leisure"
    ? (product.source.kind === "pool" ? "adult admission" : "participant")
    : priceUnits[product.family];
  const details = product.family === "experience" ? product.source.duration
    : product.family === "ticket" ? product.source.admission
      : product.family === "rental" ? product.source.transmission : undefined;

  return <MarketplaceResultCard href={route} title={name} linkLabel={linkLabel}
    kind={product.category.id === "tours-experiences" ? "Sample experience" : showSamples ? "Sample listing" : label}
    unit={unit} details={details} location={location} media={media} price={{ amountMinor: product.source.amountMinor, comparison: true }} />;
}

export default async function MarketplaceSearchPage({ searchParams }: SearchPageProps) {
  const raw = await searchParams;
  const { q, type, kind, sort, supplierAfter } = raw;
  const query = normalizeMarketplaceQuery(typeof q === "string" ? q : "");
  const placesOnly = type === "destination";
  const sortByName = sort === "name";
  const words = query.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const selected = Object.keys(titles).find(entry => entry === kind) as MarketplaceSearchResult["kind"] | undefined;
  const supplierCategories = selected ? categories.filter(({ id }) => supplierSearchKinds[id] === selected).map(({ id }) => id) : undefined;
  const supplierPage = !placesOnly && words.length && supplierCategories?.length !== 0 ? await readPublishedSupplierListings({
    words, categories: supplierCategories, order: sortByName ? "name" : undefined,
    after: typeof supplierAfter === "string" ? supplierAfter : undefined,
  }) : { listings: [], enabled: false };
  const supplierListings = supplierPage.listings;
  const supplierMatches = new Map(supplierListings.map(listing => [listing.id, listing]));
  const matches = findMarketplaceResults(query, [...supplierListings.map(listing => ({
    kind: supplierSearchKinds[listing.category], id: listing.id, name: listing.content.title, route: listingHref(listing),
    keywords: [listing.destination.label, listing.destination.region, listing.content.description, listing.supplier,
      "details" in listing.content ? getDestination(String(listing.content.details.origin))?.label : undefined,
      categories.find(category => category.id === listing.category)?.name,
      ...("details" in listing.content ? Object.values(listing.content.details) : [])].join(" "),
  })), ...marketplaceSearchListings]);
  const types = [...new Set([...matches.map((result) => result.kind), ...(!placesOnly && selected ? [selected] : [])])];
  const filtered = placesOnly
    ? (query ? matches.filter(({ kind }) => kind === "destination") : marketplaceDestinationResults)
    : selected ? matches.filter(({ kind }) => kind === selected) : matches;
  const results = sortByName ? [...filtered].sort((a, b) => a.name.localeCompare(b.name, "en-NP")) : filtered;
  const placeMatches = results.filter(({ kind }) => kind === "destination");
  const otherMatches = results.filter(({ kind }) => kind !== "destination");
  const hasPlacesAndProducts = placeMatches.length > 0 && otherMatches.some(({ kind }) => kind !== "category");
  const showSamples = results.some(({ id }) => supplierMatches.has(id));
  const resultItems = (entries: readonly MarketplaceSearchResult[]) => entries.map((result) => (
    <li key={`${result.kind}-${result.id}`} className="min-w-0"><SearchMatch result={result} supplierListing={supplierMatches.get(result.id)} showSamples={showSamples} /></li>
  ));

  function searchHref(nextKind: string | undefined, nameOrder = sortByName) {
    const next = new URLSearchParams();
    if (query) next.set("q", query);
    if (placesOnly) next.set("type", "destination");
    if (nextKind) next.set("kind", nextKind);
    if (nameOrder) next.set("sort", "name");
    return `/search${next.size ? `?${next}` : ""}`;
  }

  return (
    <div data-page="global-search" className="bg-muted">
      <section aria-labelledby="global-results-title" className="border-b bg-background">
        <Container className="pt-6 sm:pt-8">
          <h1 id="global-results-title" className="wrap-anywhere text-title font-semibold tracking-tight">
            {placesOnly ? "Destinations in Nepal" : query ? `Results for “${query}”` : "Search Ghumioo"}
          </h1>
          {!placesOnly && types.length > 0 ? (
            <nav aria-label="Result types" className="mt-2 flex gap-x-5 overflow-x-auto overscroll-x-contain sm:mt-3 sm:gap-x-7">
              {[undefined, ...types].map((entry) => (
                <Link key={entry ?? "all"} href={searchHref(entry)} aria-current={selected === entry ? "page" : undefined}
                  className="focus-ring inline-flex min-h-touch shrink-0 items-center border-b-2 border-transparent text-label font-medium text-muted-foreground hover:text-primary focus-visible:outline-offset-[-3px] aria-[current=page]:border-primary aria-[current=page]:font-semibold aria-[current=page]:text-primary">
                  {entry ? titles[entry] : "All"}
                </Link>
              ))}
            </nav>
          ) : <p className="pb-5 pt-2 text-label text-muted-foreground">
            {placesOnly ? "Discover places to go across Nepal." : "Find destinations, activities, stays and ways to get there."}
          </p>}
        </Container>
      </section>
      <Container className="min-h-72 space-y-4 pb-section pt-4 sm:space-y-5 sm:pt-5">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-lg bg-card px-3 py-2 sm:px-4">
          <p className="text-label font-semibold">{results.length} {results.length === 1 ? "result" : "results"}{supplierPage.enabled && (supplierPage.next || supplierAfter) ? " on this page" : ""}
            {!placesOnly && <span className="ml-2 inline-block text-meta font-normal text-muted-foreground">
              {showSamples ? "Sample listings use example prices and terms" : "Example prices and terms"}
            </span>}
          </p>
          {results.length > 1 && (
            <div className="flex items-center gap-2">
              <span className="text-meta text-muted-foreground">{sortByName ? "Name A–Z" : "Catalogue order"}</span>
              <Link href={searchHref(selected || undefined, !sortByName)}
                className="focus-ring inline-flex min-h-touch items-center rounded-md px-2 text-label font-medium text-link hover:bg-muted">
                {sortByName ? "Sort by catalogue order" : "Sort by name"}
              </Link>
            </div>
          )}
        </div>
        {results.length > 0 ? (
          hasPlacesAndProducts ? (
            <ul aria-label="Search matches" className="grid items-start gap-4 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-5">
              <li className="rounded-lg bg-card p-3">
                <h2 className="mb-2 text-label font-semibold">Matching destinations</h2>
                <ul className="grid gap-2">{resultItems(placeMatches)}</ul>
              </li>
              <li className="min-w-0">
                <ul aria-label="Catalogue matches" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5">
                  {resultItems(otherMatches)}
                </ul>
              </li>
            </ul>
          ) : (
            <ul aria-label="Search matches" className={cn("grid gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5",
              selected && selected !== "destination" && matches.some(({ kind }) => kind === "destination") && "lg:mr-[14.25rem]")}>
              {resultItems(results)}
            </ul>
          )
        ) : (
          <EmptyState heading="h2" title="No matches found" description={placesOnly
            ? "Try a place such as Bhaktapur or Pokhara."
            : "Try a place such as Bhaktapur or a listing such as Phewa lakeside walk."} />
        )}
        {supplierPage.enabled && <SupplierCataloguePages path="/search" query={raw} next={supplierPage.next} unavailable={supplierPage.unavailable} />}
      </Container>
    </div>
  );
}
