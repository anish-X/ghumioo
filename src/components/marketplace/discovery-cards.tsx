import type { ComponentProps, ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { destinationHref, destinationOption, type DestinationId } from "@/config/destinations";
import { cn } from "@/lib/utils";
import { CardImage, type CardMedia } from "./card-image";

interface LinkCardProps {
  href: string;
  title: string;
  description?: string;
}

export function DestinationCard({ href, title, description, media, compact, homepage, landscape }: LinkCardProps & {
  media?: CardMedia; compact?: boolean; homepage?: boolean; landscape?: boolean;
}) {
  return (
    <article className={cn("relative isolate overflow-hidden border bg-foreground",
      landscape ? "aspect-[3/2] rounded-lg border-0 bg-muted"
        : homepage ? "aspect-[3/4] rounded-lg border-0"
        : compact ? "w-full rounded-(--attractions-card-radius)" : "aspect-destination rounded-xl")}>
      <Link href={href} className="absolute inset-0 after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-white">
        <CardImage media={media} sizes={landscape ? "(min-width: 640px) 176px, 140px" : homepage ? "(min-width: 640px) 180px, 140px" : "(min-width: 640px) 216px, 60vw"} />
        <div className={cn("absolute inset-x-0 bottom-0 bg-linear-to-t from-black/85 via-black/70 to-transparent text-white",
          landscape ? "px-2.5 pt-6 pb-2" : homepage ? "px-3 pt-8 pb-3" : "px-4 pt-10 pb-4")}>
          <h3 className={cn("font-title", landscape ? "text-label leading-tight wrap-anywhere" : "text-card-title", homepage && "leading-tight")}>{title}</h3>
          {description && <p className={landscape || homepage ? "text-meta leading-tight text-white" : "mt-1 text-meta text-white/90"}>{description}</p>}
        </div>
      </Link>
    </article>
  );
}

export function PlaceCard({ id, description, media, compact, homepage, landscape }: {
  id: DestinationId; description?: string; media: CardMedia; compact?: boolean; homepage?: boolean; landscape?: boolean;
}) {
  const { label, region } = destinationOption(id);
  return <DestinationCard href={destinationHref(id)} title={label} description={description ?? region} media={media} compact={compact} homepage={homepage} landscape={landscape} />;
}

type CategoryCardProps = {
  title: string;
  icon: ReactNode;
  className?: string;
  variant?: "attraction-subtype" | "homepage";
} & ({ href: string } | (Omit<ComponentProps<"button">, "title" | "children"> & { href?: never }));

export function CategoryCard({ title, icon, className, variant, ...props }: CategoryCardProps) {
  const subtype = variant === "attraction-subtype";
  const homepage = variant === "homepage";
  const classes = cn(
    "control-transition focus-ring flex min-w-0 flex-col items-center justify-center rounded-lg bg-card text-center hover:bg-accent",
    homepage ? "min-h-[4.25rem] gap-1 px-1 py-2 hover:bg-selected sm:min-h-[5.25rem] sm:gap-1.5 sm:bg-muted/55"
      : subtype ? "min-h-20 gap-1.5 bg-muted/65 px-0.5 py-2.5 hover:bg-selected sm:min-h-(--attractions-subtype-height) sm:gap-2.5 sm:p-3"
      : "min-h-24 gap-2 border px-2 py-3 hover:border-input lg:min-h-[7.5rem]",
    className,
  );
  const content = (
    <>
      <span className={cn("shrink-0 text-primary", homepage ? "[&>svg]:size-7 sm:[&>svg]:size-8"
        : subtype ? "[&>svg]:size-(--attractions-subtype-icon)" : "[&>svg]:size-6")} aria-hidden>{icon}</span>
      <span className={cn("text-meta wrap-anywhere", !homepage && "sm:text-label",
        homepage ? "leading-4 font-medium" : subtype ? "leading-4 font-medium sm:leading-[1.3125rem]" : "font-semibold")}>{title}</span>
    </>
  );

  if (props.href !== undefined) return <Link href={props.href} className={classes}>{content}</Link>;

  return <button type="button" className={classes} {...props}>{content}</button>;
}

interface PromotionProps extends LinkCardProps {
  actionLabel: string;
}

export function OfferBanner({ title, description, href, actionLabel, tone = "warm", className }: PromotionProps & { tone?: "warm" | "neutral"; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4 sm:p-6", tone === "warm" ? "bg-secondary" : "bg-muted", className)}>
      <div className="space-y-1">
        <h3 className="text-card-title font-title">{title}</h3>
        {description && <p className="text-label text-muted-foreground">{description}</p>}
      </div>
      <Link href={href} className="control-transition focus-ring inline-flex min-h-touch items-center gap-2 rounded-lg border border-input bg-background px-4 text-label font-semibold hover:bg-accent">
        {actionLabel} <ArrowRight className="size-4" aria-hidden />
      </Link>
    </div>
  );
}

export function PromotionalCard({ title, description, href, actionLabel, media }: PromotionProps & { media?: CardMedia }) {
  return (
    <article className="relative isolate overflow-hidden rounded-xl border bg-card">
      <div className="relative aspect-gallery bg-muted">
        <CardImage media={media} sizes="(min-width: 1024px) 390px, (min-width: 640px) 50vw, 100vw" />
      </div>
      <div className="space-y-2 p-4">
        <h3 className="text-card-title font-title">{title}</h3>
        {description && <p className="text-label text-muted-foreground">{description}</p>}
        <Link href={href} className="inline-flex min-h-touch items-center gap-2 rounded-sm text-label font-semibold text-link hover:underline">
          {actionLabel} <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>
    </article>
  );
}

interface TrustIndicatorProps {
  label: string;
  description?: string;
  icon: ReactNode;
  tone?: "neutral" | "positive";
}

export function TrustIndicator({ label, description, icon, tone = "neutral" }: TrustIndicatorProps) {
  return (
    <div className="flex items-start gap-3">
      <span aria-hidden className={cn(
        "shrink-0 rounded-md p-2 [&>svg]:size-5",
        tone === "positive" ? "bg-success-surface text-success" : "bg-accent text-link",
      )}>{icon}</span>
      <div className="min-w-0">
        <p className="text-label font-semibold">{label}</p>
        {description && <p className="text-meta text-muted-foreground">{description}</p>}
      </div>
    </div>
  );
}
