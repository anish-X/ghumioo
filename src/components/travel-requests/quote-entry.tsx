import Link from "next/link";
import { ArrowRight, BedDouble, Bus, CarFront, ClipboardList, Footprints, ListChecks, LockKeyhole, MessagesSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { consumerQuotationCategories, supportsConsumerQuotation, type ConsumerQuotationCategory } from "@/config/category-capabilities";
import { categories, type CategoryId } from "@/config/categories";
import { newRequestPath, publicPlanHref } from "@/features/travel-requests/planning";

const entry = {
  "hotels-stays": { icon: BedDouble, title: "Planning a group stay or a longer holiday?", text: "Request personalized accommodation offers for your destination, dates, room requirements and budget.", action: "Request hotel quotes" },
  transport: { icon: CarFront, title: "Need a vehicle for your own itinerary?", text: "Compare transport offers based on your pickup location, destination and passenger count.", action: "Request transport quotes" },
  "bus-rentals": { icon: Bus, title: "Travelling together? Find the right bus.", text: "Get customized bus rental offers for school trips, family outings, corporate events and group tours.", action: "Get bus rental quotes" },
  "tours-experiences": { icon: Footprints, title: "Prefer a tour shaped around your interests?", text: "Tell us your interests, dates and preferred itinerary to receive personalized tour offers.", action: "Request custom tour quotes" },
} satisfies Record<ConsumerQuotationCategory, { icon: typeof Bus; title: string; text: string; action: string }>;

const steps = [
  { icon: ClipboardList, label: "Tell us your plans", copy: "Choose services, dates and the places you need them." },
  { icon: MessagesSquare, label: "Receive personalized offers", copy: "Eligible local providers can respond after you consent." },
  { icon: ListChecks, label: "Compare and choose", copy: "Review anonymous offers and shortlist the ones you like." },
  { icon: LockKeyhole, label: "Pay and connect", copy: "A future step after your choice and verified payment." },
];

export function QuoteJourney() {
  return <section aria-labelledby="quote-journey" className="space-y-4">
    <h2 id="quote-journey" className="text-section-title font-title">How it works</h2>
    <ol className="grid gap-4 min-[440px]:grid-cols-2 lg:grid-cols-4">
      {steps.map(({ icon: Icon, label, copy }) => <li key={label} className="space-y-1 border-t pt-3">
        <Icon aria-hidden className="size-6 text-primary" />
        <h3 className="text-card-title font-title">{label}</h3>
        <p className="text-label text-muted-foreground">{copy}</p>
      </li>)}
    </ol>
    <details className="text-label">
      <summary className="focus-ring min-h-11 cursor-pointer py-3 font-semibold text-link">What stays private and when an offer expires</summary>
      <p className="max-w-3xl pb-3 text-muted-foreground">Requesting and shortlisting quotes is non-binding. Providers may need to confirm availability. Each offer has its own validity period. Contacts and provider identities stay protected before authorized disclosure.</p>
    </details>
  </section>;
}

export function HomeQuoteEntry() {
  return <section aria-labelledby="quotation-title" className="space-y-5 rounded-2xl border bg-card p-4 sm:p-6">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-2xl space-y-2">
        <h2 id="quotation-title" className="text-section-title font-title">Get custom travel quotes</h2>
        <p className="text-body text-muted-foreground">Tell us what you need and compare personalized, anonymous offers from eligible travel providers. Request one service or combine several for your trip.</p>
      </div>
      <Button asChild><Link href="/custom-trips">Get custom travel quotes <ArrowRight aria-hidden /></Link></Button>
    </div>
    <ul className="grid gap-2 min-[430px]:grid-cols-2 lg:grid-cols-4">
      {consumerQuotationCategories.map(id => {
        const { icon: Icon, action } = entry[id];
        const name = categories.find(item => item.id === id)!.name;
        return <li key={id}><a href={publicPlanHref(newRequestPath, {service:id})}
          className="focus-ring flex min-h-14 items-center gap-2 rounded-xl border bg-background px-3 py-2 text-label font-semibold hover:bg-secondary">
          <Icon aria-hidden className="size-5 shrink-0 text-primary" /><span>{name}</span><span className="sr-only"> · {action}</span>
          <ArrowRight aria-hidden className="ml-auto size-4 shrink-0 text-link" />
        </a></li>;
      })}
    </ul>
    <p className="text-label text-muted-foreground">Share your requirements, review the offers you receive and shortlist any you like. Requesting quotes carries no booking commitment.</p>
  </section>;
}

export function CategoryQuoteBanner({ category }: { category: CategoryId }) {
  if (!supportsConsumerQuotation(category)) return null;
  const { icon: Icon, title, text, action } = entry[category];
  return <section aria-labelledby="category-quote-title" className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-secondary p-4 sm:p-6">
    <div className="flex min-w-0 items-start gap-3">
      <Icon aria-hidden className="mt-1 size-6 shrink-0 text-primary" />
      <div className="max-w-2xl space-y-1">
        <h2 id="category-quote-title" className="text-card-title font-title">{title}</h2>
        <p className="text-label text-muted-foreground">{text}</p>
      </div>
    </div>
    <Button asChild><a href={publicPlanHref(newRequestPath,{service:category})}>{action} <ArrowRight aria-hidden /></a></Button>
  </section>;
}
