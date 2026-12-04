import type { ReactNode } from "react";
import { ImageOff, SearchX, TriangleAlert } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export function ImageFallback({ label = "Image unavailable", compact }: { label?: string; compact?: boolean }) {
  return (
    <div className={cn("flex size-full flex-col items-center justify-center bg-muted text-center text-muted-foreground", compact ? "px-1 text-xs leading-tight" : "gap-2 p-3 text-meta")}>
      <ImageOff className={compact ? "size-4" : "size-6"} aria-hidden />
      <span>{label}</span>
    </div>
  );
}

interface StateProps {
  title: string;
  description: string;
  action?: ReactNode;
  heading?: "h2" | "h3";
}

function StateMessage({ title, description, action, heading: Heading = "h3", error = false }: StateProps & { error?: boolean }) {
  const Icon = error ? TriangleAlert : SearchX;
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 rounded-xl border bg-background px-5 py-8 text-center">
      <div className={cn("rounded-pill p-3", error ? "bg-destructive-surface text-destructive" : "bg-muted text-muted-foreground")}>
        <Icon className="size-5" aria-hidden />
      </div>
      <div className="space-y-1" role={error ? "alert" : "status"}>
        <Heading className="text-card-title font-title">{title}</Heading>
        <p className="max-w-sm text-label text-muted-foreground">{description}</p>
      </div>
      {action}
    </div>
  );
}

export function EmptyState(props: StateProps) {
  return <StateMessage {...props} />;
}

export function ErrorState(props: StateProps) {
  return <StateMessage {...props} error />;
}

export function CardSkeleton({ label = "Loading listing" }: { label?: string }) {
  return (
    <div role="status" className="overflow-hidden rounded-xl border bg-card">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true">
        <Skeleton className="aspect-activity rounded-none" />
        <div className="space-y-3 p-4">
          <Skeleton className="h-3 w-1/2" />
          <Skeleton className="h-5 w-5/6" />
          <Skeleton className="h-4 w-2/5" />
        </div>
      </div>
    </div>
  );
}

export function SearchSkeleton() {
  return (
    <div role="status" className="w-full max-w-(--container-search) rounded-xl border p-3">
      <span className="sr-only">Loading search controls</span>
      <div aria-hidden="true" className="grid gap-2 sm:grid-cols-[2fr_1fr]">
        <Skeleton className="h-search" />
        <Skeleton className="h-search" />
      </div>
    </div>
  );
}
