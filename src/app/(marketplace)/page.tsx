import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ChevronRight, MapPin, Route, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";
import { Container, Section, SectionHeading } from "@/components/layout/layout";
import { HorizontalCarousel } from "@/components/layout/horizontal-carousel";
import { CategoryCard, PlaceCard, PromotionalCard, TrustIndicator } from "@/components/marketplace/discovery-cards";
import { ExperienceCard, HotelCard } from "@/components/marketplace/listing-cards";
import type { CardMedia } from "@/components/marketplace/card-image";
import { CategoryIllustration } from "@/components/marketplace/shell/category-illustration";
import { CategoryDirectory } from "@/components/marketplace/shell/category-navigation";
import { GlobalSearch } from "@/components/marketplace/shell/global-search";
import { Button } from "@/components/ui/button";
import { categories, type CategoryId } from "@/config/categories";
import { destinationHref } from "@/config/destinations";
import { marketplaceDestinationsHref, marketplaceLinks } from "@/config/marketplace-navigation";
import { experiencePhotoCredits, wildlifeMedia } from "@/data/fixtures/experiences/catalogue";
import { featuredCategories, featuredDestinations, homepageMedia, homepagePhotoCredits } from "@/data/fixtures/homepage/content";
import { potteryPhotoCredit } from "@/data/fixtures/listings/tours";
import { stayProperties } from "@/server/listings/stays";
import { staySearchHref } from "@/features/catalogue/stays/search";
import { experienceListings, listingHref, tourListings } from "@/server/listings/catalogue";
import { marketplaceSearchListings } from "@/server/marketplace/search-index";

function getCategory(id: CategoryId) {
  const category = categories.find((entry) => entry.id === id);
  if (!category) throw new Error(`Unknown homepage category: ${id}`);
  return category;
}

const stays = getCategory("hotels-stays");
const adventure = getCategory("adventure");
const adventures = experienceListings.filter(({ category }) => category.id === adventure.id);
const photoCredits = [
  ...homepagePhotoCredits,
  potteryPhotoCredit,
  ...experiencePhotoCredits.filter(({ title }) => title === "Rapti River near Chitwan"),
];

function HomepageHero() {
  return (
    <section aria-labelledby="homepage-title" data-slot="homepage-hero"
      className="relative z-10 isolate grid min-h-(--homepage-hero-height) items-center bg-brand-navy py-6 text-white sm:py-9">
      <div data-slot="homepage-hero-media" className="absolute inset-0 -z-10">
        <Image src={homepageMedia.hero.src} alt={homepageMedia.hero.alt} fill sizes="100vw" preload
          className="object-cover object-[60%_50%] sm:object-[center_47%]" />
        <div className="homepage-hero-shade absolute inset-0" />
      </div>
      <Container className="flex min-w-0 flex-col gap-4 sm:gap-5">
        <div className="space-y-1.5">
          <h1 id="homepage-title" className="w-fit text-(length:--homepage-display) leading-[1.1] font-semibold tracking-[-0.035em]">Explore Nepal</h1>
          <p className="max-w-120 text-label text-white sm:text-body">Find your next adventure, a place to stay and everything along the way.</p>
        </div>
        <GlobalSearch variant="hero" listings={marketplaceSearchListings} />
      </Container>
    </section>
  );
}

function HomepageCategories() {
  return (
    <nav aria-label="Homepage categories" className="grid grid-cols-4 gap-2 pt-4 sm:grid-cols-7 sm:gap-3 sm:pt-6">
      {featuredCategories.map((id) => {
        const category = getCategory(id);
        return <CategoryCard key={id} variant="homepage" title={category.name} href={category.route} icon={<CategoryIllustration id={id} />} />;
      })}
      <CategoryDirectory trigger={<CategoryCard variant="homepage" title="All categories" icon={<CategoryIllustration id="all" />} />} />
    </nav>
  );
}

const campaignTones = {
  lake: "bg-[#dff3f8] text-[#123b4d]",
  heritage: "bg-[#ffebce] text-[#562607]",
  river: "bg-[#e4eef8] text-[#17345a]",
};

function TravelCampaign({ title, subtitle, href, media, tone }: {
  title: string;
  subtitle: string;
  href: string;
  media: CardMedia;
  tone: keyof typeof campaignTones;
}) {
  return (
    <Link href={href} className={cn("group focus-ring grid h-full min-h-36 grid-cols-[minmax(0,1.14fr)_1fr] overflow-hidden rounded-xl sm:min-h-40", campaignTones[tone])}>
      <div className="flex flex-col items-start justify-center gap-1.5 p-4">
        <h3 className="text-lg leading-tight font-semibold sm:text-xl">{title}</h3>
        <p className="text-meta leading-snug">{subtitle}</p>
        <span className="mt-1 inline-flex items-center gap-1 rounded-pill bg-white px-2.5 py-1 text-meta font-semibold group-hover:underline">
          Explore <ChevronRight aria-hidden className="size-3.5" />
        </span>
      </div>
      <div className="relative -ml-2">
        <Image src={media.src} alt="" fill sizes="(min-width: 1024px) 180px, 40vw"
          className="object-cover [clip-path:polygon(13%_0,100%_0,100%_100%,0_100%)]" />
      </div>
    </Link>
  );
}

function BrowseLink({ href, children }: { href: string; children: string }) {
  return (
    <Link href={href} className="inline-flex min-h-touch items-center gap-1 rounded-sm text-meta font-semibold whitespace-nowrap text-link hover:underline sm:text-label">
      {children}<ArrowRight className="hidden size-4 shrink-0 sm:block" aria-hidden />
    </Link>
  );
}

function TripIdea({ title, subtitle, href, media }: {
  title: string;
  subtitle: string;
  href: string;
  media: typeof homepageMedia.phewa;
}) {
  return (
    <Link href={href}
      className="group grid min-h-29 grid-cols-[minmax(0,1fr)_38%] overflow-hidden rounded-lg bg-muted hover:bg-secondary sm:min-h-36 sm:grid-cols-[minmax(0,1fr)_45%]">
      <div className="flex min-w-0 flex-col justify-center gap-1.5 p-3 sm:p-5">
        <h3 className="text-card-title font-semibold group-hover:underline sm:text-lg">{title}</h3>
        <p className="text-label text-muted-foreground">{subtitle}</p>
      </div>
      <div className="relative">
        <Image src={media.src} alt="" fill sizes="(min-width: 1024px) 270px, (min-width: 640px) 23vw, 40vw" className="object-cover" />
      </div>
    </Link>
  );
}

const biddingStages = [
  "Post your trip", "Receive private quotations", "Compare and negotiate", "Book your preferred offer",
];

function BiddingSection() {
  return (
    <section aria-labelledby="quotation-title" className="rounded-xl border bg-secondary p-4 sm:p-6">
      <SectionHeading id="quotation-title" title="Travel bidding" compact
        description="See how custom trips will work when private quotations open."
        action={<Button asChild variant="outline" size="sm"><Link href={marketplaceLinks.quotations.href}>Explore Travel Bidding</Link></Button>} />
      <ol className="mt-4 grid grid-cols-2 gap-3 text-label font-medium sm:grid-cols-4">
        {biddingStages.map((stage, index) => (
          <li key={stage} className="flex items-start gap-2 border-t border-primary/20 pt-3">
            <span className="font-bold text-primary" aria-hidden>{index + 1}.</span>{stage}
          </li>
        ))}
      </ol>
    </section>
  );
}

export default function Home() {
  return (
    <div data-page="homepage">
      <HomepageHero />
      <Container className="pb-section">
        <HomepageCategories />
        <div className="mt-5 space-y-(--homepage-section-gap) lg:mt-6">
          <Section aria-labelledby="offers-title" className="space-y-2 sm:space-y-3">
            <SectionHeading id="offers-title" title="Travel ideas" compact />
            <ul className="-mx-1 grid auto-cols-[78%] grid-flow-col gap-3.5 overflow-x-auto overscroll-x-contain p-1 snap-x scroll-px-1 sm:auto-cols-[42%] lg:auto-cols-fr lg:grid-cols-3">
              <li className="min-w-0 snap-start"><TravelCampaign title="Lakeside breaks" subtitle="Browse stays around Phewa Lake"
                tone="lake" href={staySearchHref(stays.searchRoute, { destination: "pokhara" })} media={homepageMedia.phewa} /></li>
              <li className="min-w-0 snap-start"><TravelCampaign title="Heritage days" subtitle="Explore the old town of Bhaktapur"
                tone="heritage" href={destinationHref("bhaktapur")} media={homepageMedia.bhaktapur} /></li>
              <li className="min-w-0 snap-start"><TravelCampaign title="Along the Rapti" subtitle="Explore Chitwan’s river country"
                tone="river" href={destinationHref("chitwan")} media={wildlifeMedia.rapti} /></li>
            </ul>
          </Section>

          <HorizontalCarousel title="Popular destinations" size="homepage-destinations"
            action={<BrowseLink href={marketplaceDestinationsHref}>All destinations</BrowseLink>}>
            {featuredDestinations.map(({ id, media }) => <PlaceCard key={id} id={id} media={media} homepage />)}
          </HorizontalCarousel>

          <HorizontalCarousel title="Recommended experiences" size="homepage-products"
            description="Development preview. Itineraries and prices are illustrative."
            action={<BrowseLink href={getCategory("tours-experiences").route}>All tours</BrowseLink>}>
            {tourListings.map(({ id, slug, source, destination, kind, cardPhoto }) => (
              <ExperienceCard key={id} title={source.title} href={listingHref({ id, slug })} location={destination.label} homepage
                duration={source.duration} experienceType={kind}
                media={cardPhoto ?? source.media}
                price={{ amountMinor: source.amountMinor }} />
            ))}
          </HorizontalCarousel>

          <HorizontalCarousel title="Hotels and stays" size="homepage-products"
            description="Room previews with example nightly rates."
            action={<BrowseLink href={stays.route}>All stays</BrowseLink>}>
            {stayProperties.map(({ source: { id, title, location, roomType, maxGuests, media, amountMinor }, ...property }) => (
              <HotelCard key={id} title={title} location={location} roomType={roomType} occupancy={`${maxGuests} guests`} homepage
                media={media} price={{ amountMinor }} layout="stacked" href={listingHref(property)} />
            ))}
          </HorizontalCarousel>

          <HorizontalCarousel title="Adventure activities" size="homepage-products"
            description="Sample routes, activity details and prices."
            action={<BrowseLink href={adventure.route}>All adventures</BrowseLink>}>
            {adventures.map(({ id, slug, source, destination, kind }) => (
              <ExperienceCard key={id} homepage title={source.title} href={listingHref({ id, slug })}
                location={destination.label} duration={source.duration} experienceType={kind}
                media={source.media} price={{ amountMinor: source.amountMinor }} />
            ))}
          </HorizontalCarousel>

          <Section aria-labelledby="collections-title">
            <SectionHeading id="collections-title" title="Seasonal travel ideas" />
            <div className="grid gap-4 sm:grid-cols-2">
              <PromotionalCard title="Sunrise on Poon Hill" description="Plan a trek in the Annapurna foothills."
                media={homepageMedia.poonHill} href={destinationHref("annapurna")} actionLabel="Explore Annapurna" />
              <PromotionalCard title="Wildlife in the Terai" description="Explore Chitwan’s forest and river habitats."
                media={homepageMedia.chitwan} href={destinationHref("chitwan")} actionLabel="Explore Chitwan" />
            </div>
          </Section>

          <Section aria-labelledby="inspiration-title">
            <SectionHeading id="inspiration-title" title="Travel inspiration" />
            <div className="grid gap-4 sm:grid-cols-2">
              <TripIdea title="A slower weekend in Bandipur" subtitle="Old streets, hillside views and heritage stays."
                media={homepageMedia.bandipur} href={destinationHref("bandipur")} />
              <TripIdea title="From Pokhara to the foothills" subtitle="Leave time for a village stay in Ghandruk."
                media={homepageMedia.lodge} href={destinationHref("ghandruk")} />
            </div>
          </Section>

          <BiddingSection />

          <Section aria-labelledby="benefits-title">
            <SectionHeading id="benefits-title" title="Why explore with Ghumioo?" />
            <div className="grid gap-4 border-y py-5 sm:grid-cols-3">
              <TrustIndicator label="Places across Nepal" description="Find destinations, stays and things to do in one place." icon={<MapPin />} />
              <TrustIndicator label="Clear price units" description="Compare example prices per guest, per night or per trip." icon={<Wallet />} />
              <TrustIndicator label="Trip ideas for your group" description="Explore custom trip planning and private quotations." icon={<Route />} />
            </div>
          </Section>

          <section aria-labelledby="partners-title" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4 sm:p-5">
            <div>
              <h2 id="partners-title" className="text-card-title font-semibold">For Nepal’s travel businesses</h2>
              <p className="mt-1 text-label text-muted-foreground">Learn how stays, transport and experience providers can join Ghumioo when applications open.</p>
            </div>
            <BrowseLink href={marketplaceLinks.partners.href}>{marketplaceLinks.partners.label}</BrowseLink>
          </section>

          <details className="border-t pt-2 text-label text-muted-foreground">
            <summary className="w-fit cursor-pointer rounded-sm py-3 font-medium text-link">Photo credits</summary>
            <p className="mt-3">Photos resized and converted to WebP. Marketplace images may be cropped.</p>
            <ul className="mt-2 space-y-2">
              {photoCredits.map(({ title, author, url, license, licenseUrl }) => (
                <li key={url}>
                  <a href={url} className="text-link underline">{title}</a> by {author},{" "}
                  <a href={licenseUrl} className="text-link underline">{license}</a>.
                </li>
              ))}
            </ul>
          </details>
        </div>
      </Container>
    </div>
  );
}
