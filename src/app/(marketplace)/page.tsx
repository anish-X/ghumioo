import Image from "next/image";
import { findListingBySource, listingHref } from "@/server/listings/catalogue";
import {
  Building2, CarFront, Compass, Footprints, LayoutGrid, MapPin, Route, Sparkles,
  Ticket, Wallet, type LucideIcon,
} from "lucide-react";
import { Container, ResponsiveGrid, Section, SectionHeading } from "@/components/layout/layout";
import { HorizontalCarousel } from "@/components/layout/horizontal-carousel";
import { CategoryCard, PlaceCard, OfferBanner, PromotionalCard, TrustIndicator } from "@/components/marketplace/discovery-cards";
import { ExperienceCard, HotelCard } from "@/components/marketplace/listing-cards";
import { CategoryMenu } from "@/components/marketplace/shell/category-navigation";
import { GlobalSearch } from "@/components/marketplace/shell/global-search";
import { categories, type CategoryId } from "@/config/categories";
import { marketplaceLinks } from "@/config/marketplace-navigation";
import {
  featuredCategories, featuredDestinations, homepageMedia, homepagePhotoCredits, popularStays, recommendedExperiences,
} from "@/data/fixtures/homepage/content";

const categoryIcons: Record<(typeof featuredCategories)[number], LucideIcon> = {
  "tours-experiences": Compass,
  "attraction-tickets": Ticket,
  "hotels-stays": Building2,
  transport: Route,
  "self-drive-cars": CarFront,
  adventure: Footprints,
  "spa-wellness": Sparkles,
};

function getCategory(id: CategoryId) {
  const category = categories.find((entry) => entry.id === id);
  if (!category) throw new Error(`Unknown homepage category: ${id}`);
  return category;
}

function HomepageHero() {
  return (
    <section aria-labelledby="homepage-title" data-slot="homepage-hero"
      className="relative z-10 min-h-58 bg-foreground text-white sm:min-h-80 lg:min-h-85">
      <Image src={homepageMedia.hero.src} alt={homepageMedia.hero.alt} fill sizes="100vw" preload
        className="object-cover object-[63%_center] sm:object-center" />
      <div className="absolute inset-0 bg-linear-to-t from-black/80 via-black/35 to-black/10 sm:bg-linear-to-r sm:from-black/75 sm:via-black/40 sm:to-transparent" aria-hidden />
      <Container className="relative flex min-h-[inherit] flex-col justify-between gap-6 pt-3 pb-6 sm:justify-center sm:py-10">
        <div className="space-y-2">
          <h1 id="homepage-title" className="text-hero font-bold tracking-tight">Explore Nepal</h1>
          <p className="max-w-lg text-body text-white">Find things to do, places to stay and ways to get there.</p>
        </div>
        <div className="order-first sm:order-none"><GlobalSearch variant="hero" /></div>
      </Container>
    </section>
  );
}

function HomepageCategories() {
  const tileClass = "min-h-20 px-1 max-sm:py-2 sm:px-2 lg:min-h-[7.5rem]";
  return (
    <nav aria-label="Homepage categories" className="grid grid-cols-3 gap-2 min-[360px]:grid-cols-4 sm:gap-3 lg:grid-cols-8 lg:gap-4">
      {featuredCategories.map((id) => {
        const category = getCategory(id);
        const Icon = categoryIcons[id];
        return <CategoryCard key={id} title={category.name} href={category.route} icon={<Icon />} className={tileClass} />;
      })}
      <CategoryMenu trigger={<CategoryCard title="All categories" icon={<LayoutGrid />} className={tileClass} />} />
    </nav>
  );
}

export default function Home() {
  const staysHref = getCategory("hotels-stays").route;
  const adventureHref = getCategory("adventure").route;
  const offerLayout = "min-[360px]:max-lg:flex-col min-[360px]:max-lg:items-start min-[360px]:max-sm:p-3 lg:grid lg:grid-cols-[minmax(0,1fr)_auto]";

  return (
    <>
      <HomepageHero />
      <Container className="pt-3 pb-section sm:pt-5 lg:pt-6">
        <HomepageCategories />
        <div className="mt-8 space-y-section">
          <Section aria-labelledby="offers-title" className="space-y-4 sm:space-y-5">
            <SectionHeading id="offers-title" title="Promotional offers"
              description="Development preview. Listings and prices are illustrative. Offers and bookings are coming later." />
            <div className="grid gap-3 min-[360px]:grid-cols-2 sm:gap-5">
              <OfferBanner title="Lakeside breaks" description="Preview stay ideas for a weekend by Phewa Lake."
                href="#stays" actionLabel="See stays" className={offerLayout} />
              <OfferBanner title="Heritage days" description="Preview a day in the Kathmandu Valley."
                href="#experiences" actionLabel="See tours" tone="neutral" className={offerLayout} />
            </div>
          </Section>

          <HorizontalCarousel title="Popular destinations" size="compact">
            {featuredDestinations.map(({ id, media }) => (
              <PlaceCard key={id} id={id} media={media} />
            ))}
          </HorizontalCarousel>

          <Section aria-labelledby="experiences-title" id="experiences" className="scroll-mt-6">
            <SectionHeading id="experiences-title" title="Recommended experiences" description="Example itineraries and prices per guest." />
            <ResponsiveGrid>
              {recommendedExperiences.map(({ id, sourceKey, category, ...experience }) => {
                const listing = findListingBySource(category, sourceKey);
                return (
                  <div key={id} id={`experience-${id}`} className="min-w-0 scroll-mt-6 [&>article]:h-full">
                    <ExperienceCard {...experience} href={listing ? listingHref(listing) : getCategory(category).route} />
                  </div>
                );
              })}
            </ResponsiveGrid>
          </Section>

          <Section aria-labelledby="stays-title" id="stays" className="scroll-mt-6">
            <SectionHeading id="stays-title" title="Popular hotels and stays" description="Sample nightly prices with destination photography." />
            <ResponsiveGrid>
              {popularStays.map(({ id, ...stay }) => (
                <div key={id} id={`stay-${id}`} className="min-w-0 scroll-mt-6 [&>article]:h-full">
                  <HotelCard {...stay} layout="stacked" href={staysHref} />
                </div>
              ))}
            </ResponsiveGrid>
          </Section>

          <Section aria-labelledby="escapes-title" id="escapes" className="scroll-mt-6">
            <SectionHeading id="escapes-title" title="Adventure and weekend escapes" />
            <div className="grid gap-4 sm:grid-cols-2 sm:gap-5">
              <PromotionalCard title="Sunrise on Poon Hill" description="Start early for a view of the Annapurna range."
                media={homepageMedia.poonHill} href={adventureHref} actionLabel="Explore adventure" />
              <PromotionalCard title="A slower weekend in Bandipur" description="Make time for old streets, hillside views and an overnight stay."
                media={homepageMedia.bandipur} href="#stay-bandipur" actionLabel="See stay ideas" />
            </div>
          </Section>

          <Section aria-labelledby="quotation-title">
            <SectionHeading id="quotation-title" title="Custom travel quotations" />
            <OfferBanner title="Planning a trip for your group?" description="Start with your destinations, dates and group size."
              href={marketplaceLinks.quotations.href} actionLabel={marketplaceLinks.quotations.label} />
          </Section>

          <Section aria-labelledby="inspiration-title">
            <SectionHeading id="inspiration-title" title="Travel inspiration" />
            <div className="grid gap-4 sm:grid-cols-2 sm:gap-5">
              <PromotionalCard title="Spend a day in the Kathmandu Valley" description="Pair the neighbourhood around Boudhanath with the courtyards of Bhaktapur."
                media={homepageMedia.bhaktapur} href="#experience-kathmandu" actionLabel="Find heritage ideas" />
              <PromotionalCard title="From Pokhara to the Annapurna foothills" description="Leave time for a lakeside morning and a village stay in Ghandruk."
                media={homepageMedia.lodge} href="#stay-ghandruk" actionLabel="See a foothills stay" />
            </div>
          </Section>

          <Section aria-labelledby="benefits-title">
            <SectionHeading id="benefits-title" title="Why explore with Ghumioo?" />
            <div className="grid gap-5 rounded-xl border bg-muted p-5 sm:grid-cols-3 sm:p-6">
              <TrustIndicator label="Built around Nepal" description="Explore local destinations, stays and experiences together." icon={<MapPin />} />
              <TrustIndicator label="Clear price units" description="See whether each example is priced per guest or per night." icon={<Wallet />} />
              <TrustIndicator label="Room to plan your own trip" description="Find the quotation entry point for group and custom itineraries." icon={<Route />} />
            </div>
          </Section>

          <Section aria-labelledby="partners-title">
            <SectionHeading id="partners-title" title="For Nepal’s travel businesses" />
            <OfferBanner title="Bring your services to Ghumioo" description="Learn where accommodation, transport and experience providers can register their interest when onboarding opens."
              href={marketplaceLinks.partners.href} actionLabel={marketplaceLinks.partners.label} tone="neutral" />
          </Section>

          <details className="border-t pt-4 text-label text-muted-foreground">
            <summary className="w-fit cursor-pointer rounded-sm py-3 font-medium text-link">Photo credits</summary>
            <p className="mt-3">Photos resized and converted to WebP. Marketplace images may be cropped.</p>
            <ul className="mt-2 space-y-2">
              {homepagePhotoCredits.map(({ title, author, url, license, licenseUrl }) => (
                <li key={url}>
                  <a href={url} className="text-link underline">{title}</a> by {author},{" "}
                  <a href={licenseUrl} className="text-link underline">{license}</a>.
                </li>
              ))}
            </ul>
          </details>
        </div>
      </Container>
    </>
  );
}
