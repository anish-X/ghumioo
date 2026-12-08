"use client";

import { Button } from "@/components/ui/button";
import { OperationsPage, OperationsPanel } from "@/components/operations/layout";

export default function OperationsError({ reset }: { reset: () => void }) {
  return <OperationsPage title="Operations page unavailable">
    <OperationsPanel className="space-y-3">
      <p role="alert" className="text-body text-muted-foreground">This page could not be loaded.</p>
      <Button variant="outline" onClick={reset}>Try again</Button>
    </OperationsPanel>
  </OperationsPage>;
}
