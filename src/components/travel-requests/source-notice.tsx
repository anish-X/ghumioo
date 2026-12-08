import { charterServices } from "@/server/listings/charters";

export function SourceNotice({ listingId }: { listingId: string | null }) {
  const source = charterServices.find(({ id }) => id === listingId);
  return (
    <p className="break-words rounded-lg bg-muted p-3 text-label text-muted-foreground">
      Started from Bus Rentals{source ? ` · ${source.title}` : ""}. Any catalogue listing and example fare are planning context. Final routing, availability and prices require supplier confirmation.
    </p>
  );
}
