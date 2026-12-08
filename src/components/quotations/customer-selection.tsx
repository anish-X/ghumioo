import { MutationForm } from "@/components/accounts/mutation-form";
import { opportunityCategoryName } from "@/components/opportunities/details";
import { quotationMoney } from "@/features/quotations/contract";
import type { CustomerQuotation, CustomerQuotationLine, CustomerSelectionSummary } from "@/features/quotations/customer-comparison";
import { saveCustomerSelection } from "@/server/quotations/customer-actions";

const selectionNotice = {
  none: "",
  selected: "",
  revised: "A revised offer is available for your saved preference. Review the current offer and choose it again to include it in your estimate.",
  expired: "Your saved offer expired. Choose a current offer when one is available.",
  unavailable: "Your previous selection is no longer available. Choose a current offer to update your estimate.",
};

export function SelectionControl({ requestId, revision, category, selection, quotation }: {
  requestId: string; revision: number; category: CustomerQuotationLine["category"];
  selection: CustomerQuotationLine["selection"]; quotation?: CustomerQuotation;
}) {
  const selected = quotation && selection.offer?.id === quotation.id && selection.offer.version === quotation.version;
  const offer = quotation && !selected ? { id: quotation.id, version: quotation.version } : null;
  const label = !offer ? "Remove from shortlist" : selection.status === "selected" ? "Shortlist this offer" : "Shortlist offer";
  return <MutationForm action={saveCustomerSelection.bind(null, { requestId, revision, category, change: selection.change, offer })}
    label={label} accessibleLabel={`${label}${quotation ? ` · ${quotation.label}` : ""} for ${opportunityCategoryName(category)}`} />;
}

export function SelectionNotice({ requestId, revision, line }: { requestId: string; revision: number; line: CustomerQuotationLine }) {
  const notice = selectionNotice[line.selection.status];
  if (!notice) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted px-4 py-3">
      <p className="text-label">{notice}</p>
      <SelectionControl requestId={requestId} revision={revision} category={line.category} selection={line.selection} />
    </div>
  );
}

export function SelectionSummary({ summary, compact = false }: { summary: CustomerSelectionSummary; compact?: boolean }) {
  const { budgetMinor, totalMinor, selected, remaining, needsReview } = summary;
  if (!selected.length && !needsReview) {
    if (compact) return null;
    return <section aria-labelledby="selection-summary" className="border-y py-3">
      <h2 id="selection-summary" className="text-label font-semibold">Your shortlist</h2>
      <p className="text-label text-muted-foreground">Save offers privately to compare their estimated total.</p>
    </section>;
  }
  const difference = budgetMinor === null ? null : budgetMinor - totalMinor;
  return (
    <section className="space-y-4 rounded-xl bg-muted p-4 sm:p-5" aria-labelledby="selection-summary">
      <header className="space-y-1">
        <h2 id="selection-summary" className="text-card-title font-title">Your shortlist</h2>
        <p className="text-label text-muted-foreground">Saved privately for comparison. Review the exact terms before accepting an offer.</p>
      </header>
      <dl className="grid gap-x-5 gap-y-3 text-label min-[400px]:grid-cols-2 lg:grid-cols-3">
        <div>
          <dt className="text-muted-foreground">Estimated shortlist total</dt>
          <dd className="wrap-anywhere text-card-title font-title tabular-nums">{quotationMoney(totalMinor)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Requested budget</dt>
          <dd className="wrap-anywhere font-semibold tabular-nums">{budgetMinor === null ? "No budget stated" : quotationMoney(budgetMinor)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Budget difference</dt>
          <dd className="wrap-anywhere font-semibold tabular-nums">
            {difference === null || !selected.length ? "—" : difference === 0 ? "Matches requested budget" :
              `${quotationMoney(Math.abs(difference))} ${difference > 0 ? "under budget" : "over budget"}`}
          </dd>
        </div>
      </dl>
      {selected.length > 0 && <ul className="space-y-1.5 text-label" role="list">
        {selected.map(({ category, offer }) => <li key={category} className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span><strong>{opportunityCategoryName(category)}</strong> · {offer.label}{offer.offer.availability.mode === "conditional" ? " · Needs availability reconfirmation" : ""}</span>
          {!compact && <span className="tabular-nums">{quotationMoney(offer.price.totalMinor)}</span>}
        </li>)}
      </ul>}
      {remaining.length > 0 && <p className="text-label">
        <strong>Services to shortlist</strong> · {remaining.map(opportunityCategoryName).join(", ")}
      </p>}
      {needsReview > 0 && <p className="text-label">{needsReview === 1 ? "One previous selection needs" : `${needsReview} previous selections need`} review.</p>}
    </section>
  );
}
