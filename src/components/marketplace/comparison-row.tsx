import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { CardImage, type CardMedia } from "./card-image";
import { PriceDisplay, type PriceDisplayProps } from "./listing-cards";
import { cn } from "@/lib/utils";

export function ComparisonRow({ slot, title, href, media, kind, details, price, estimate, action, property }: {
  slot: string;
  title: string;
  href: string;
  media?: CardMedia;
  kind: string;
  details: ReactNode;
  price: PriceDisplayProps;
  estimate?: ReactNode;
  action: string;
  property?: boolean;
}) {
  return (
    <article data-slot={slot}
      className={cn("group relative grid min-w-0 grid-cols-[5rem_minmax(0,1fr)] items-start gap-x-3 gap-y-2 rounded-xl border bg-card p-3 hover:border-input focus-within:border-ring sm:gap-x-4 sm:p-4",
        property ? "sm:grid-cols-[9rem_minmax(0,1fr)] md:grid-cols-[10rem_minmax(0,1fr)_minmax(9rem,25%)] xl:grid-cols-[12rem_minmax(0,1fr)_minmax(10rem,25%)]"
          : "sm:grid-cols-[7rem_minmax(0,1fr)_minmax(9rem,25%)] xl:grid-cols-[9rem_minmax(0,1fr)_minmax(10rem,25%)]")}>
      <div data-slot="listing-media" className="relative aspect-[4/3] overflow-hidden rounded-lg bg-muted">
        <CardImage media={media} fit={property ? "cover" : "contain"} compactFallback sizes={property ? "(min-width: 1280px) 192px, (min-width: 640px) 160px, 80px"
          : "(min-width: 1280px) 144px, (min-width: 640px) 112px, 80px"} />
      </div>
      <div className="min-w-0 space-y-1">
        <p className="text-meta wrap-anywhere text-muted-foreground">{kind}</p>
        <h3 className="text-base leading-snug font-semibold group-hover:underline">
          <Link href={href} className="wrap-anywhere after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring">
            {title}
          </Link>
        </h3>
        {details}
      </div>
      <div className={cn("col-span-full flex min-w-0 flex-wrap items-end justify-between gap-2 border-t pt-2",
        property ? "md:col-span-1 md:block md:space-y-2 md:border-t-0 md:border-l md:pt-0 md:pl-3 md:text-right"
          : "sm:col-span-1 sm:block sm:space-y-2 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-3 sm:text-right")}>
        <div className="min-w-0">
          <PriceDisplay {...price} comparison />
          {estimate && <p className="mt-1 text-meta wrap-anywhere text-muted-foreground">{estimate}</p>}
        </div>
        <span aria-hidden className="inline-flex min-h-touch items-center gap-1 rounded-lg bg-primary px-2.5 text-label font-semibold text-primary-foreground group-hover:bg-primary-hover">
          {action}<ArrowRight className="size-4 shrink-0" />
        </span>
      </div>
    </article>
  );
}
