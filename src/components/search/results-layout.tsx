import type { ComponentProps, ReactNode } from "react";
import { Breadcrumb, Container, ResponsiveGrid } from "@/components/layout/layout";
import { cn } from "@/lib/utils";

const resultsWidth = "[--container-page:var(--attractions-content-width)] max-sm:[--page-gutter:1.25rem]";

export function ResultsPage({ title, category, disclosure, search, supplierListings, children, page = "category-results" }: {
  title: string;
  category: { name: string; route: string };
  disclosure: string;
  search: ReactNode;
  supplierListings?: ReactNode;
  children: ReactNode;
  page?: string;
}) {
  return (
    <div data-page={page} data-results-page className="bg-muted">
      <section aria-labelledby="results-heading" className="border-b bg-background">
        <Container className={cn(resultsWidth, "space-y-2 py-3 sm:space-y-2.5 sm:pb-5")}>
          <div className="hidden sm:block">
            <Breadcrumb items={[{ label: "Home", href: "/" }, { label: category.name, href: category.route }]} current="Search results" compact />
          </div>
          <h1 id="results-heading" className="wrap-anywhere text-2xl leading-tight font-semibold sm:text-[2rem]">{title}</h1>
          {search}
          <p className="text-meta text-muted-foreground">{disclosure}</p>
        </Container>
      </section>
      <Container className={cn(resultsWidth, "space-y-4 pt-3 pb-8 sm:space-y-5 sm:pt-4")}>
        {supplierListings}
        {supplierListings && <h2 className="text-card-title font-semibold">Sample listings</h2>}
        {children}
      </Container>
    </div>
  );
}

export function ResultsGrid({ className, ...props }: ComponentProps<typeof ResponsiveGrid>) {
  return <ResponsiveGrid variant="results" className={cn("gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3", className)} {...props} />;
}
