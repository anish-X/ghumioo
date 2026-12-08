import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { ArrowRight, CalendarCheck, Compass, MapPinned, Settings2, Users } from "lucide-react";
import { Container } from "@/components/layout/layout";
import { CardImage } from "@/components/marketplace/card-image";
import { Button } from "@/components/ui/button";
import { LandingFaq, LandingSection } from "@/components/travel-requests/landing-sections";
import { categoryGroups } from "@/config/categories";
import { homepageMedia, homepagePhotoCredits } from "@/data/fixtures/homepage/content";
import { StayPhotoCredits } from "@/features/catalogue/stays/photo-credits";
import { rentalPhotoCredits, rentalPhotos } from "@/data/fixtures/rentals/photos";
import { supplierSubmissionEnabled } from "@/server/supplier-onboarding/config";
import { authLink } from "@/server/auth/return-path";

export const metadata: Metadata = {
  title: "Become a Supplier · Ghumioo",
  description: "Explore Ghumioo's partner programme for Nepal's stays, tour operators, transport businesses and experience providers.",
  alternates: { canonical: "/partners" },
};

const categoryMedia = { "things-to-do": homepageMedia.poonHill, stays: homepageMedia.lodge, transport: rentalPhotos.carRoad, events: homepageMedia.bhaktapur };
const apply = "/partners/apply";

export default async function PartnerPage() {
  await connection();
  const open = supplierSubmissionEnabled();
  return (
    <>
      <div className="border-b bg-[#f4f7fe]">
        <Container className="grid items-center gap-6 py-8 sm:gap-8 sm:py-12 md:grid-cols-2 lg:gap-12 lg:py-16">
          <header className="max-w-xl space-y-4">
            <p className="font-semibold text-primary">Become a Supplier</p>
            <h1 className="text-[clamp(2.25rem,4.6vw,4rem)] leading-[1.08] font-bold tracking-[-0.05em]">Grow your travel business with Ghumioo</h1>
            <p className="max-w-lg text-base leading-relaxed sm:text-lg">Connect your Nepal-based stays, tours, transport and experiences with travellers planning their next trip.</p>
            <div className="flex flex-wrap items-center gap-4 pt-1">
              <Button asChild><Link href={apply}>Apply to become a supplier <ArrowRight aria-hidden /></Link></Button>
              <Link className="focus-ring inline-flex min-h-touch items-center text-label font-semibold text-link underline underline-offset-4" href={authLink("/login", "/supplier")}>Partner sign in</Link>
            </div>
          </header>
          <figure className="relative aspect-[16/10] overflow-hidden rounded-2xl bg-[#dde6f5] md:aspect-[5/4] lg:aspect-[4/3]">
            <CardImage media={{ ...homepageMedia.bandipur, loading: "eager" }} sizes="(max-width: 767px) 100vw, 50vw" />
          </figure>
        </Container>
      </div>
      <Container className="space-y-10 py-section md:space-y-14">
        <LandingSection title="Two ways to work with travellers">
          <div className="grid gap-4 sm:grid-cols-2">
            <article className="space-y-3 rounded-xl bg-[#f2f6ff] p-5 sm:p-6">
              <CalendarCheck aria-hidden className="text-primary" />
              <h3 className="text-card-title font-title">Direct listings</h3>
              <p className="text-body text-muted-foreground">Publish bookable services with your own prices, availability and service terms once supplier publishing opens for your category.</p>
            </article>
            <article className="space-y-3 rounded-xl bg-[#f2f6ff] p-5 sm:p-6">
              <Compass aria-hidden className="text-primary" />
              <h3 className="text-card-title font-title">Travel Bidding opportunities</h3>
              <p className="text-body text-muted-foreground">When matching opens, eligible suppliers can review relevant trip requirements and decide which requests to quote for privately.</p>
            </article>
          </div>
        </LandingSection>

        <LandingSection title="What the partner programme is designed for">
          <div className="grid gap-4 md:grid-cols-3">
            {([
              [MapPinned, "Reach travellers in Nepal", "Show your services where travellers are already exploring stays, transport and things to do."],
              [Settings2, "Set your service terms", "Choose the scope, availability and price that work for your business."],
              [Users, "Manage access as a team", "Verified owners can already invite members and manage access in their organization workspace."],
            ] as const).map(([Icon, title, detail]) => (
              <article key={title} className="space-y-2 border-t pt-4">
                <Icon aria-hidden className="size-5 text-primary" />
                <h3 className="text-card-title font-title">{title}</h3>
                <p className="text-label text-muted-foreground">{detail}</p>
              </article>
            ))}
          </div>
        </LandingSection>

        <LandingSection title="Find your service category" intro="Ghumioo covers 14 travel and leisure categories across Nepal.">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {categoryGroups.map((group) => (
              <article key={group.id} className="overflow-hidden rounded-xl border bg-card">
                <div className="relative aspect-[16/9]"><CardImage media={categoryMedia[group.id]} sizes="(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 25vw" /></div>
                <div className="space-y-2 p-4">
                  <h3 className="text-card-title font-title">{group.label}</h3>
                  <ul className="divide-y text-label">
                    {group.categories.map((category) => <li key={category.id}><Link href={category.route} className="focus-ring flex min-h-touch items-center font-medium text-link">{category.name}</Link></li>)}
                  </ul>
                </div>
              </article>
            ))}
          </div>
        </LandingSection>

        <LandingSection title="From application to going live" intro={open ? "Start an application for review, or sign in to your existing workspace." : "Save an application draft now. Submission will open once the review requirements are ready."}>
          <ol className="grid gap-4 md:grid-cols-3">
            {[
              ["Apply", "Add your business details, service areas and categories in your private application."],
              ["Verify", "Ghumioo reviews your application. Business verification and commercial eligibility are separate checks."],
              ["Go live", "Prepare your services, review the commercial terms and publish when your category is enabled."],
            ].map(([title, detail], index) => (
              <li key={title} className="space-y-2 border-t-2 border-primary pt-3">
                <span className="text-label font-semibold text-primary">Step {index + 1}</span>
                <h3 className="text-card-title font-title">{title}</h3>
                <p className="text-label text-muted-foreground">{detail}</p>
              </li>
            ))}
          </ol>
        </LandingSection>

        <LandingFaq entries={[
          ["What are the fees?", "Ghumioo’s planned model combines commission on completed bookings with subscription options. Applicable terms will be disclosed before suppliers participate."],
          ["How do payouts work?", "Settlement timing, deductions, cancellations and payout conditions will be covered in the applicable partner terms."],
          ["Can I apply now?", open ? "You can create and submit a business application for review." : "You can prepare and save a private draft. Application submission is currently closed."],
          ["Does joining guarantee bookings?", "Demand varies by category, location, availability and traveller needs."],
        ]} />
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#0b1b4d] p-5 text-white sm:p-8">
          <h2 className="text-section-title font-title">Bring your business to Ghumioo</h2>
          <Button asChild><Link href={apply}>Apply to become a supplier <ArrowRight aria-hidden /></Link></Button>
        </div>
        <StayPhotoCredits credits={[...homepagePhotoCredits.filter(({ title }) => /bandipur main street|ghandruk guesthouse|sunrise from poon hill|bhaktapur durbar square/i.test(title)), rentalPhotoCredits[0]!]} />
      </Container>
    </>
  );
}
