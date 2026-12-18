import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { Container, SectionHeading } from "@/components/layout/layout";
import { HorizontalCarousel } from "@/components/layout/horizontal-carousel";
import type { CardMedia } from "./card-image";
import { cn } from "@/lib/utils";

export function DiscoveryHero({ title, description, media, crop, contained }: {
  title: string;
  description: string;
  media: CardMedia;
  crop?: string;
  contained?: boolean;
}) {
  return (
    <section data-slot="discovery-hero" aria-labelledby="discovery-title"
      className={cn("discovery-hero relative isolate overflow-hidden bg-(--brand-navy) text-white", contained && "rounded-xl")}>
      <Image src={media.src} alt="" fill sizes={contained ? "(min-width: 1280px) 1200px, 100vw" : "100vw"}
        preload className={cn("object-cover", crop)} />
      <div className="discovery-hero-shade absolute inset-0" aria-hidden />
      <Container className={cn("relative flex min-h-44 flex-col justify-center gap-1 pt-3 pb-9 sm:min-h-64 sm:gap-2 sm:pb-12",
        contained && "sm:min-h-60 sm:px-8")}>
        <h1 id="discovery-title" className="max-w-[20ch] text-[1.875rem] leading-tight font-title tracking-tight wrap-anywhere sm:text-[2.625rem]">{title}</h1>
        <p className="max-w-[42ch] wrap-anywhere text-label leading-5 text-white sm:text-base sm:leading-6">{description}</p>
      </Container>
    </section>
  );
}

export function DiscoverySearchPanel({ children, contained }: { children: ReactNode; contained?: boolean }) {
  return (
    <div className={cn("relative -mt-6 sm:-mt-8", !contained && "page-container", contained && "mx-3 sm:mx-8")}>
      <div data-slot="discovery-search" className="discovery-search rounded-xl bg-card shadow-sticky">
        {children}
      </div>
    </div>
  );
}

export function DiscoveryShortcuts({ title, id, items, children }: {
  title: string;
  id?: string;
  items: readonly { label: string; href: string; icon?: ReactNode }[];
  children?: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className={children ? "flex flex-wrap items-center gap-x-3 gap-y-1" : "space-y-1.5"}>
      {id && <SectionHeading id={id} title={title} compact />}
      <nav aria-label={title} className="-mx-1 overflow-x-auto px-1 pb-1 sm:overflow-visible">
        <ul className="flex w-max max-w-none gap-2 py-1 sm:w-auto sm:flex-wrap">
          {items.map(({ label, href, icon }) => (
            <li key={href} className="max-w-52 shrink-0">
              <Link href={href} className="focus-ring inline-flex min-h-touch max-w-full items-center gap-1.5 rounded-lg bg-muted px-2.5 py-1 text-label leading-tight font-medium wrap-anywhere hover:bg-selected hover:text-primary sm:gap-2 sm:px-3">
                {icon && <span aria-hidden className="shrink-0 text-primary [&>svg]:size-4">{icon}</span>}
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {children}
    </section>
  );
}

export function DiscoveryProducts({ title, description, href, actionLabel = "Browse all", children }: {
  title: string;
  description?: string;
  href?: string;
  actionLabel?: string;
  children: ReactNode;
}) {
  return (
    <HorizontalCarousel title={title} description={description} size="discovery-products"
      action={href && <Link href={href} className="focus-ring inline-flex min-h-touch items-center rounded-md px-1.5 text-label font-semibold text-primary hover:underline">{actionLabel}</Link>}>
      {children}
    </HorizontalCarousel>
  );
}
