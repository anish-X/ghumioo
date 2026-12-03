import Image from "next/image";
import {
  Bike, Building2, Bus, CarFront, ClipboardCheck, Compass, FerrisWheel, Footprints,
  Leaf, Music2, Sparkles, Ticket, Waves, type LucideIcon,
} from "lucide-react";
import { categories, type CategoryId } from "@/config/categories";
import { fixtureDetailsHref, media, photoCredits } from "@/data/fixtures/marketplace/content";
import { Breadcrumb, Container, ResponsiveGrid, Section, SectionHeading } from "@/components/layout/layout";
import { HorizontalCarousel } from "@/components/layout/horizontal-carousel";
import { CategoryCard, DestinationCard, OfferBanner, PromotionalCard, TrustIndicator } from "@/components/marketplace/discovery-cards";
import { ExperienceCard, HotelCard, PriceDisplay, RatingDisplay, TicketCard, VehicleCard } from "@/components/marketplace/listing-cards";
import { CardSkeleton, ImageFallback, SearchSkeleton } from "@/components/states/states";
import { FilterExamples, RecoveryExamples, SearchExamples, WishlistExample } from "./examples";

const categoryIcons: Record<CategoryId, LucideIcon> = {
  "tours-experiences": Compass,
  "attraction-tickets": Ticket,
  "hotels-stays": Building2,
  transport: CarFront,
  "self-drive-cars": CarFront,
  "bus-rentals": Bus,
  "club-tickets": Music2,
  "mela-tickets": FerrisWheel,
  "event-tickets": Ticket,
  "swimming-pools": Waves,
  "spa-wellness": Sparkles,
  adventure: Footprints,
  wildlife: Leaf,
  "bike-scooter-rentals": Bike,
};

export function ComponentsShowcase() {
  return (
    <>
      <header className="border-b bg-background">
        <Container className="flex min-h-16 flex-wrap items-center justify-between gap-x-4 py-2">
          <div className="flex items-center gap-3">
            <Image src="/brand/logo.png" width={36} height={36} alt="" className="rounded-md" unoptimized />
            <span className="text-card-title font-bold">Ghumioo</span>
          </div>
          <nav aria-label="Showcase sections" className="flex flex-wrap gap-x-4 text-label font-semibold">
            <a href="#cards" className="inline-flex min-h-touch items-center rounded-sm hover:text-link">Cards</a>
            <a href="#search" className="inline-flex min-h-touch items-center rounded-sm hover:text-link">Search</a>
            <a href="#states" className="inline-flex min-h-touch items-center rounded-sm hover:text-link">States</a>
          </nav>
        </Container>
      </header>
      <main>
        <Container className="space-y-section pb-14">
          <div className="space-y-3 pt-4">
            <Breadcrumb items={[{ label: "Design system", href: "/design-system" }]} current="Components" />
            <h1 className="text-title font-bold tracking-tight">Marketplace components</h1>
            <p className="text-body text-muted-foreground">
              Development fixtures for card, search and feedback patterns. Prices are illustrative.
            </p>
          </div>

          <Section id="cards" aria-label="Marketplace cards" className="scroll-mt-6">
            <HorizontalCarousel title="Listing cards" description="Experiences and tickets" size="browse">
              <ExperienceCard title="Phewa lakeside walk" href={fixtureDetailsHref} media={{ ...media.phewa, loading: "eager" }}
                experienceType="Guided walk" location="Pokhara" duration="2 hours"
                price={{ amountMinor: 180000, from: true }}
                action={<WishlistExample title="Phewa lakeside walk" />} />
              <TicketCard title="Bhaktapur heritage entry" href={fixtureDetailsHref} media={media.bhaktapur}
                location="Bhaktapur" admission="Single entry" price={{ amountMinor: 80000 }} />
              <ExperienceCard title="Annapurna viewpoint outing" href={fixtureDetailsHref} media={media.annapurna}
                experienceType="Scenic outing" location="Pokhara" duration="Half day"
                price={{ amountMinor: 260000, from: true }} />
              <TicketCard title="Lakeside interpretation centre" href={fixtureDetailsHref} media={media.phewa}
                location="Pokhara" admission="Day admission" price={{ amountMinor: 45000 }} />
              <ExperienceCard title="Old town architecture walk" href={fixtureDetailsHref} media={media.bhaktapur}
                experienceType="Cultural walk" location="Bhaktapur" duration="3 hours"
                price={{ amountMinor: 210000 }} />
            </HorizontalCarousel>
            <ResponsiveGrid variant="results" className="xl:grid-cols-2">
              <HotelCard title="Hillside stay sample" href={fixtureDetailsHref} location="Pokhara"
                roomType="Double room" occupancy="2 guests" price={{ amountMinor: 580000, from: true }} />
              <VehicleCard title="Compact self-drive sample" href={fixtureDetailsHref} location="Kathmandu"
                vehicleType="Self-drive car" seats={4} luggage={2} transmission="Manual"
                pricing="vehicle per day" price={{ amountMinor: 450000 }} />
              <VehicleCard title="Airport transfer sample" href={fixtureDetailsHref} location="Kathmandu"
                vehicleType="Private transfer" seats={4} luggage={3}
                pricing="trip" price={{ amountMinor: 175000 }} />
            </ResponsiveGrid>
          </Section>

          <HorizontalCarousel title="Destination tiles" size="compact">
            <DestinationCard title="Pokhara" href={fixtureDetailsHref} description="Gandaki" media={media.phewa} />
            <DestinationCard title="Bhaktapur" href={fixtureDetailsHref} description="Kathmandu Valley" media={media.bhaktapur} />
            <DestinationCard title="Annapurna" href={fixtureDetailsHref} description="Gandaki" media={media.annapurna} />
          </HorizontalCarousel>

          <Section aria-labelledby="categories-title">
            <SectionHeading id="categories-title" title="Category tiles" />
            <ResponsiveGrid variant="categories">
              {categories.map(({ id, name }) => {
                const Icon = categoryIcons[id];
                return <CategoryCard key={id} title={name} href={fixtureDetailsHref} icon={<Icon />} />;
              })}
            </ResponsiveGrid>
          </Section>

          <Section aria-labelledby="promo-title">
            <SectionHeading id="promo-title" title="Promotions and listing details" />
            <OfferBanner title="Plan a heritage weekend" description="Sample banner for a featured collection."
              href={fixtureDetailsHref} actionLabel="View collection details" />
            <ResponsiveGrid variant="results" className="items-start sm:grid-cols-2">
              <PromotionalCard title="Around Phewa Lake" description="Sample editorial card for a destination collection."
                href={fixtureDetailsHref} actionLabel="View destination details" media={media.phewa} />
              <div className="space-y-5 rounded-xl border p-4">
                <TrustIndicator label="Clear price units" description="Explain whether a rate covers one traveller, a room or a vehicle." icon={<Ticket />} />
                <TrustIndicator label="Cancellation terms" description="Use this pattern when the supplier provides a cancellation policy." icon={<ClipboardCheck />} tone="positive" />
                <PriceDisplay amountMinor={175050} unit="trip" />
                <div className="space-y-1 border-t pt-4">
                  <p className="text-meta text-muted-foreground">Illustrative rating format</p>
                  <RatingDisplay value={4.5} reviewCount={12} />
                </div>
              </div>
            </ResponsiveGrid>
          </Section>

          <Section id="search" aria-labelledby="search-title" className="scroll-mt-6">
            <SectionHeading id="search-title" title="Search and filters" />
            <SearchExamples />
            <FilterExamples />
          </Section>

          <Section id="states" aria-labelledby="states-title" className="scroll-mt-6">
            <SectionHeading id="states-title" title="Loading and recovery" />
            <div className="grid gap-4 sm:grid-cols-2">
              <RecoveryExamples />
              <CardSkeleton />
              <div className="aspect-activity overflow-hidden rounded-xl border"><ImageFallback /></div>
            </div>
            <SearchSkeleton />
          </Section>

          <Section id="fixture-details" aria-labelledby="fixture-title" className="scroll-mt-6 border-t pt-5">
            <SectionHeading id="fixture-title" title="Fixture details" description="Listing, category and collection links land here during development." />
            <ul className="space-y-2 text-label text-muted-foreground">
              {photoCredits.map(({ title, author, url }) => (
                <li key={title}>
                  <a href={url} className="rounded-sm text-link underline">{title}</a> by {author}.{" "}
                  <a href="https://creativecommons.org/licenses/by-sa/4.0/" className="rounded-sm text-link underline">CC BY-SA 4.0</a>. Resized and converted to WebP.
                </li>
              ))}
            </ul>
          </Section>
        </Container>
      </main>
    </>
  );
}
