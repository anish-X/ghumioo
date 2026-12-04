import Link from "next/link";
import { ArrowRight, Briefcase, CarFront, Users } from "lucide-react";
import { CardImage } from "@/components/marketplace/card-image";
import { PriceDisplay } from "@/components/marketplace/listing-cards";
import { cn } from "@/lib/utils";
import { transportPriceUnit } from "./search";
import type { TransportOption, TransportRoute, TransportService } from "./types";

export function TransportRouteLabel({ route }: { route: TransportRoute }) {
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
      <span>{route.origin.label}</span><ArrowRight className="size-4 shrink-0" aria-hidden />
      <span className="sr-only">to</span><span>{route.destination.label}</span>
    </span>
  );
}

export function TransportCapacity({ option, showVehicle = true }: { option: TransportOption; showVehicle?: boolean }) {
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-label text-muted-foreground">
      {showVehicle && <span className="inline-flex items-center gap-1.5"><CarFront className="size-4" aria-hidden />{option.name}</span>}
      <span className="inline-flex items-center gap-1.5"><Users className="size-4" aria-hidden />Up to {option.maxPassengers} passengers</span>
      <span className="inline-flex items-center gap-1.5"><Briefcase className="size-4" aria-hidden />{option.maxBags} bags</span>
    </span>
  );
}

export function TransportCard({ service, route, option, href, compact }: {
  service: TransportService; route: TransportRoute; option: TransportOption; href: string; compact?: boolean;
}) {
  return (
    <article data-slot="transport-card"
      className={cn("group relative grid min-w-0 items-center gap-3 rounded-xl border bg-card p-3 hover:border-input sm:p-4",
        !compact && "sm:grid-cols-[7.5rem_minmax(0,1fr)_auto] sm:gap-4")}>
      {!compact && <div className="relative hidden aspect-[4/3] overflow-hidden rounded-lg bg-muted sm:block">
        <CardImage media={service.media} sizes="120px" />
      </div>}
      <div className="min-w-0 space-y-1.5">
        <p className="text-meta text-muted-foreground">{service.classification.label} · Private vehicle</p>
        <h3 className="text-card-title font-title group-hover:text-link">
          <Link href={href} className="rounded-sm after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-ring">
            {service.title}
          </Link>
        </h3>
        <p className="text-label font-medium"><TransportRouteLabel route={route} /></p>
        <TransportCapacity option={option} />
      </div>
      <div className={cn("flex flex-wrap items-center justify-between gap-2 border-t pt-2.5",
        !compact && "sm:flex-col sm:items-end sm:border-t-0 sm:border-l sm:pt-0 sm:pl-4 sm:text-right")}>
        <PriceDisplay amountMinor={option.fare.amountMinor} unit={transportPriceUnit} />
        <span aria-hidden="true" className="inline-flex min-h-touch items-center gap-1 rounded-lg bg-secondary px-2.5 text-label font-semibold text-secondary-foreground">
          View details <ArrowRight aria-hidden className="size-4 shrink-0" />
        </span>
      </div>
    </article>
  );
}
