import { QuoteJourney } from "@/components/travel-requests/quote-entry";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { headers } from "next/headers";
import { ArrowRight, ClipboardList, LockKeyhole, MapPinned, SlidersHorizontal } from "lucide-react";
import { Container } from "@/components/layout/layout";
import { CardImage } from "@/components/marketplace/card-image";
import { Button } from "@/components/ui/button";
import { CharterPlanningSummary } from "@/components/travel-requests/charter-planning-summary";
import { LandingFaq, LandingSection } from "@/components/travel-requests/landing-sections";
import { PublicPlanForm } from "@/components/travel-requests/public-plan-form";
import { homepageMedia, homepagePhotoCredits } from "@/data/fixtures/homepage/content";
import { rentalPhotos, rentalPhotoCredits } from "@/data/fixtures/rentals/photos";
import { StayPhotoCredits } from "@/features/catalogue/stays/photo-credits";
import { charterQuotationHref, readCharterQuotation } from "@/features/catalogue/charters/quotation";
import { charterPath } from "@/features/catalogue/charters/search";
import { transportClock } from "@/features/catalogue/transport/search";
import { newRequestPath, publicPlanHref, readPublicPlan } from "@/features/travel-requests/planning";
import { authLink } from "@/server/auth/return-path";
import { publicSessionState } from "@/server/auth/public-session";
import { charterPlaces, charterServices } from "@/server/listings/charters";
import { localSubmissionEnabled } from "@/server/travel-requests/submission";

export const metadata: Metadata = {
  title: "Get Custom Travel Quotes · Ghumioo",
  description: "Plan a private trip request for Nepal around your dates, services and budget.",
  alternates: { canonical: "/custom-trips" },
};

const inspiration = [
  { id: "pokhara", title: "Lakeside days in Pokhara", detail: "3 days · Stay and sightseeing", media: homepageMedia.phewa, duration: 3, service: "hotels-stays" },
  { id: "mustang", title: "On the road to Mustang", detail: "5 days · Private group transport", media: rentalPhotos.carRoad, duration: 5, service: "bus-rentals" },
  { id: "chitwan", title: "Explore Chitwan with a guide", detail: "3 days · Local experiences", media: homepageMedia.chitwan, duration: 3, service: "tours-experiences" },
] as const;

const benefits = [
  { icon: SlidersHorizontal, title: "Set your own scope", detail: "Choose the services that matter and mark which ones are optional." },
  { icon: MapPinned, title: "Plan beyond fixed routes", detail: "Describe extra stops, a return journey or transportation for a large group." },
  { icon: LockKeyhole, title: "Keep your plans private", detail: "Your draft stays in your account while you plan." },
];

export default async function TravelBiddingPage({ searchParams }: PageProps<"/custom-trips">) {
  const search = await searchParams;
  const context = readCharterQuotation(search, charterPlaces, charterServices);
  const charterHref = context ? charterQuotationHref(context) : undefined;
  const plan = readPublicPlan(search);
  const canSubmit = localSubmissionEnabled();
  const signedIn = context ? await publicSessionState(await headers()) : false;

  return (
    <>
      <div className="bg-[#0b1b4d]">
        <Container className="grid gap-3 py-4 sm:gap-4 sm:py-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,468px)]">
          <header className="relative isolate flex min-h-[17rem] flex-col justify-end overflow-hidden rounded-2xl bg-[#122455] px-5 py-7 text-white sm:min-h-[25rem] sm:px-8 lg:min-h-[34rem] lg:px-10 lg:py-10">
            <Image src={homepageMedia.hero.src} alt="" fill preload sizes="(max-width: 1023px) 100vw, 62vw" className="-z-20 object-cover object-center" />
            <div className="absolute inset-0 -z-10 bg-linear-to-t from-[#090f2c] via-[#090f2c]/80 to-[#0c2157]/5" />
            <p className="mb-3 font-semibold text-[#ffd1c5]">Get Custom Travel Quotes</p>
            <h1 className="text-[clamp(2.1rem,5vw,4.6rem)] sm:max-w-[15ch] leading-[1.01] font-bold tracking-[-0.055em]">Your trip. Your requirements.</h1>
            <p className="mt-4 max-w-md text-base leading-relaxed text-white sm:text-lg">Tell us your travel requirements and compare personalized offers from eligible travel providers.</p>
          </header>
          {context && charterHref ? (
            <div className="scroll-mt-6 space-y-4 rounded-2xl bg-background p-4 text-foreground sm:p-6" id="plan">
              <CharterPlanningSummary context={context} canSubmit={canSubmit} />
              <div className="flex flex-wrap items-center gap-3">
                {signedIn ? (
                  <Button asChild><Link href={charterHref.replace("/custom-trips", newRequestPath)}>Continue planning <ArrowRight aria-hidden /></Link></Button>
                ) : (
                  <Button asChild><Link href={authLink("/login", charterHref)}>Sign in</Link></Button>
                )}
                <Link href={charterPath} className="focus-ring text-label font-semibold text-link">Back to Bus Rentals</Link>
              </div>
            </div>
          ) : <PublicPlanForm key={JSON.stringify(plan)} plan={plan} earliestDate={transportClock().date} />}
        </Container>
      </div>
      <Container className="space-y-10 py-section md:space-y-14">
        <QuoteJourney />
        <LandingSection title="What you can compare" intro="Illustrative comparison for a Pokhara trip. These examples show how differences in service scope could appear when quotations are available.">
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              { name: "Example A · Transport only", scope: "Private vehicle and driver", price: "NPR 32,000", flexibility: "Fixed pickup and return", exclusions: "Accommodation and meals" },
              { name: "Example B · Transport and stay", scope: "Private vehicle, driver and two nights", price: "NPR 48,000", flexibility: "Pickup time by arrangement", exclusions: "Meals and activity tickets" },
            ].map(({ name, scope, price, flexibility, exclusions }) => (
              <article key={name} className="space-y-3 rounded-xl border border-t-4 border-t-[#164dc7] bg-card p-4 sm:p-5">
                <h3 className="text-card-title font-title">{name}</h3>
                <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-label">
                  <dt className="font-semibold">Example total</dt><dd>{price}</dd>
                  <dt className="font-semibold">Includes</dt><dd>{scope}</dd>
                  <dt className="font-semibold">Timing</dt><dd>{flexibility}</dd>
                  <dt className="font-semibold">Excludes</dt><dd>{exclusions}</dd>
                </dl>
              </article>
            ))}
          </div>
        </LandingSection>

        <LandingSection title="Make the trip fit your plans">
          <div className="grid gap-4 md:grid-cols-3">
            {benefits.map(({ icon: Icon, title, detail }) => (
              <div key={title} className="space-y-2">
                <Icon aria-hidden className="text-primary" />
                <h3 className="text-card-title font-title">{title}</h3>
                <p className="text-label text-muted-foreground">{detail}</p>
              </div>
            ))}
          </div>
        </LandingSection>

        <LandingSection title="Start with a trip idea" intro="Use one of these examples to prefill an editable plan.">
          <div className="grid gap-4 sm:grid-cols-3">
            {inspiration.map(({ id, title, detail, media, duration, service }) => (
              <article key={id} className="overflow-hidden rounded-xl border bg-card">
                <div className="relative aspect-[16/10]"><CardImage media={media} sizes="(max-width: 639px) 100vw, 33vw" /></div>
                <div className="space-y-2 p-4">
                  <h3 className="text-card-title font-title">{title}</h3>
                  <p className="text-label text-muted-foreground">{detail}</p>
                  <Link href={publicPlanHref("/custom-trips", { destination: id, duration, service }) + "#plan"}
                    className="focus-ring inline-flex min-h-touch items-center gap-1 text-label font-semibold text-link">
                    Use this trip idea <ArrowRight aria-hidden className="size-4" />
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </LandingSection>

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#eef4ff] p-5 sm:p-7">
          <div><h2 className="text-card-title font-title">Run a travel business in Nepal?</h2><p className="text-label text-muted-foreground">See how the partner programme will work for local suppliers.</p></div>
          <Button asChild variant="outline"><Link href="/partners">Become a Supplier</Link></Button>
        </div>

        <LandingFaq entries={[
          ["Can I plan a trip with several services?", "Yes. You can combine Hotels & Stays, Transport, Bus Rentals and Tours & Experiences in one private request."],
          ["Is my budget a supplier price?", "Your budget describes what you intend to spend. Suppliers will give their own prices and terms once quotations are available."],
          ["Who can see my draft?", "Your draft is accessible through your signed-in account. Supplier matching is currently unavailable."],
          ["Can I plan for a group larger than one coach?", "Yes. Add your full group size and describe the routes, stops and vehicles you need. The published coach examples remain separate."],
        ]} />
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#0b1b4d] p-5 text-white sm:p-8">
          <h2 className="text-section-title font-title">Ready to plan your Nepal trip?</h2>
          <Button asChild><Link href="#plan"><ClipboardList aria-hidden /> {context ? "Review charter details" : "Plan your trip"}</Link></Button>
        </div>
        <StayPhotoCredits credits={[...homepagePhotoCredits.filter(({ title }) => /phewa|chitwan/i.test(title)), ...rentalPhotoCredits.slice(0, 1)]} />
      </Container>
    </>
  );
}
