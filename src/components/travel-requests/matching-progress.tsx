import { OpportunityTime, opportunityCategoryName } from "@/components/opportunities/details";
import { supportsConsumerQuotation } from "@/config/category-capabilities";
import { choiceStatuses, type ChosenOffer } from "@/features/quotations/acceptance";
import { quotationMoney } from "@/features/quotations/contract";
import type { CustomerQuotationLine } from "@/features/quotations/customer-comparison";
import { placeLabel, type ServiceDraft } from "@/features/travel-requests/draft";
import type { readMatchProgress } from "@/server/geographic-matching/workspaces";

type Progress = Awaited<ReturnType<typeof readMatchProgress>>[number];

function statusLabel(row: Progress | undefined, count: number, hadPublishedOffer: boolean) {
  if (count) return "Offers received";
  if (!row) return "Request submitted";
  if (row.status === "location_required") return "Location clarification required";
  if (row.status === "suppressed") return "Sharing closed";
  if (hadPublishedOffer || row.status === "expired" || (row.status === "matched" && !row.liveGrant)) return "Offers expired or unavailable";
  if (row.status === "no_match") return "No eligible providers found";
  if (row.status === "failed") return "Matching needs review";
  if (row.status === "shadow_complete") return "Coverage checked in the demo";
  if (row.hasNotices) return "Suppliers notified · awaiting offers";
  if (row.status === "matched") return "Awaiting offers";
  return "Finding travel providers";
}

export function MatchingProgress({ rows, lines, services, choices, path, cancelled }: {
  rows: Progress[]; lines?: CustomerQuotationLine[]; services: ServiceDraft[]; choices?: ChosenOffer[]; path: string; cancelled: boolean;
}) {
  return <section className="space-y-3 rounded-xl border bg-card p-4" aria-labelledby="geographic-progress">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="geographic-progress" className="text-section-title font-title">Matching by service</h2>
      {!cancelled && <a href={path} className="focus-ring inline-flex min-h-11 items-center text-label font-semibold text-link">Refresh progress</a>}
    </div>
    <ul className="grid gap-2 sm:grid-cols-2">{services.map(service => {
      const row = rows.find(item => item.category === service.category);
      const line = lines?.find(item => item.category === service.category);
      const choice = choices?.find(item => item.category === service.category && !item.historical);
      const count = line?.quotations.length ?? 0;
      const lowest = count ? Math.min(...line!.quotations.map(offer => offer.price.totalMinor)) : undefined;
      const updated = line?.quotations.flatMap(offer => offer.publishedAt ? [offer.publishedAt] : []).sort((a,b) => +b - +a)[0];
      const location = row?.locality ?? (service.matchingLocation && placeLabel(service.matchingLocation));
      const status = cancelled ? "Cancelled request" : supportsConsumerQuotation(service.category) ? statusLabel(row,count,line?.hadPublishedOffer ?? false) : "Historical service · sharing closed";
      return <li key={service.category} className="min-w-0 space-y-1 rounded-lg border p-3 text-label">
        <h3 className="text-card-title font-title">{opportunityCategoryName(service.category)}</h3>
        {location && <p className="text-muted-foreground">{row?.locality ? "Matched around " : ""}{location}</p>}
        <p className="font-semibold">{status}</p>
        {choice && <p>{choiceStatuses[choice.status]}</p>}
        {line?.selection.status === "selected" && <p>Shortlisted</p>}
        {count > 0 && <p>{count} current {count === 1 ? "offer" : "offers"} · Lowest total {quotationMoney(lowest!)}</p>}
        {line?.selection.status === "revised" && <p>Offer updated</p>}
        {line && ["expired","unavailable"].includes(line.selection.status) && <p>Shortlisted offer expired or unavailable</p>}
        {updated && <p className="text-muted-foreground">Latest offer <OpportunityTime date={updated} /></p>}
        {row?.status === "location_required" && <a href="#request-revision" className="focus-ring inline-flex min-h-11 items-center font-semibold text-link">Update service location</a>}
      </li>;
    })}</ul>
  </section>;
}
