"use client";

import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supportsConsumerQuotation } from "@/config/category-capabilities";
import { categories } from "@/config/categories";
import { budgetToMinor, formatRequestBudget, maxBudgetMinor, maxDuration, maxTravellers, newRequestPath, planningDestinations, type PublicPlan } from "@/features/travel-requests/planning";

export function PublicPlanForm({ plan, earliestDate }: { plan: PublicPlan; earliestDate: string }) {
  const [budget, setBudget] = useState(plan.budget ?? "");
  const [flexible, setFlexible] = useState(!plan.fromDate);
  const total = budgetToMinor(budget);

  return (
    <form id="plan" action={newRequestPath} method="get" className="scroll-mt-6 space-y-3 rounded-2xl bg-background p-4 text-foreground sm:p-6">
      <h2 className="text-section-title font-title">Plan your trip</h2>
      <input type="hidden" name="plan" value="1" />
      <label className="block space-y-1 text-label font-semibold">
        <span>Destination</span>
        <select name="destination" defaultValue={plan.destination ?? ""} className="form-control h-control w-full" required>
          <option value="">Choose a destination</option>
          {planningDestinations.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      <div className="grid min-w-0 gap-x-3 gap-y-2 min-[360px]:grid-cols-2">
        <div className="min-w-0 space-y-1 min-[360px]:col-span-2 min-[360px]:grid min-[360px]:grid-cols-2 min-[360px]:items-end min-[360px]:gap-x-3">
          <label className="block min-w-0 space-y-1 text-label font-semibold">
            <span>Departure date</span>
            <Input name="fromDate" type="date" min={earliestDate} defaultValue={plan.fromDate} disabled={flexible} required={!flexible} />
          </label>
          <label className="flex min-h-touch items-center gap-2 text-label">
            <input type="checkbox" checked={flexible} onChange={(event) => setFlexible(event.currentTarget.checked)} className="size-4 accent-primary" />
            My dates are flexible
          </label>
        </div>
        <label className="block min-w-0 space-y-1 text-label font-semibold">
          <span>Travellers</span>
          <Input name="passengers" type="number" min={1} max={maxTravellers} defaultValue={plan.passengers ?? 2} required />
        </label>
        <label className="block min-w-0 space-y-1 text-label font-semibold">
          <span>Duration (days)</span>
          <Input name="duration" type="number" min={1} max={maxDuration} defaultValue={plan.duration ?? 3} required />
        </label>
        <label className="block min-w-0 space-y-1 text-label font-semibold min-[360px]:col-span-2">
          <span>Primary service</span>
          <select name="service" defaultValue={plan.service ?? ""} className="form-control h-control w-full">
            <option value="">Decide later</option>
            {categories.filter(({id}) => supportsConsumerQuotation(id)).map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
      </div>
      <div className="space-y-1 rounded-xl bg-[#f2f6ff] p-3 text-label">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <label htmlFor="plan-budget" className="font-semibold">Estimated total budget (NPR)</label>
          <span className="break-words text-card-title font-bold tabular-nums text-link">{total ? formatRequestBudget(total) : "Optional"}</span>
        </div>
        <div className="grid items-center gap-2 sm:grid-cols-[minmax(0,1fr)_9rem] sm:gap-4">
          <input type="range" className="focus-ring h-11 w-full accent-primary" min={0} max={250000} step={1000}
            aria-label="Budget slider in NPR" value={Math.min(250000, Number(budget) || 0)}
            onChange={(event) => setBudget(event.currentTarget.value === "0" ? "" : event.currentTarget.value)} />
          <Input id="plan-budget" name="budget" type="number" inputMode="decimal" min={1} max={maxBudgetMinor / 100}
            step="0.01" value={budget} onChange={(event) => setBudget(event.currentTarget.value)} placeholder="Optional" />
        </div>
        <p className="text-muted-foreground">Enter a higher amount directly if you need to.</p>
      </div>
      <Button type="submit" className="min-h-touch w-full">Continue planning <ArrowRight aria-hidden /></Button>
    </form>
  );
}
