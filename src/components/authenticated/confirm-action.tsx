"use client";

import { useActionState, useState, useSyncExternalStore } from "react";
import type { AccountFormState } from "@/components/accounts/mutation-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

const subscribeToHydration = () => () => {};

export function ConfirmAction({ label, description, confirm, action }: {
  label: string; description: string; confirm: string;
  action: (state: AccountFormState, form: FormData) => Promise<AccountFormState>;
}) {
  const [open, setOpen] = useState(false);
  const hydrated = useSyncExternalStore(subscribeToHydration, () => true, () => false);
  const [state, submit, pending] = useActionState(action, { message: "" });
  return <Dialog open={open} onOpenChange={(next) => { if (!pending) setOpen(next); }}>
    <DialogTrigger asChild><Button variant="ghost" className="text-destructive" disabled={!hydrated}>{label}</Button></DialogTrigger>
    <DialogContent>
      <div className="space-y-2 pr-8">
        <DialogTitle>{label}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </div>
      <form action={submit} aria-busy={pending} className="space-y-3">
        {state.message && <p role={state.error ? "alert" : "status"} className="text-label">{state.message}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" disabled={pending} onClick={() => setOpen(false)}>Cancel</Button>
          <Button type="submit" variant="destructive" disabled={pending}>{pending ? "Please wait…" : confirm}</Button>
        </div>
      </form>
    </DialogContent>
  </Dialog>;
}
