import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight, Building2, CarFront, Compass, Footprints, LayoutGrid, MapPin, Route, Sparkles,
  Ticket, Wallet, type LucideIcon,
} from "lucide-react";
import { Container, Section, SectionHeading } from "@/components/layout/layout";
import { HorizontalCarousel } from "@/components/layout/horizontal-carousel";
import { CategoryCard, PlaceCard, PromotionalCard, TrustIndicator } from "@/components/marketplace/discovery-cards";
import { ExperienceCard, HotelCard } from "@/components/marketplace/listing-cards";
import { CategoryMenu } from "@/components/marketplace/shell/category-navigation";
import { GlobalSearch } from "@/components/marketplace/shell/global-search";
import { Button } from "@/components/ui/button";
import { categories, type CategoryId } from "@/config/categories";
import { destinationHref } from "@/config/destinations";
import { marketplaceDestinationsHref, marketplaceLinks } from "@/config/marketplace-navigation";
import { experienceFixtures } from "@/data/fixtures/experiences/catalogue";
import { featuredCategories, featuredDestinations, homepageMedia, homepagePhotoCredits } from "@/data/fixtures/homepage/content";
import { stayListings } from "@/data/fixtures/stays/catalogue";
import { experienceSearchHref } from "@/features/catalogue/experiences/search";
import { staySearchHref } from "@/features/catalogue/stays/search";
import { listingHref, tourListings } from "@/server/listings/catalogue";
import { marketplaceSearchListings } from "@/server/marketplace/search-index";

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

const stays = getCategory("hotels-stays");
const adventure = getCategory("adventure");
const adventureContent = experienceFixtures.adventure;

function HomepageHero() {
  return (
    <section aria-labelledby="homepage-title" data-slot="homepage-hero"
      className="relative z-10 isolate grid rounded-xl bg-brand-navy text-white min-[50rem]:min-h-84 min-[50rem]:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <div data-slot="homepage-hero-media" className="relative order-first h-42 overflow-hidden rounded-t-xl sm:max-[50rem]:h-54 min-[50rem]:order-last min-[50rem]:h-auto min-[50rem]:rounded-tl-none min-[50rem]:rounded-r-xl">
        <Image src={homepageMedia.hero.src} alt={homepageMedia.hero.alt} fill
          sizes="(min-width: 1280px) 655px, (min-width: 800px) 55vw, 100vw" preload
          className="object-cover object-[center_47%]" />
        <Link href={destinationHref("pokhara")}
          className="absolute right-2 bottom-2 inline-flex min-h-touch items-center gap-1.5 rounded-md bg-brand-navy px-3 text-meta font-medium text-white hover:underline focus-visible:outline-white sm:right-4 sm:bottom-4">
          <MapPin className="size-3.5" aria-hidden /> Phewa Lake, Pokhara
        </Link>
      </div>
      <div className="flex min-w-0 flex-col justify-center gap-4 p-4 sm:gap-5 sm:p-7 lg:p-9">
        <div className="space-y-1 sm:space-y-2">
          <h1 id="homepage-title" className="text-[clamp(2rem,4vw,3.25rem)] leading-[1.08] font-bold tracking-tight">Explore Nepal</h1>
          <p className="max-w-95 text-label text-white/90 sm:text-body">Find things to do, places to stay and ways to get there.</p>
        </div>
        <GlobalSearch variant="hero" listings={marketplaceSearchListings} />
      </div>
    </section>
  );
}

function HomepageCategories() {
  const tile = "home-category-tile min-h-17 justify-start gap-1.5 border-transparent px-0 py-2 sm:px-2 lg:min-h-18 [&>span:first-child]:text-(--category-icon,var(--primary)) max-sm:[&>span:last-child]:leading-4 max-sm:[&>span:last-child]:tracking-tight";
  return (
    <nav aria-label="Homepage categories" className="grid grid-cols-4 gap-x-1 gap-y-2 border-b py-3 sm:gap-x-2 lg:grid-cols-8">
      {featuredCategories.map((id) => {
        const category = getCategory(id);
        const Icon = categoryIcons[id];
        return <CategoryCard key={id} title={category.name} href={category.route} icon={<Icon />} className={tile} />;
      })}
      <CategoryMenu trigger={<CategoryCard title="All categories" icon={<LayoutGrid />} className={tile} />} />
    </nav>
  );
}

function BrowseLink({ href, children }: { href: string; children: string }) {
  return (
    <Link href={href} className="inline-flex min-h-touch items-center gap-1 rounded-sm text-label font-semibold text-link hover:underline">
      {children}<ArrowRight className="size-4 shrink-0" aria-hidden />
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
      className="group grid min-h-29 grid-cols-[minmax(0,1fr)_38%] overflow-hidden rounded-lg border bg-muted hover:border-input sm:min-h-36 sm:grid-cols-[minmax(0,1fr)_45%]">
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
      <SectionHeading id="quotation-title" title="Travel bidding"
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
      <Container className="pt-3 pb-section sm:pt-5">
        <HomepageHero />
        <HomepageCategories />
        <div className="mt-7 space-y-8 lg:mt-9 lg:space-y-12">
          <Section aria-labelledby="offers-title" className="space-y-3 sm:space-y-4">
            <SectionHeading id="offers-title" title="Travel offers" description="Browse trip ideas while offers are in development." />
            <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
              <TripIdea title="Lakeside breaks" subtitle="Find stay ideas around Phewa Lake."
                href={staySearchHref(stays.searchRoute, { destination: "pokhara" })} media={homepageMedia.phewa} />
              <TripIdea title="Heritage days" subtitle="Explore the old town of Bhaktapur."
                href={destinationHref("bhaktapur")} media={homepageMedia.bhaktapur} />
            </div>
          </Section>

          <HorizontalCarousel title="Popular destinations" size="homepage-destinations"
            action={<BrowseLink href={marketplaceDestinationsHref}>All destinations</BrowseLink>}>
            {featuredDestinations.map(({ id, media }) => <PlaceCard key={id} id={id} media={media} />)}
          </HorizontalCarousel>

          <HorizontalCarousel title="Recommended experiences" size="homepage-products"
            description="Development preview. Itineraries and prices are illustrative."
            action={<BrowseLink href={getCategory("tours-experiences").route}>All tours</BrowseLink>}>
            {tourListings.map(({ id, slug, source, destination, kind }) => (
              <ExperienceCard key={id} title={source.title} href={listingHref({ id, slug })} location={destination.label}
                duration={source.duration} experienceType={kind} media={source.media} price={{ amountMinor: source.amountMinor }} />
            ))}
          </HorizontalCarousel>

          <HorizontalCarousel title="Hotels and stays" size="homepage-products"
            description="Room previews with example nightly rates."
            action={<BrowseLink href={stays.route}>All stays</BrowseLink>}>
            {stayListings.map(({ id, title, location, destination, roomType, maxGuests, media, amountMinor }) => (
              <HotelCard key={id} title={title} location={location} roomType={roomType} occupancy={`${maxGuests} guests`}
                media={media} price={{ amountMinor }} layout="stacked" href={staySearchHref(stays.searchRoute, { destination }, id)} />
            ))}
          </HorizontalCarousel>

          <HorizontalCarousel title="Adventure activities" size="homepage-products"
            description="Sample routes, activity details and prices."
            action={<BrowseLink href={adventure.route}>All adventures</BrowseLink>}>
            {adventureContent.listings.map((listing) => (
              <ExperienceCard key={listing.id} title={listing.title}
                href={experienceSearchHref(adventure.searchRoute, { destination: listing.destination }, listing.id)}
                location={adventureContent.destinations.find(({ id }) => id === listing.destination)?.label ?? listing.destination}
                duration={listing.duration} experienceType={adventureContent.activities.find(({ id }) => id === listing.activity)?.label}
                media={listing.media} price={{ amountMinor: listing.amountMinor }} />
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
    </div>
  );
}
