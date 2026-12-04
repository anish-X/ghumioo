import type { ComponentProps, ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";

export function Container({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("page-container", className)} {...props} />;
}

export function Section({ className, ...props }: ComponentProps<"section">) {
  return <section className={cn("space-y-5 sm:space-y-6", className)} {...props} />;
}

interface SectionHeadingProps {
  id?: string;
  title: string;
  description?: string;
  action?: ReactNode;
  compact?: boolean;
}

export function SectionHeading({ id, title, description, action, compact }: SectionHeadingProps) {
  if (compact) {
    return (
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-0.5">
        <h2 id={id} className="text-section font-title max-sm:text-[1.25rem] max-sm:leading-7">{title}</h2>
        {action}
        {description && <p className="col-span-full text-label text-muted-foreground">{description}</p>}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
      <div className="space-y-1">
        <h2 id={id} className="text-section font-title">{title}</h2>
        {description && <p className="text-label text-muted-foreground">{description}</p>}
      </div>
      {action}
    </div>
  );
}

const gridColumns = {
  browse: "grid-cols-2 lg:grid-cols-4",
  results: "grid-cols-1",
  categories: "grid-cols-3 sm:grid-cols-4 lg:grid-cols-7",
};

interface ResponsiveGridProps extends ComponentProps<"div"> {
  variant?: keyof typeof gridColumns;
}

export function ResponsiveGrid({ variant = "browse", className, ...props }: ResponsiveGridProps) {
  return (
    <div className={cn("grid gap-3 sm:gap-5", gridColumns[variant], className)} {...props} />
  );
}

interface BreadcrumbItem {
  label: string;
  href: string;
}

export function Breadcrumb({ items, current, compact }: { items: readonly BreadcrumbItem[]; current: string; compact?: boolean }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex flex-wrap items-center gap-x-2 text-label text-muted-foreground">
        {items.map(({ label, href }) => (
          <li key={href} className="flex items-center gap-2">
            <Link href={href} className="inline-flex min-h-touch items-center rounded-sm hover:text-link hover:underline">
              {label}
            </Link>
            <ChevronRight className="size-3 shrink-0" aria-hidden />
          </li>
        ))}
        <li aria-current="page" className={cn("font-medium text-foreground", compact && "max-sm:sr-only")}>{current}</li>
      </ol>
    </nav>
  );
}
