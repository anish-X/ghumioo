import Link from "next/link";
import { Button } from "@/components/ui/button";
import { findListingBySource, listingHref } from "@/server/listings/catalogue";
import { ExperienceCard, PriceDisplay } from "@/components/marketplace/listing-cards";
import { experiencePreferenceHref, type ExperiencePreference } from "./packages";
import type { ExperienceCategory, ExperienceCategoryContent, ExperienceListing } from "./types";

interface PreviewProps {
  listing: ExperienceListing;
  content: ExperienceCategoryContent;
}

export function ExperienceListingCard({ listing, content, categoryId, previewHref, preference }: PreviewProps & {
  categoryId: ExperienceCategory["id"];
  previewHref: string;
  preference?: ExperiencePreference;
}) {
  const canonical = findListingBySource(categoryId, listing.id);
  const detail = canonical?.family === "experience" ? canonical : undefined;
  const destination = content.destinations.find(({ id }) => id === listing.destination);
  const activity = content.activities.find(({ id }) => id === listing.activity);

  return (
    <ExperienceCard
      title={listing.title}
      discovery
      href={detail ? experiencePreferenceHref(listingHref(detail), preference ?? { date: "", guests: 1 }) : previewHref}
      action={detail && (
        <Button asChild variant="outline" size="sm">
          <Link href={previewHref} aria-label={`Preview itinerary: ${listing.title}`}>Preview</Link>
        </Button>
      )}
      location={destination?.label ?? listing.destination}
      duration={listing.duration}
      detail={content.filters.find(({ id }) => id === "difficulty" || id === "session")?.options
        .find(({ id }) => listing.filters.includes(id))?.label}
      experienceType={activity?.label}
      media={detail?.cardPhoto ?? detail?.primaryPhoto ?? listing.media}
      price={{ amountMinor: listing.amountMinor }}
    />
  );
}

export function ExperienceListingPreview({ listing, content }: PreviewProps) {
  const level = content.filters.map(({ label, options }) => ({
    label,
    values: options.filter(({ id }) => listing.filters.includes(id)).map(({ label }) => label).join(", "),
  }));

  return (
    <div className="space-y-3">
      <p className="text-body">{listing.description}</p>
      <dl className="flex flex-wrap gap-x-6 gap-y-3 text-label">
        <div><dt className="font-semibold">Duration</dt><dd>{listing.duration}</dd></div>
        <div><dt className="font-semibold">Example group size</dt><dd>Up to {listing.maxGuests} guests</dd></div>
        {level.filter(({ values }) => values).map(({ label, values }) => (
          <div key={label}><dt className="font-semibold">{label}</dt><dd>{values}</dd></div>
        ))}
      </dl>
      <p className="text-label text-muted-foreground">{listing.terms}</p>
      <PriceDisplay amountMinor={listing.amountMinor} unit="guest" />
    </div>
  );
}
