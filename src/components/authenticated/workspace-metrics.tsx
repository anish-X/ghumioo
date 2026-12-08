import { ArrowUpRight } from "lucide-react";
import { PrivateLink } from "./private-link";

type Metric = { title: string; total: number | string; detail: string; href: string };

export function WorkspaceMetrics({ label, metrics }: { label: string; metrics: Metric[] }) {
  return <section aria-label={label} className="overflow-hidden rounded-xl border bg-border">
    <ul className="grid grid-cols-2 gap-px xl:auto-cols-fr xl:grid-flow-col xl:grid-cols-none">
      {metrics.map(({ title, total, detail, href }) => <li key={title} className="min-w-0 bg-card last:odd:col-span-2 xl:last:odd:col-span-1">
        <PrivateLink href={href} className="focus-ring -outline-offset-2 flex h-full min-w-0 items-start justify-between gap-2 p-3.5 hover:bg-muted/70 sm:p-4">
          <span className="min-w-0">
            <span className="block wrap-anywhere text-label font-semibold">{title}</span>
            <span className="mt-1 block text-2xl font-bold tabular-nums">{total}</span>
            <span className="mt-1 block text-xs text-muted-foreground">{detail}</span>
          </span>
          <ArrowUpRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        </PrivateLink>
      </li>)}
    </ul>
  </section>;
}
