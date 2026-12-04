import type { Metadata } from "next";
import Link from "next/link";
import { Container } from "@/components/layout/layout";
import { ArrowRight } from "lucide-react";
import { EmptyState } from "@/components/states/states";
import { findMarketplaceResults, marketplaceDestinationResults, marketplaceSearchLabels, normalizeMarketplaceQuery } from "@/config/marketplace-navigation";
import { marketplaceSearchListings } from "@/server/marketplace/search-index";

export const metadata: Metadata = { title: "Search · Ghumioo", robots: { index: false, follow: true } };

interface SearchPageProps {
  searchParams: Promise<{ q?: string | string[]; type?: string | string[] }>;
}

export default async function MarketplaceSearchPage({ searchParams }: SearchPageProps) {
  const { q, type } = await searchParams;
  const query = normalizeMarketplaceQuery(typeof q === "string" ? q : "");
  const placesOnly = type === "destination";
  const matches = findMarketplaceResults(query, marketplaceSearchListings);
  const results = placesOnly
    ? (query ? matches.filter(({ kind }) => kind === "destination") : marketplaceDestinationResults)
    : matches;

  return (
    <Container>
      <section className="max-w-(--container-search) space-y-5 py-section">
        <h1 className="text-title font-bold tracking-tight">{placesOnly ? "Destinations in Nepal" : "Search Ghumioo"}</h1>
        <div className="space-y-1 text-muted-foreground wrap-anywhere">
          {query && <p>Showing matches for <strong className="text-foreground">“{query}”</strong></p>}
          <p>{placesOnly ? "Discover places to go across Nepal." : "Find destinations, attractions, experiences, stays, transport services and marketplace categories."}</p>
        </div>
        {results.length > 0 ? (
          <ul aria-label="Search matches" className="divide-y rounded-xl border">
            {results.map(({ kind, id, name, route }) => (
              <li key={`${kind}-${id}`}>
                <Link href={route} className="flex min-h-control items-center justify-between gap-3 rounded-md px-4 text-label font-semibold hover:bg-accent">
                  {name}
                  <span className="ml-auto text-meta text-muted-foreground">{marketplaceSearchLabels[kind]}</span>
                  <ArrowRight className="size-4 shrink-0" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState heading="h2" title="No matches found" description={placesOnly
            ? "Try a place such as Bhaktapur or Pokhara."
            : "Try a place such as Bhaktapur or a listing such as Phewa lakeside walk."} />
        )}
      </section>
    </Container>
  );
}
