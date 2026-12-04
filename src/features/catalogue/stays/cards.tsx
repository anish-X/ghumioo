import Link from "next/link";
import { ComparisonRow } from "@/components/marketplace/comparison-row";
import { MapPin } from "lucide-react";
import { CardImage } from "@/components/marketplace/card-image";
import { PriceDisplay } from "@/components/marketplace/listing-cards";
import { formatNpr } from "@/lib/money";
import { listingHref } from "@/server/listings/catalogue";
import type { StayProduct } from "@/server/listings/stays";
import { stayKindNames, staySearchHref, type StayCriteria } from "./search";
import { calculateStaySelection } from "./selection";

export function StayCard({ stay, criteria, row = false }: { stay: StayProduct; criteria?: StayCriteria; row?: boolean }) {
  const room = stay.rooms[0];
  const rate = room.rates[0];
  const selection = criteria && calculateStaySelection(stay, room.id, rate.id, criteria).selection;
  const href = staySearchHref(listingHref(stay), criteria);

  if (row) {
    const nights = selection?.nights;
    return <ComparisonRow slot="stay-card" title={stay.name} href={href} media={stay.illustratedBy} property
      kind={stayKindNames[stay.kind]} action="View rooms"
      details={<>
        <p className="text-label text-muted-foreground">{stay.area}, {stay.destination.label}</p>
        <p className="text-label">{room.name} · Up to {room.maxAdults} adults per room</p>
        <p className="text-meta text-muted-foreground">{rate.name} · Area photo</p>
      </>}
      price={{ amountMinor: rate.amountMinor, unit: "room per night" }}
      estimate={selection && <>
        <strong className="text-foreground tabular-nums">{formatNpr(selection.totalMinor)}</strong>
        {` total for ${selection.rooms} ${selection.rooms === 1 ? "room" : "rooms"} and ${nights} ${nights === 1 ? "night" : "nights"}`}
      </>} />;
  }

  return (
    <article data-slot="stay-card" className="group/stay relative isolate grid min-w-0 grid-rows-[auto_1fr] overflow-hidden rounded-xl border bg-card hover:border-input focus-within:border-ring">
      <div className="relative aspect-[1.55] overflow-hidden bg-muted">
        <CardImage media={stay.illustratedBy} sizes="(min-width: 1024px) 285px, 50vw" />
      </div>
      <div className="grid min-w-0 gap-3 p-3 sm:p-4">
        <div className="min-w-0 space-y-1">
          <p className="text-meta font-medium text-muted-foreground">{stayKindNames[stay.kind]}</p>
          <h3 className="text-card-title leading-tight font-semibold wrap-anywhere">
            <Link href={href} className="after:absolute after:inset-0 after:z-10 group-hover/stay:underline focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring">
              {stay.name}
            </Link>
          </h3>
          <p className="flex items-center gap-1.5 text-label text-muted-foreground"><MapPin aria-hidden className="size-4 shrink-0" />{stay.area}, {stay.destination.label}</p>
          <p className="pt-1 text-label">{room.name} <span aria-hidden>·</span> Up to {room.maxAdults} adults per room</p>
        </div>
        <div className="min-w-0 space-y-1">
          <span className="block text-meta text-muted-foreground">Example nightly rate</span>
          <PriceDisplay amountMinor={rate.amountMinor} unit="room per night" />
          {selection && <p className="text-meta text-muted-foreground"><strong className="text-foreground tabular-nums">{formatNpr(selection.totalMinor)}</strong> example stay total</p>}
        </div>
      </div>
    </article>
  );
}
