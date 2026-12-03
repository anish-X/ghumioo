import type { Metadata } from "next";
import Link from "next/link";
import { Container } from "@/components/layout/layout";
import { ArrowRight } from "lucide-react";
import { EmptyState } from "@/components/states/states";
import { findMarketplaceResults, normalizeMarketplaceQuery } from "@/config/marketplace-navigation";

export const metadata: Metadata = { title: "Search · Ghumioo", robots: { index: false, follow: true } };

interface SearchPageProps {
  searchParams: Promise<{ q?: string | string[] }>;
}

export default async function MarketplaceSearchPage({ searchParams }: SearchPageProps) {
  const { q } = await searchParams;
  const query = normalizeMarketplaceQuery(typeof q === "string" ? q : "");
  const results = findMarketplaceResults(query);

  return (
    <Container>
      <section className="max-w-(--container-search) space-y-5 py-section">
        <h1 className="text-title font-bold tracking-tight">Search destinations and categories</h1>
        <div className="space-y-1 text-muted-foreground wrap-anywhere">
          {query && <p>Showing matches for <strong className="text-foreground">“{query}”</strong></p>}
          <p>Find a destination or browse a marketplace category.</p>
        </div>
        {results.length > 0 ? (
          <ul aria-label="Search matches" className="divide-y rounded-xl border">
            {results.map(({ kind, id, name, route }) => (
              <li key={`${kind}-${id}`}>
                <Link href={route} className="flex min-h-control items-center justify-between gap-3 rounded-md px-4 text-label font-semibold hover:bg-accent">
                  {name}
                  <span className="ml-auto text-meta text-muted-foreground">{kind === "destination" ? "Destination" : "Category"}</span>
                  <ArrowRight className="size-4 shrink-0" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState heading="h2" title="No matching destinations or categories" description="Try a place such as Bhaktapur or a category such as hotels." />
        )}
      </section>
    </Container>
  );
}
