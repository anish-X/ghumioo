"use client";

import { useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Choice, Field } from "@/components/authenticated/fields";
import { applicationLabels, reviewPath, type ApplicationStatus } from "@/features/supplier-onboarding/application";
import { searchSupplierApplications } from "@/server/supplier-onboarding/actions";
import { nepalDate } from "./application-summary";

type QueueRow = { id: string; businessName: string; status: ApplicationStatus; updatedAt: Date };

export function ReviewQueue({ initial, initialHasNext }: { initial: QueueRow[]; initialHasNext: boolean }) {
  const [page, setPage] = useState({ rows: initial, hasNext: initialHasNext, offset: 0, search: "", status: "" });
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  function load(search: string, status: string, offset: number) {
    setError("");
    startTransition(async () => {
      try {
        const result = await searchSupplierApplications({ search, status, offset });
        if (!result.rows) {
          setError(result.error);
          return;
        }
        setPage({ rows: result.rows, hasNext: result.hasNext, search, status, offset });
      } catch {
        setError("The queue could not be loaded. Try again.");
      }
    });
  }

  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    load(String(data.get("business") ?? ""), String(data.get("status") ?? ""), 0);
  }

  return (
    <div className="space-y-4" aria-busy={pending}>
      <form method="post" onSubmit={filter} className="grid items-end gap-3 rounded-xl border bg-card p-4 sm:grid-cols-[1.4fr_1fr_auto]">
        <Field label="Business name"><Input className="h-11" name="business" type="search" maxLength={100} /></Field>
        <Field label="Filter by status"><Choice name="status">
          <option value="">All submitted applications</option>
          {Object.entries(applicationLabels).filter(([status]) => status !== "draft").map(([status, label]) => <option key={status} value={status}>{label}</option>)}
        </Choice></Field>
        <Button disabled={pending} type="submit"><Search aria-hidden /> {pending ? "Searching…" : "Search applications"}</Button>
      </form>
      {error && <p role="alert" className="text-label text-destructive">{error}</p>}
      <p className="text-label text-muted-foreground" role="status">{page.rows.length
        ? `Showing applications ${page.offset + 1}–${page.offset + page.rows.length}` : "No applications match this search."}</p>
      {!!page.rows.length && <ul className="divide-y rounded-xl border bg-card px-4">
        {page.rows.map(({ id, businessName, status, updatedAt }) => <li key={id} className="grid items-center gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_auto]">
          <div className="min-w-0">
            <h2 className="wrap-anywhere text-card-title font-title">{businessName}</h2>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <span className={`rounded-md px-2 py-1 text-xs font-semibold ${status === "action_required" ? "bg-secondary text-secondary-foreground" : status === "approved" ? "bg-success-surface text-success" : "bg-muted text-muted-foreground"}`}>{applicationLabels[status]}</span>
              <time dateTime={updatedAt.toISOString()} className="text-xs text-muted-foreground">{nepalDate.format(updatedAt)}</time>
            </div>
          </div>
          <Button asChild variant="outline" size="sm" className="justify-self-start"><Link href={`${reviewPath}/${id}`} aria-label={`Open application for ${businessName}`}>Open application</Link></Button>
        </li>)}
      </ul>}
      {(page.offset > 0 || page.hasNext) && <div className="flex flex-wrap gap-3">
        <Button type="button" variant="outline" disabled={pending || page.offset === 0} onClick={() => load(page.search, page.status, page.offset - 25)}>Previous</Button>
        <Button type="button" variant="outline" disabled={pending || !page.hasNext} onClick={() => load(page.search, page.status, page.offset + 25)}>Next</Button>
      </div>}
    </div>
  );
}
