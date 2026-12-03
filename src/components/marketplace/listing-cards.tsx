import type { ReactNode } from "react";
import { Clock, MapPin, Star } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { CardImage, type CardMedia } from "./card-image";

type PriceUnit = "guest" | "night" | "ticket" | "vehicle per day" | "trip";

export interface PriceDisplayProps {
  amountMinor: number;
  unit: PriceUnit;
  from?: boolean;
  locale?: string;
}

export function PriceDisplay({
  amountMinor, unit, from = false, locale = "en-IN",
}: PriceDisplayProps) {
  const amount = amountMinor / 100;
  const price = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "NPR",
    currencyDisplay: "code",
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);

  return (
    <p className="text-meta text-muted-foreground">
      {from && <>From </>}
      <strong className="text-card-title font-bold text-foreground tabular-nums">{price}</strong>
      {" "}<span className="inline-block">{unit === "vehicle per day" ? "per vehicle/day" : `per ${unit}`}</span>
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
}

interface CardFrameProps extends ListingCardProps {
  kind: string;
  unit: PriceUnit;
  details: ReactNode;
  layout?: "stacked" | "row";
  ratio: string;
  fit?: "cover" | "contain";
  compact?: boolean;
}

function CardFrame({
  title, href, location, media, price, rating, action, kind, unit, details,
  layout = "stacked", ratio, fit, compact,
}: CardFrameProps) {
  return (
    <article
      data-slot="listing-card"
      className={cn(
        "control-transition relative isolate grid min-w-0 overflow-hidden border bg-card text-card-foreground hover:border-input focus-within:border-ring",
        compact ? "rounded-(--attractions-card-radius) sm:min-h-(--attractions-card-height)" : "rounded-xl",
        layout === "row" ? "sm:grid-cols-[13.75rem_minmax(0,1fr)] lg:grid-cols-[15rem_minmax(0,1fr)]" : "grid-rows-[auto_1fr]",
      )}
    >
      <div className="flex items-center bg-muted">
        <div data-slot="listing-media" className={cn("relative w-full", ratio)}>
          <CardImage media={media} fit={fit} sizes={compact ? "(min-width: 640px) 216px, 163px"
            : layout === "row" ? "(min-width: 640px) 240px, 100vw" : "(min-width: 1024px) 285px, 80vw"} />
        </div>
      </div>
      <div data-slot="listing-body" className={cn("flex min-w-0 flex-col",
        compact ? "gap-1 px-3 pt-2 pb-3" : "gap-2 p-3 lg:p-4")}>
        {!compact && <p className="text-meta font-medium text-muted-foreground">{kind}</p>}
        <h3 className={compact ? "text-(length:--attractions-card-title-size) leading-(--attractions-card-title-leading) font-semibold" : "text-card-title font-title"}>
          <Link href={href} className="line-clamp-2 wrap-anywhere after:absolute after:inset-0 after:z-10 focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring">
            {title}
          </Link>
        </h3>
        {compact ? (
          <p className="text-meta text-muted-foreground">{kind} <span aria-hidden>·</span> {location}</p>
        ) : (
          <p className="flex items-start gap-1.5 text-meta text-muted-foreground">
            <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden /> <span>{location}</span>
          </p>
        )}
        {details}
        {rating && <RatingDisplay {...rating} />}
        <div className={cn("mt-auto pt-1", layout === "row" && "sm:self-end")}>
          <PriceDisplay {...price} unit={unit} />
        </div>
      </div>
      {action && <div className="absolute top-2 right-2 z-[11]">{action}</div>}
    </article>
  );
}

interface ExperienceCardProps extends ListingCardProps {
  duration: string;
  experienceType?: string;
}

export function ExperienceCard({ duration, experienceType = "Experience", ...props }: ExperienceCardProps) {
  return (
    <CardFrame {...props} kind={experienceType} unit="guest" ratio="aspect-activity" details={
      <p className="flex items-center gap-1.5 text-meta text-muted-foreground">
        <Clock className="size-3.5 shrink-0" aria-hidden /> {duration}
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

interface HotelCardProps extends ListingCardProps {
  roomType: string;
  occupancy: string;
  layout?: "row" | "stacked";
}

export function HotelCard({ roomType, occupancy, layout = "row", ...props }: HotelCardProps) {
  return (
    <CardFrame {...props} kind="Stay" unit="night" layout={layout} ratio="aspect-stay"
      details={<p className="text-label text-muted-foreground">{roomType} · {occupancy}</p>} />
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
