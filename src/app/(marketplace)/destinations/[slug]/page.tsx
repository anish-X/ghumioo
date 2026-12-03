import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { destinationHref, destinations, getDestination } from "@/config/destinations";
import { normalizeMarketplaceQuery } from "@/config/marketplace-navigation";
import { DestinationDiscovery } from "@/features/destinations/discovery";

interface DestinationPageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ q?: string | string[] }>;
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
  const { q } = await searchParams;
  const query = normalizeMarketplaceQuery(typeof q === "string" ? q : "");
  return <DestinationDiscovery destination={destination} query={query} />;
}
