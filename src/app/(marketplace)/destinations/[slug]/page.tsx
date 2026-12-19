import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { destinationHref, destinations, getDestination } from "@/config/destinations";
import { findMarketplaceCategories, normalizeMarketplaceQuery } from "@/config/marketplace-navigation";
import { readPublishedSupplierListings } from "@/server/listings/public-supplier-listings";
import { DestinationDiscovery } from "@/features/destinations/discovery";

interface DestinationPageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ q?: string | string[]; supplierAfter?: string | string[] }>;
}

export const dynamicParams = false;

export function generateStaticParams() {
  return destinations.map(({ id }) => ({ slug: id }));
}

export async function generateMetadata({ params }: DestinationPageProps): Promise<Metadata> {
  const destination = getDestination((await params).slug);
  if (!destination) notFound();
  return {
    title: `${destination.label} · Ghumioo`,
    description: `Explore things to do, stays and travel options in ${destination.label}, Nepal.`,
    alternates: { canonical: destinationHref(destination.id) },
    robots: { index: false, follow: true },
  };
}

export default async function DestinationPage({ params, searchParams }: DestinationPageProps) {
  const destination = getDestination((await params).slug);
  if (!destination) notFound();
  const raw = await searchParams;
  const { q, supplierAfter } = raw;
  const query = normalizeMarketplaceQuery(typeof q === "string" ? q : "");
  const words = query.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const page = !query || words.length ? await readPublishedSupplierListings({
    origin: destination.id, words, categoryMatches: query ? findMarketplaceCategories(query).map(({ id }) => id) : undefined,
    after: typeof supplierAfter === "string" ? supplierAfter : undefined,
  }) : { listings: [] };
  return <DestinationDiscovery destination={destination} query={query} supplierPage={page} raw={raw} />;
}
