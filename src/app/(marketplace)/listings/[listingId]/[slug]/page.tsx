import { LeisureDetail } from "@/features/listings/leisure-detail";
import { leisurePreferenceHref, readLeisurePreference } from "@/features/catalogue/leisure/selection";
import { CharterDetail } from "@/features/listings/charter-detail";
import { charterDetailRoute, readCharterPreference } from "@/features/catalogue/charters/search";
import { charterPlanningHref, readCharterItinerary } from "@/features/catalogue/charters/quotation";
import { charterPlaces } from "@/server/listings/charters";
import { RentalDetail } from "@/features/listings/rental-detail";
import { readRentalFacets, readRentalSelection, rentalHref } from "@/features/catalogue/rentals/search";
import type { Metadata, Viewport } from "next";
import { mobilityFixtures } from "@/data/fixtures/mobility/catalogue";
import { notFound, permanentRedirect } from "next/navigation";
import { experiencePreferenceHref, readExperiencePreference } from "@/features/catalogue/experiences/packages";
import { readTicketPreference, ticketPreferenceHref } from "@/features/catalogue/tickets/packages";
import { readStayPreference, stayPreferenceHref } from "@/features/catalogue/stays/preferences";
import { stayDestinationIds } from "@/features/catalogue/stays/listings";
import { StayDetail } from "@/features/listings/stay-detail";
import { TicketDetail } from "@/features/listings/ticket-detail";
import { ExperienceDetail } from "@/features/listings/experience-detail";
import { TransportDetail } from "@/features/listings/transport-detail";
import { readTransportSelection, transportHref } from "@/features/catalogue/transport/search";
import { canonicalListings, findListingById, listingHref } from "@/server/listings/catalogue";
import { findPublishedSupplierListing, isPublishedSupplierTour } from "@/server/listings/public-supplier-listings";
import { SupplierListingDetail } from "@/features/listings/supplier-listing-detail";
import { SupplierTourDetail } from "@/features/listings/supplier-tour-detail";

type Props = PageProps<"/listings/[listingId]/[slug]">;

export const viewport: Viewport = {
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export function generateStaticParams() {
  return canonicalListings.map(({ id, slug }) => ({ listingId: id, slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { listingId } = await params;
  const supplierListing = await findPublishedSupplierListing(listingId);
  if (supplierListing) return {
    title: `${supplierListing.content.title} · Ghumioo`, description: supplierListing.content.description,
    alternates: { canonical: listingHref(supplierListing) },
  };
  const listing = findListingById(listingId);
  if (!listing) return {};
  return {
    title: `${listing.source.title} · Ghumioo`,
    description: listing.family === "ticket" ? listing.overview : listing.family === "experience" ? listing.source.description : listing.description,
    alternates: { canonical: listingHref(listing) },
    robots: { index: false, follow: true },
  };
}

export default async function ListingDetailPage({ params, searchParams }: Props) {
  const { listingId, slug } = await params;
  const supplierListing = await findPublishedSupplierListing(listingId);
  if (supplierListing) {
    if (slug !== supplierListing.slug) permanentRedirect(listingHref(supplierListing));
    return isPublishedSupplierTour(supplierListing) ? <SupplierTourDetail tour={supplierListing} />
      : <SupplierListingDetail listing={supplierListing} />;
  }
  const listing = findListingById(listingId);
  if (!listing) notFound();
  const canonical = listingHref(listing);
  if (listing.family === "leisure") {
    const raw = await searchParams;
    const { preference, adjusted } = readLeisurePreference(raw, listing.source);
    if (slug !== listing.slug) {
      permanentRedirect(leisurePreferenceHref(canonical, {
        ...preference, packageId: raw.package === preference.packageId ? preference.packageId : undefined,
      }));
    }
    return <LeisureDetail key={JSON.stringify([listing.id, preference, adjusted])}
      listing={listing} initial={preference} adjusted={adjusted} />;
  }
  if (listing.family === "charter") {
    const raw = await searchParams;
    const { preference, error } = readCharterPreference(raw, charterPlaces);
    const hasRoute = raw.origin !== undefined || raw.destination !== undefined;
    const route = charterDetailRoute(listing.routes, preference);
    const itinerary = readCharterItinerary(raw.itinerary);
    if (slug !== listing.slug) permanentRedirect(charterPlanningHref(canonical, preference, itinerary));
    const adjusted = error || (!route ? "This charter does not cover the requested route. Choose a supported direction or explore a quote." : "");
    const initial = route && (!hasRoute || preference.origin || preference.destination)
      ? { ...preference, origin: route.origin.id, destination: route.destination.id } : preference;
    return <CharterDetail key={JSON.stringify([listing.id, initial, adjusted, itinerary])} listing={listing} initial={initial} adjusted={adjusted} itinerary={itinerary} />;
  }
  if (listing.family === "rental") {
    const raw = await searchParams;
    const { preference, optionId, adjusted } = readRentalSelection(raw, listing);
    const facets = readRentalFacets(raw, mobilityFixtures[listing.category.id].filters);
    if (slug !== listing.slug) {
      permanentRedirect(rentalHref(canonical, {
        ...preference, ...facets, origin: raw.origin === preference.origin || preference.destination ? preference.origin : undefined,
      }, { optionId }));
    }
    return <RentalDetail key={JSON.stringify([listing.id, preference, adjusted])}
      listing={listing} initial={preference} facets={facets} adjusted={adjusted} />;
  }
  if (listing.family === "transport") {
    const raw = await searchParams;
    const { preference, optionId, adjusted } = readTransportSelection(raw, listing);
    if (slug !== listing.slug) {
      const hasRoute = raw.origin === preference.origin || raw.destination === preference.destination;
      const { origin, destination, ...timingAndParty } = preference;
      permanentRedirect(transportHref(canonical, {
        ...timingAndParty, ...(hasRoute ? { origin, destination } : {}),
      }, raw.option === optionId ? optionId : undefined));
    }
    return <TransportDetail key={JSON.stringify([listing.id, preference, optionId, adjusted])}
      listing={listing} initial={preference} optionId={optionId} adjusted={adjusted} />;
  }
  if (listing.family === "ticket") {
    const raw = await searchParams;
    const { preference, adjusted } = readTicketPreference(raw, listing.packages, listing.schedule);
    if (slug !== listing.slug) {
      permanentRedirect(ticketPreferenceHref(canonical, { ...preference, packageId: raw.package === preference.packageId ? preference.packageId : undefined }));
    }
    return <TicketDetail key={JSON.stringify([listing.id, preference, adjusted])} listing={listing} initial={preference} adjusted={adjusted} />;
  }
  if (listing.family === "stay") {
    const raw = await searchParams;
    const initial = readStayPreference(raw, listing, stayDestinationIds);
    if (slug !== listing.slug) {
      permanentRedirect(stayPreferenceHref(canonical, initial.criteria,
        raw.room === initial.roomId ? initial.roomId : undefined,
        raw.rate === initial.rateId ? initial.rateId : undefined));
    }
    return <StayDetail key={JSON.stringify([listing.id, initial])} listing={listing} initial={initial} />;
  }
  const { preference, adjusted } = readExperiencePreference(await searchParams, listing.package);
  if (slug !== listing.slug) permanentRedirect(experiencePreferenceHref(canonical, preference));
  return <ExperienceDetail key={JSON.stringify([listing.id, preference, adjusted])} listing={listing} initial={preference} adjusted={adjusted} />;
}
