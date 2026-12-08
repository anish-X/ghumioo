"use client";

import { useActionState, useState, useSyncExternalStore } from "react";
import type { AccountFormState } from "@/components/accounts/mutation-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

const subscribeToHydration = () => () => {};

export function RevokeOpportunity({ allowed, action, statusId }: {
  allowed: boolean; statusId: string; action: () => Promise<AccountFormState>;
}) {
  const [open, setOpen] = useState(false);
  const hydrated = useSyncExternalStore(subscribeToHydration, () => true, () => false);
  const [state, submit, pending] = useActionState(async () => {
    const result = await action();
    if (!result.error) setOpen(false);
    return result;
  }, { message: "" });

  return <Dialog open={open} onOpenChange={(next) => { if (!pending) setOpen(next); }}>
    {allowed && <DialogTrigger asChild>
      <Button variant="ghost" disabled={!hydrated} className="min-h-11 px-2 text-destructive">Revoke opportunity</Button>
    </DialogTrigger>}
    {state.message && !state.error && <p className="sr-only" role="status">{state.message}</p>}
    <DialogContent onCloseAutoFocus={(event) => {
      if (!allowed) {
        event.preventDefault();
        document.getElementById(statusId)?.focus();
      }
    }}>
      <DialogTitle>Revoke opportunity</DialogTitle>
      <DialogDescription>The supplier will lose access to the opportunity and its quotation. This service line cannot be issued to this supplier again for the same request revision.</DialogDescription>
      <form action={submit} aria-busy={pending} className="space-y-3">
        {state.error && <p role="alert" className="text-label text-destructive">{state.message}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" disabled={pending} onClick={() => setOpen(false)}>Cancel</Button>
          <Button type="submit" variant="destructive" disabled={pending}>{pending ? "Revoking…" : "Confirm revocation"}</Button>
        </div>
      </form>
    </DialogContent>
  </Dialog>;
}
