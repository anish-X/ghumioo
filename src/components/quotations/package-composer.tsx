"use client";

import { useActionState, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { validityOptions } from "@/features/quotations/contract";
import type { PackageDraft } from "@/features/quotations/package";
import { editPackageDraft } from "@/server/quotations/package-actions";

const subscribeToHydration = () => () => {};

export function PackageComposer({ organizationId, opportunityId, editVersion, initial, services }: {
  organizationId: string; opportunityId: string; editVersion: number; initial: PackageDraft;
  services: { label: string; flexible: boolean }[];
}) {
  const [draft,setDraft] = useState(initial);
  const [state,submit,pending] = useActionState(editPackageDraft.bind(null,organizationId,opportunityId,editVersion),{ message:"" });
  const hydrated = useSyncExternalStore(subscribeToHydration,() => true,() => false);
  const error = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (state.error) error.current?.focus(); },[state]);
  const itemized = draft.priceMode === "itemized";
  function updateLine(index: number, edit: Partial<PackageDraft["services"][number]>) {
    setDraft(current => ({
      ...current,services:current.services.map((line,position) => position === index ? { ...line,...edit } : line),
    }));
  }
  return <form action={submit} aria-busy={pending} className="space-y-3">
    <input type="hidden" name="draft" value={JSON.stringify(draft)} />
    <fieldset disabled={!hydrated || pending} className="min-w-0 space-y-4">
      <legend className="sr-only">Edit complete package quotation</legend>
      {state.error && <p ref={error} tabIndex={-1} role="alert" className="focus-ring rounded-md border border-destructive/30 p-3 text-label text-destructive">{state.message}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1.5 text-label font-semibold">
          Complete package total (NPR)
          <Input value={draft.total} inputMode="decimal" maxLength={16}
            onChange={event => setDraft({ ...draft,total:event.target.value })} className="min-h-11" />
        </label>
        <label className="grid gap-1.5 text-label font-semibold">
          Offer validity
          <select value={draft.validityHours} className="form-control min-h-11"
            onChange={event => setDraft({ ...draft,validityHours:event.target.value as PackageDraft["validityHours"] })}>
            {validityOptions.map(hours => <option value={hours} key={hours}>{hours} hours</option>)}
          </select>
        </label>
      </div>
      <p className="text-label text-muted-foreground">The offer may close sooner if the opportunity or an included service closes.</p>
      <label className="flex min-h-11 items-center gap-2 text-label font-medium">
        <input type="checkbox" checked={itemized} className="size-4 accent-primary"
          onChange={event => setDraft({ ...draft,priceMode:event.target.checked ? "itemized" : "total" })} />
        Add a price breakdown for every service
      </label>
      {itemized && <p className="text-label text-muted-foreground">Enter zero where applicable. The amounts must add up to the package total.</p>}
      <div className="divide-y rounded-lg border px-3">
        {draft.services.map((line,index) => {
          const { label,flexible } = services[index]!;
          return <fieldset key={line.lineId} className="min-w-0 py-3">
            <legend className="sr-only">{label}</legend>
            <p className="mb-2 text-label font-semibold" aria-hidden>{label}</p>
            <div className={itemized ? "grid gap-3 sm:grid-cols-2" : "grid gap-3"}>
              <label className="grid gap-1 text-label">
                Availability <span className="sr-only">for {label}</span>
                <select className="form-control min-h-11 min-w-0" value={line.availability}
                  onChange={event => updateLine(index,{ availability:event.target.value as typeof line.availability })}>
                  <option value="">Choose availability</option>
                  {!flexible && <option value="confirmed">Confirmed for requested dates</option>}
                  <option value="conditional">Requires reconfirmation</option>
                </select>
              </label>
              {itemized && <label className="grid gap-1 text-label">
                Allocated amount (NPR) <span className="sr-only">for {label}</span>
                <Input value={line.allocation} inputMode="decimal" maxLength={16} className="min-h-11"
                  onChange={event => updateLine(index,{ allocation:event.target.value })} />
              </label>}
            </div>
          </fieldset>;
        })}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="intent" value="review" className="min-h-touch">{pending ? "Saving…" : "Review quotation"}</Button>
        <Button type="submit" name="intent" value="save" variant="outline" className="min-h-touch">Save draft</Button>
      </div>
    </fieldset>
  </form>;
}
