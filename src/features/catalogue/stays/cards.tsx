import Link from "next/link";
import { ArrowRight, MapPin } from "lucide-react";
import { CardImage } from "@/components/marketplace/card-image";
import { PriceDisplay } from "@/components/marketplace/listing-cards";
import { formatNpr } from "@/lib/money";
import { cn } from "@/lib/utils";
import { listingHref } from "@/server/listings/catalogue";
import type { StayProduct } from "@/server/listings/stays";
import { stayKindNames, staySearchHref, type StayCriteria } from "./search";
import { calculateStaySelection } from "./selection";

export function StayCard({ stay, criteria, row = false }: { stay: StayProduct; criteria?: StayCriteria; row?: boolean }) {
  const room = stay.rooms[0];
  const rate = room.rates[0];
  const selection = criteria && calculateStaySelection(stay, room.id, rate.id, criteria).selection;
  const href = staySearchHref(listingHref(stay), criteria);

  return (
    <article data-slot="stay-card" className={cn(
      "group/stay relative isolate grid min-w-0 overflow-hidden rounded-xl border bg-card hover:border-input focus-within:border-ring",
      row ? "sm:grid-cols-[minmax(10rem,27%)_minmax(0,1fr)]" : "grid-rows-[auto_1fr]",
    )}>
      <div className={cn("relative overflow-hidden bg-muted", row ? "aspect-[2.15] sm:aspect-auto sm:min-h-48" : "aspect-[1.55]")}>
        <CardImage media={stay.illustratedBy} sizes={row ? "(min-width: 640px) 280px, 100vw" : "(min-width: 1024px) 285px, 50vw"} />
      </div>
      <div className={cn("grid min-w-0 gap-3 p-3 sm:p-4", row && "md:grid-cols-[minmax(0,1fr)_minmax(9rem,auto)]")}>
        <div className="min-w-0 space-y-1">
          <p className="text-meta font-medium text-muted-foreground">{stayKindNames[stay.kind]}</p>
          <h3 className={cn("wrap-anywhere font-semibold leading-tight", row ? "text-xl" : "text-card-title")}>
            <Link href={href} className="after:absolute after:inset-0 after:z-10 group-hover/stay:underline focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring">
              {stay.name}
            </Link>
          </h3>
          <p className="flex items-center gap-1.5 text-label text-muted-foreground"><MapPin aria-hidden className="size-4 shrink-0" />{stay.area}, {stay.destination.label}</p>
          <p className="pt-1 text-label">{room.name} <span aria-hidden>·</span> Up to {room.maxAdults} adults per room</p>
          {row && <p className="text-meta text-muted-foreground">{rate.name}</p>}
        </div>
        <div className={cn("min-w-0 space-y-1", row && "border-t pt-2 md:self-stretch md:border-t-0 md:border-l md:pt-0 md:pl-3 md:text-right")}>
          <span className="block text-meta text-muted-foreground">Example nightly rate</span>
          <PriceDisplay amountMinor={rate.amountMinor} unit="room per night" />
          {selection && <p className="text-meta text-muted-foreground"><strong className="text-foreground tabular-nums">{formatNpr(selection.totalMinor)}</strong> example stay total</p>}
          {row && <span aria-hidden className="mt-2 inline-flex items-center gap-1.5 text-label font-semibold text-link">View rooms <ArrowRight className="size-4" /></span>}
        </div>
      </div>
    </article>
  );
}
