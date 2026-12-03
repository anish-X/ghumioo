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
}

export function SectionHeading({ id, title, description, action }: SectionHeadingProps) {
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

export function Breadcrumb({ items, current }: { items: readonly BreadcrumbItem[]; current: string }) {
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
        <li aria-current="page" className="font-medium text-foreground">{current}</li>
      </ol>
    </nav>
  );
}
