"use client";

import { useActionState, useState } from "react";
import type { AccountFormState } from "@/components/accounts/mutation-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export function ReviewDecision({ label, explanation, action }: {
  label: string;
  explanation: string;
  action: (previous: AccountFormState, form: FormData) => Promise<AccountFormState>;
}) {
  const [open, setOpen] = useState(false);
  const [state, submit, pending] = useActionState(action, { message: "" });
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!pending) setOpen(next); }}>
      <DialogTrigger asChild><Button variant="outline">{label}</Button></DialogTrigger>
      <DialogContent>
        <div className="space-y-2 pr-8">
          <DialogTitle>{label}</DialogTitle>
          <DialogDescription>{explanation} The applicant can read your feedback.</DialogDescription>
        </div>
        <form action={submit} className="space-y-3" aria-busy={pending}>
          <label className="block space-y-1 text-label font-semibold">
            <span>Feedback for the applicant</span>
            <textarea name="feedback" className="form-control min-h-24 w-full px-3 py-2" required minLength={8} maxLength={1000} rows={4} />
          </label>
          {state.message && <p role={state.error ? "alert" : "status"} className="text-label">{state.message}</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
            <Button disabled={pending} type="submit">{pending ? "Saving…" : "Confirm decision"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
