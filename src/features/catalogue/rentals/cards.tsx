import Link from "next/link";
import { ArrowRight, Briefcase, Gauge, MapPin, Users } from "lucide-react";
import { CardImage } from "@/components/marketplace/card-image";
import { PriceDisplay } from "@/components/marketplace/listing-cards";
import { formatNpr } from "@/lib/money";
import { cn } from "@/lib/utils";
import { rentalPrice } from "./search";
import type { RentalOffer, RentalSpecifications } from "./types";

export function RentalSpecificationList({ specifications }: { specifications: RentalSpecifications }) {
  const { transmission, seats, bags, fuel, engineCc, features, equipment } = specifications;
  return (
    <ul aria-label="Vehicle specifications" className="flex flex-wrap gap-x-3 gap-y-1 text-label text-muted-foreground">
      <li className="inline-flex items-center gap-1.5"><Gauge className="size-4 shrink-0" aria-hidden />{transmission}</li>
      <li className="inline-flex items-center gap-1.5"><Users className="size-4 shrink-0" aria-hidden />{seats} seats</li>
      {bags !== undefined && <li className="inline-flex items-center gap-1.5"><Briefcase className="size-4 shrink-0" aria-hidden />{bags} bags</li>}
      {fuel && <li>{fuel}</li>}
      {engineCc && <li>{engineCc} cc</li>}
      {features?.map((feature) => <li key={feature}>{feature}</li>)}
      {equipment?.map((item) => <li key={item}>{item}</li>)}
    </ul>
  );
}

export function RentalCard({ offer, href, minutes, compact }: {
  offer: RentalOffer; href: string; minutes?: number; compact?: boolean;
}) {
  const { specifications, vehicleClass, terms, make, model } = offer.option;
  const price = minutes ? rentalPrice(terms, minutes).price : undefined;

  return (
    <article data-slot="rental-card" className={cn("group relative grid min-w-0 overflow-hidden rounded-xl border bg-card hover:border-input",
      !compact && "sm:grid-cols-[minmax(8rem,0.8fr)_minmax(0,1.3fr)_minmax(9rem,0.75fr)] sm:items-center")}>
      <div className={cn("relative aspect-[16/9] min-w-0 overflow-hidden bg-muted", !compact && "sm:m-3 sm:aspect-[4/3] sm:rounded-lg")}>
        <CardImage media={offer.photos[0]} sizes={compact ? "(min-width: 1024px) 300px, (min-width: 640px) 50vw, 100vw" : "(min-width: 640px) 240px, 100vw"} />
      </div>
      <div className="min-w-0 space-y-1.5 px-3 py-3 sm:px-4">
        <p className="text-meta text-muted-foreground">{vehicleClass.label} class{make && ` · ${make}`}{model && ` ${model}`}</p>
        <h3 className="text-card-title font-title group-hover:text-link">
          <Link href={href} className="rounded-sm after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:-outline-offset-2 focus-visible:after:outline-2 focus-visible:after:outline-ring">
            {offer.title}
          </Link>
        </h3>
        <RentalSpecificationList specifications={specifications} />
        <p className="flex items-center gap-1.5 text-label text-muted-foreground">
          <MapPin className="size-4 shrink-0" aria-hidden />{offer.pickup.label} pickup
        </p>
        {!compact && <p className="text-meta text-muted-foreground">
          {offer.returns.length > 1 ? `Return in ${offer.returns.map(({ label }) => label).join(" or ")}` : "Return to pickup city"}
        </p>}
      </div>
      <div className={cn("flex min-w-0 flex-wrap items-center justify-between gap-2 border-t px-3 py-3 sm:px-4",
        !compact && "sm:flex-col sm:items-end sm:border-t-0 sm:border-l sm:text-right")}>
        <div>
          <PriceDisplay amountMinor={terms.rate.amountMinor} unit="vehicle per day" />
          {price && <p className="mt-1 text-meta text-muted-foreground">
            <strong className="text-label text-foreground tabular-nums">{formatNpr(price.totalMinor)}</strong> example total
          </p>}
        </div>
        <span aria-hidden="true" className="inline-flex min-h-touch items-center gap-1 rounded-lg bg-secondary px-2 text-label font-semibold text-secondary-foreground">
          View vehicle <ArrowRight className="size-4 shrink-0" />
        </span>
      </div>
    </article>
  );
}
