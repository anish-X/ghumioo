import type { ReactNode } from "react";
import { Clock, MapPin, Star } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { formatNpr } from "@/lib/money";
import { CardImage, type CardMedia } from "./card-image";

type PriceUnit = "guest" | "night" | "room per night" | "ticket" | "vehicle per day" | "charter trip" | "trip" | "vehicle / one-way trip" | "adult admission" | "child admission" | "participant";

export interface PriceDisplayProps {
  amountMinor: number;
  unit: PriceUnit;
  from?: boolean;
  locale?: string;
  comparison?: boolean;
}

export function PriceDisplay({
  amountMinor, unit, from = false, locale = "en-IN", comparison,
}: PriceDisplayProps) {
  const price = formatNpr(amountMinor, locale);
  const label = unit === "vehicle per day" && !comparison ? "per vehicle/day"
    : unit === "vehicle / one-way trip" && comparison ? "per vehicle per one-way trip"
      : `per ${unit}`;

  return (
    <p className="text-meta text-muted-foreground">
      {from && <>From </>}
      <strong className="text-card-title font-bold text-foreground tabular-nums">{price}</strong>
      {" "}<span className="inline-block">{label}</span>
    </p>
  );
}

export interface RatingDisplayProps {
  value: number;
  reviewCount: number;
  locale?: string;
}

export function RatingDisplay({ value, reviewCount, locale = "en-IN" }: RatingDisplayProps) {
  if (!Number.isFinite(value) || value < 0 || value > 5 || !Number.isInteger(reviewCount) || reviewCount < 1) return null;

  return (
    <span className="inline-flex flex-wrap items-center gap-x-1 text-meta text-muted-foreground">
      <Star className="size-3.5 fill-current text-warning" aria-hidden />
      <span className="sr-only">Rated </span>
      <strong className="font-semibold text-foreground tabular-nums">{value.toFixed(1)}</strong>
      <span className="sr-only">out of 5</span>
      <span>({new Intl.NumberFormat(locale).format(reviewCount)} {reviewCount === 1 ? "review" : "reviews"})</span>
    </span>
  );
}

interface ListingCardProps {
  title: string;
  href: string;
  location: string;
  media?: CardMedia;
  price: Omit<PriceDisplayProps, "unit">;
  rating?: RatingDisplayProps;
  action?: ReactNode;
  linkLabel?: string;
}

interface CardFrameProps extends ListingCardProps {
  kind: string;
  unit: PriceUnit;
  details: ReactNode;
  layout?: "stacked" | "row";
  ratio: string;
  fit?: "cover" | "contain";
  compact?: boolean;
  homepage?: boolean;
  attractionResult?: boolean;
  experienceDiscovery?: boolean;
  discovery?: boolean;
  mediaLabel?: string;
  estimate?: ReactNode;
}

function CardFrame({
  title, href, location, media, price, rating, action, kind, unit, details,
  layout = "stacked", ratio, fit, compact, homepage, attractionResult, experienceDiscovery, discovery, mediaLabel, linkLabel, estimate,
}: CardFrameProps) {
  return (
    <article
      data-slot="listing-card"
      className={cn(
        "control-transition relative isolate grid min-w-0 overflow-hidden border bg-card text-card-foreground hover:border-input focus-within:border-ring",
        compact ? "rounded-(--attractions-card-radius) sm:min-h-(--attractions-card-height)" : "rounded-xl",
        (homepage || discovery) && "rounded-[0.625rem]",
        attractionResult && "group/attraction-result h-full",
        layout === "row" ? "sm:grid-cols-[13.75rem_minmax(0,1fr)] lg:grid-cols-[15rem_minmax(0,1fr)]" : "grid-rows-[auto_1fr]",
      )}
    >
      <div className="flex items-center bg-muted">
        <div data-slot="listing-media" className={cn("relative w-full", ratio)}>
          <CardImage media={media} fit={fit} sizes={attractionResult ? "(min-width: 1280px) 275px, (min-width: 1024px) 36vw, (min-width: 640px) 47vw, calc(100vw - 40px)"
            : discovery ? "(min-width: 1280px) 290px, (min-width: 1024px) 24vw, (min-width: 640px) 32vw, 53vw"
            : homepage ? "(min-width: 1536px) 282px, (min-width: 1280px) 18.5vw, (min-width: 1024px) 23vw, (min-width: 640px) 32vw, 192px"
            : compact ? "(min-width: 640px) 216px, 163px"
              : layout === "row" ? "(min-width: 640px) 240px, 100vw" : "(min-width: 1024px) 285px, 80vw"} />
        </div>
      </div>
      <div data-slot="listing-body" className={cn("flex min-w-0 flex-col",
        attractionResult ? "gap-1 px-3 pt-3 pb-4 sm:min-h-36 sm:px-4"
          : compact || homepage || experienceDiscovery ? "gap-1 px-3 pt-2 pb-3" : "gap-2 p-3 lg:p-4", discovery && "gap-1 p-3")}>
        {(homepage || experienceDiscovery || discovery) && <p className="text-meta leading-tight wrap-anywhere text-muted-foreground">{location} <span aria-hidden>·</span> {kind}</p>}
        {!compact && !homepage && !attractionResult && !experienceDiscovery && !discovery && <p className="text-meta font-medium text-muted-foreground">{kind}</p>}
        <h3 className={compact ? "text-(length:--attractions-card-title-size) leading-(--attractions-card-title-leading) font-semibold"
          : homepage || discovery ? "text-product-compact font-title"
            : experienceDiscovery ? "text-[0.9375rem] leading-snug font-title"
            : attractionResult ? "text-base leading-6 font-semibold" : "text-card-title font-title"}>
          <Link href={href} aria-label={linkLabel} className={cn(
            "wrap-anywhere after:absolute after:inset-0 after:z-10 focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring",
            attractionResult ? "group-hover/attraction-result:underline" : !discovery && "line-clamp-2",
          )}>
            {title}
          </Link>
        </h3>
        {(compact || attractionResult) && (
          <p className="text-meta wrap-anywhere text-muted-foreground">{kind} <span aria-hidden>·</span> {location}</p>
        )}
        {!compact && !homepage && !attractionResult && !experienceDiscovery && !discovery && (
          <p className="flex items-start gap-1.5 text-meta text-muted-foreground">
            <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden /> <span>{location}</span>
          </p>
        )}
        {details}
        {mediaLabel && <p className="text-meta text-muted-foreground">{mediaLabel}</p>}
        {rating && <RatingDisplay {...rating} />}
        <div className={cn("mt-auto pt-1", attractionResult && "pt-2", layout === "row" && "sm:self-end")}>
          <PriceDisplay {...price} unit={unit} />
          {estimate}
        </div>
      </div>
      {action && <div className="absolute top-2 right-2 z-[11]">{action}</div>}
    </article>
  );
}

export function MarketplaceResultCard({ kind, unit, details, ...props }: ListingCardProps & {
  kind: string;
  unit: PriceDisplayProps["unit"];
  details?: string;
  estimate?: ReactNode;
}) {
  return <CardFrame {...props} kind={kind} unit={unit} ratio="aspect-[8/5]" attractionResult
    details={details && <p className="text-meta wrap-anywhere text-muted-foreground">{details}</p>} />;
}

interface ExperienceCardProps extends ListingCardProps {
  duration: string;
  experienceType?: string;
  detail?: string;
  discovery?: boolean;
  homepage?: boolean;
}

export function ExperienceCard({ duration, experienceType = "Experience", homepage, discovery, detail, ...props }: ExperienceCardProps) {
  return (
    <CardFrame {...props} kind={experienceType} unit="guest" ratio={homepage ? "aspect-[8/5]" : "aspect-activity"} homepage={homepage} experienceDiscovery={discovery} details={
      <p className="flex items-center gap-1.5 text-meta text-muted-foreground">
        {!homepage && <Clock className="size-3.5 shrink-0" aria-hidden />} {duration}{detail && ` · ${detail}`}
      </p>
    } />
  );
}

interface TicketCardProps extends ListingCardProps {
  admission: string;
  ticketType?: string;
  compact?: boolean;
}

export function TicketCard({ admission, ticketType = "Attraction ticket", compact, ...props }: TicketCardProps) {
  return (
    <CardFrame {...props} kind={ticketType} unit="ticket" compact={compact}
      ratio={compact ? "aspect-(--attractions-card-aspect)" : "aspect-activity"}
      details={<p className="text-meta text-muted-foreground">{admission}</p>} />
  );
}

export function TicketResultCard({
  admission, tier, ticketType, entryFormat, ...props
}: ListingCardProps & { admission: string; tier: string; ticketType: string; entryFormat?: string }) {
  return (
    <CardFrame {...props} kind={ticketType} unit="ticket" attractionResult
      ratio="aspect-[8/5]"
      details={
        <p className="text-meta text-muted-foreground">{admission} <span aria-hidden>·</span> {tier}{entryFormat && <> <span aria-hidden>·</span> {entryFormat}</>}</p>
      } />
  );
}

interface HotelCardProps extends ListingCardProps {
  roomType: string;
  occupancy: string;
  layout?: "row" | "stacked";
  homepage?: boolean;
}

export function HotelCard({ roomType, occupancy, layout = "row", homepage, ...props }: HotelCardProps) {
  return (
    <CardFrame {...props} kind="Stay" unit="night" layout={layout} ratio={homepage ? "aspect-[3/2]" : "aspect-stay"} homepage={homepage}
      details={<p className={cn("text-muted-foreground", homepage ? "text-meta" : "text-label")}>{roomType} · {occupancy}</p>} />
  );
}

interface VehicleCardProps extends ListingCardProps {
  vehicleType: string;
  seats: number;
  luggage?: number;
  transmission?: string;
  pricing: "vehicle per day" | "trip";
}

export function VehicleCard({ vehicleType, seats, luggage, transmission, pricing, ...props }: VehicleCardProps) {
  const attributes = [
    `${seats} ${seats === 1 ? "seat" : "seats"}`,
    luggage !== undefined && `${luggage} ${luggage === 1 ? "bag" : "bags"}`,
    transmission,
  ].filter(Boolean).join(" · ");

  return (
    <CardFrame {...props} kind={vehicleType} unit={pricing} layout="row" ratio="aspect-vehicle" fit="contain"
      details={<p className="text-label text-muted-foreground">{attributes}</p>} />
  );
}

export function DiscoveryListingCard({ kind, unit, details, mediaLabel, fit, ...props }: ListingCardProps & {
  kind: string;
  unit: PriceUnit;
  details?: string;
  mediaLabel?: string;
  fit?: CardFrameProps["fit"];
}) {
  return <CardFrame {...props} kind={kind} unit={unit} ratio="aspect-[8/5]" discovery mediaLabel={mediaLabel} fit={fit}
    details={details && <p className="text-meta wrap-anywhere text-muted-foreground">{details}</p>} />;
}
