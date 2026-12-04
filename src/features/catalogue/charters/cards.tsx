import Link from "next/link";
import { ComparisonRow } from "@/components/marketplace/comparison-row";
import { ArrowRight, Briefcase, BusFront, Users } from "lucide-react";
import { CardImage } from "@/components/marketplace/card-image";
import { PriceDisplay } from "@/components/marketplace/listing-cards";
import { TransportRouteLabel } from "@/features/catalogue/transport/cards";
import { charterPriceUnit } from "./search";
import type { CharterRoute, CharterService } from "./types";

export function CharterCapacity({ service }: { service: Pick<CharterService, "vehicle" | "terms"> }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-label text-muted-foreground">
      <li className="inline-flex items-center gap-1.5"><Users className="size-4 shrink-0" aria-hidden /> {service.vehicle.seats} seats</li>
      <li className="inline-flex items-center gap-1.5"><Briefcase className="size-4 shrink-0" aria-hidden />
        {service.vehicle.bags === undefined ? "Luggage capacity on request" : `Up to ${service.vehicle.bags} bags`}
      </li>
      {service.terms.driverIncluded && <li className="inline-flex items-center gap-1.5"><BusFront className="size-4 shrink-0" aria-hidden /> Driver included</li>}
    </ul>
  );
}

export function CharterCard({ service, route, href, compact }: {
  service: CharterService; route: CharterRoute; href: string; compact?: boolean;
}) {
  if (!compact) {
    return <ComparisonRow slot="charter-card" title={service.title} href={href} media={service.media}
      kind={`${service.vehicle.label} · One-way charter`} action="View charter"
      details={<>
        <div className="text-label font-medium"><TransportRouteLabel route={route} /></div>
        <CharterCapacity service={service} />
      </>}
      price={{ amountMinor: service.terms.fare.amountMinor, unit: "charter trip" }} />;
  }

  return (
    <article data-slot="charter-card" className="group relative grid min-w-0 overflow-hidden rounded-xl border bg-card">
      <div className="relative aspect-[2/1] overflow-hidden bg-muted">
        <CardImage media={service.media} sizes="(min-width: 1024px) 380px, (min-width: 640px) 50vw, 100vw" />
      </div>
      <div className="min-w-0 space-y-1.5 p-3 sm:p-4">
        <p className="text-meta font-medium text-muted-foreground">{service.vehicle.label} · One-way charter</p>
        <h3 className="text-card-title font-title group-hover:text-link">
          <Link href={href} className="rounded-sm after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring">
            {service.title}
          </Link>
        </h3>
        <div className="text-label font-medium"><TransportRouteLabel route={route} /></div>
        <CharterCapacity service={service} />
      </div>
      <div className="mx-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t py-2.5 sm:mx-4">
        <div>
          <p className="text-meta text-muted-foreground">Example fare</p>
          <PriceDisplay amountMinor={service.terms.fare.amountMinor} unit={charterPriceUnit} />
        </div>
        <span aria-hidden="true" className="inline-flex min-h-touch items-center gap-1 rounded-lg bg-secondary px-2.5 text-label font-semibold text-secondary-foreground">
          View charter details <ArrowRight className="size-4 shrink-0" aria-hidden />
        </span>
      </div>
    </article>
  );
}
