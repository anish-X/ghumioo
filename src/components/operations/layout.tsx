import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export const operationLink = "focus-ring inline-flex min-h-11 items-center rounded text-label font-semibold text-link";

export function OperationsPage({ title, intro, children, back }: {
  title: string; intro?: string; children: ReactNode; back?: ReactNode;
}) {
  return <div className="min-w-0 space-y-5 sm:space-y-6">
    <header className="space-y-2">
      {back}
      <h1 className="wrap-anywhere text-title font-bold tracking-tight">{title}</h1>
      {intro && <p className="max-w-3xl text-body text-muted-foreground">{intro}</p>}
    </header>
    {children}
  </div>;
}

export function OperationsPanel({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("min-w-0 rounded-xl border bg-card p-3.5 sm:p-5", className)}>{children}</div>;
}

const good = new Set(["active", "eligible", "verified", "approved", "granted", "Eligible to match"]);
const attention = new Set(["submitted", "under review", "pending", "action required"]);
const closed = new Set(["closed", "expired", "revoked", "suspended", "withdrawn", "rejected", "cancelled", "ineligible"]);

export function OperationsStatus({ value }: { value: string }) {
  const color = good.has(value) ? "bg-success/10 text-success" : attention.has(value) ? "bg-secondary text-secondary-foreground"
    : closed.has(value) ? "bg-muted text-foreground" : "bg-muted text-muted-foreground";
  return <span className={cn("inline-flex rounded-md px-2 py-0.5 text-xs font-semibold", color)}>{value}</span>;
}

export function OperationsPageLinks({ previous, next, label }: { previous?: string; next?: string; label: string }) {
  if (!previous && !next) return null;
  return <nav aria-label={label} className="flex flex-wrap items-center justify-end gap-3">
    {previous && <a className={operationLink} href={previous}>Previous</a>}
    {next && <a className={operationLink} href={next}>Next</a>}
  </nav>;
}
