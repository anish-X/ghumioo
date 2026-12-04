import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { PriceDisplay, type PriceDisplayProps } from "@/components/marketplace/listing-cards";
import { cn } from "@/lib/utils";

export function PackageOffer({ name, nameId, terms, price, control, details, selected }: {
  name: string;
  nameId?: string;
  terms?: string;
  price: PriceDisplayProps;
  control?: ReactNode;
  details: ReactNode;
  selected?: boolean;
}) {
  return (
    <div data-slot="package-offer" data-selected={selected}
      className={cn("rounded-lg border bg-card px-3 py-3 sm:px-4", selected && "border-selected-border")}>
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
        <div className="min-w-0 flex-1 basis-44">
          <h3 id={nameId} className="text-card-title font-semibold wrap-anywhere">{name}</h3>
          {terms && <p className="mt-1 text-meta text-muted-foreground">{terms}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <PriceDisplay {...price} />
          {control}
        </div>
      </div>
      {details && (
        <details className="group/details mt-2 border-t">
          <summary className="focus-ring flex min-h-touch w-fit cursor-pointer list-none items-center gap-1 rounded-sm text-label font-medium text-link [&::-webkit-details-marker]:hidden">
            Package details <ChevronDown aria-hidden className="size-4 group-open/details:rotate-180" />
          </summary>
          <div className="pb-2 text-label text-subtle-foreground">{details}</div>
        </details>
      )}
    </div>
  );
}
