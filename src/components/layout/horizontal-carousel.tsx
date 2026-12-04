"use client";

import { Children, isValidElement, useCallback, useId, useSyncExternalStore, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import useEmblaCarousel from "embla-carousel-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SectionHeading } from "./layout";

interface HorizontalCarouselProps {
  title: string;
  description?: string;
  children: ReactNode;
  size?: "browse" | "compact" | "attraction-discovery" | "homepage-destinations" | "homepage-products" | "discovery-products" | "discovery-places";
  action?: ReactNode;
}

const trackSizes = {
  browse: "basis-[78%] sm:basis-[calc((100%-2.5rem)/3)] lg:basis-[calc((100%-3.75rem)/4)]",
  compact: "basis-[58%] sm:basis-54",
  "attraction-discovery": "basis-(--attractions-card-touch-width) sm:basis-(--attractions-card-width)",
  "homepage-destinations": "basis-[8.5rem] sm:basis-[calc((100%-2.625rem)/4)] lg:basis-[16.25%]",
  "discovery-products": "basis-[53%] sm:basis-[calc((100%-1.75rem)/3)] lg:basis-[calc((100%-2.625rem)/4)]",
  "discovery-places": "basis-35 sm:basis-44",
  "homepage-products": "basis-48 sm:basis-[calc((100%-1.75rem)/3)] lg:basis-[calc((100%-2.625rem)/4)]",
};

export function HorizontalCarousel({
  title, description, children, size = "browse", action,
}: HorizontalCarouselProps) {
  const titleId = useId();
  const trackId = useId();
  const [ref, api] = useEmblaCarousel({
    align: "start",
    slidesToScroll: "auto",
    breakpoints: { "(prefers-reduced-motion: reduce)": { duration: 0 } },
  });

  const subscribe = useCallback((notify: () => void) => {
    api?.on("select", notify).on("reInit", notify);
    return () => { api?.off("select", notify).off("reInit", notify); };
  }, [api]);
  const controls = useSyncExternalStore(
    subscribe,
    () => Number(api?.canScrollPrev() ?? false) + 2 * Number(api?.canScrollNext() ?? false),
    () => 0,
  );
  const homepage = size === "homepage-destinations" || size === "homepage-products";
  const catalogue = size === "discovery-products" || size === "discovery-places";
  const discovery = homepage || catalogue || size === "attraction-discovery";
  const showControls = controls !== 0 || !discovery;

  return (
    <section aria-labelledby={titleId} aria-roledescription="carousel" className={discovery ? "space-y-2 sm:space-y-3" : "space-y-4"}>
      <SectionHeading
        id={titleId}
        title={title}
        description={description}
        compact={discovery}
        action={
          <div className={cn("flex items-center gap-2", !discovery && action && "flex-wrap")}>
            {action}
            {showControls && (
              <div className={cn("flex gap-2", discovery && "hidden sm:flex")}>
                <Button type="button" variant="outline" size="icon-sm" aria-label={`Previous in ${title}`}
                  className={cn(discovery && "rounded-full")}
                  aria-controls={trackId} disabled={(controls & 1) === 0} onClick={() => api?.scrollPrev()}>
                  <ChevronLeft aria-hidden />
                </Button>
                <Button type="button" variant="outline" size="icon-sm" aria-label={`Next in ${title}`}
                  className={cn(discovery && "rounded-full")}
                  aria-controls={trackId} disabled={(controls & 2) === 0} onClick={() => api?.scrollNext()}>
                  <ChevronRight aria-hidden />
                </Button>
              </div>
            )}
          </div>
        }
      />
      <div ref={ref} className="-mx-1 overflow-hidden">
        <ul id={trackId} className={cn("flex touch-pan-y touch-pinch-zoom p-1",
          size === "attraction-discovery" ? "gap-3 sm:gap-(--attractions-rail-gap)"
            : homepage || catalogue ? "gap-3 sm:gap-3.5" : "gap-5")}>
          {Children.toArray(children).map((child, index) => (
            <li key={isValidElement(child) ? child.key : index} className={cn(
              "min-w-0 shrink-0 grow-0 [&>article]:h-full",
              trackSizes[size],
            )}>
              {child}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
