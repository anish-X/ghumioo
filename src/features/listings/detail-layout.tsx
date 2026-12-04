import type { ReactNode } from "react";
import { HorizontalCarousel } from "@/components/layout/horizontal-carousel";
import { Section, SectionHeading } from "@/components/layout/layout";

export function DetailLayout({ children, summary }: { children: ReactNode; summary: ReactNode }) {
  return (
    <div className="grid items-start gap-x-8 lg:grid-cols-[minmax(0,1fr)_var(--container-booking-rail)]">
      <div className="min-w-0 space-y-5 sm:space-y-6">{children}</div>
      {summary}
    </div>
  );
}

export function RelatedProducts({ id = "related", title, children }: { id?: string; title: string; children: ReactNode }) {
  return (
    <section id={id} tabIndex={-1} className="scroll-mt-16 border-t pt-5">
      <HorizontalCarousel title={title} size="discovery-products">{children}</HorizontalCarousel>
    </section>
  );
}

export function DetailOverview({ children, title = "Overview" }: { children: ReactNode; title?: string }) {
  return (
    <Section id="overview" tabIndex={-1} aria-labelledby="detail-overview-title" className="scroll-mt-16 space-y-2 sm:space-y-2">
      <SectionHeading id="detail-overview-title" title={title} />
      {children}
    </Section>
  );
}
