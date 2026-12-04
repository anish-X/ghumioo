import Link from "next/link";
import { ComparisonRow } from "@/components/marketplace/comparison-row";
import { ArrowRight, Briefcase, Gauge, MapPin, Users } from "lucide-react";
import { CardImage } from "@/components/marketplace/card-image";
import { PriceDisplay } from "@/components/marketplace/listing-cards";
import { formatNpr } from "@/lib/money";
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

export function RentalCard({ offer, href, minutes, returnId, compact }: {
  offer: RentalOffer; href: string; minutes?: number; returnId?: string; compact?: boolean;
}) {
  const { specifications, vehicleClass, terms, make, model } = offer.option;
  const price = minutes ? rentalPrice(terms, minutes).price : undefined;

  if (!compact) {
    const returnLocation = offer.returns.find(({ id }) => id === returnId)?.label;
    const returns = offer.returns.map(({ label }) => label).join(" or ") || offer.pickup.label;
    return <ComparisonRow slot="rental-card" title={offer.title} href={href} media={offer.photos[0]}
      kind={vehicleClass.label} action="View vehicle"
      details={<>
        <RentalSpecificationList specifications={specifications} />
        <p className="text-meta text-muted-foreground">{offer.pickup.label} pickup · Return in {returnLocation ?? returns}</p>
      </>}
      price={{ amountMinor: terms.rate.amountMinor, unit: "vehicle per day" }}
      estimate={price && <>
        <strong className="text-foreground tabular-nums">{formatNpr(price.totalMinor)}</strong>
        {` estimated total · ${price.billableUnits} ${price.billableUnits === 1 ? "day" : "days"} billed`}
      </>} />;
  }

  return (
    <article data-slot="rental-card" className="group relative grid min-w-0 overflow-hidden rounded-xl border bg-card hover:border-input">
      <div className="relative aspect-[16/9] min-w-0 overflow-hidden bg-muted">
        <CardImage media={offer.photos[0]} sizes="(min-width: 1024px) 300px, (min-width: 640px) 50vw, 100vw" />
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

      </div>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-t px-3 py-3 sm:px-4">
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
