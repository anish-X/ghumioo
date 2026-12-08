"use client";

import { Button } from "@/components/ui/button";

export default function SupplierWorkspaceError({ retry }: { retry: () => void }) {
  return <section className="space-y-3 rounded-xl border bg-card p-4 sm:p-5">
    <h1 className="text-card-title font-title">Supplier workspace could not load</h1>
    <p role="alert" className="text-label text-muted-foreground">Try again to retrieve the current workspace records.</p>
    <Button type="button" size="sm" className="min-h-touch" onClick={retry}>Try again</Button>
  </section>;
}
