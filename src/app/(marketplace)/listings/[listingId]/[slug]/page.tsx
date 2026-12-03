import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { TourDetail } from "@/features/listings/tour-detail";
import { findListingById, listingHref, tourListings } from "@/server/listings/catalogue";

type Props = PageProps<"/listings/[listingId]/[slug]">;

export function generateStaticParams() {
  return tourListings.map(({ id, slug }) => ({ listingId: id, slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const listing = findListingById((await params).listingId);
  if (!listing) return {};
  return {
    title: `${listing.source.title} · Ghumioo`,
    description: listing.source.description,
    alternates: { canonical: listingHref(listing) },
    robots: { index: false, follow: true },
  };
}

export default async function ListingDetailPage({ params }: Props) {
  const { listingId, slug } = await params;
  const listing = findListingById(listingId);
  if (!listing) notFound();
  if (slug !== listing.slug) permanentRedirect(listingHref(listing));
  return <TourDetail listing={listing} />;
}
