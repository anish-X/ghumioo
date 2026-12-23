"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { MutationForm, type AccountFormState } from "@/components/accounts/mutation-form";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";

const subscribeToHydration = () => () => {};
type ChangeResult = AccountFormState & { destination?: string };

export function ConfirmRequestChange({ label, description, confirm, action, formAction, destructive, children }: {
  label: string; description: string; confirm: string;
  destructive?: boolean;
} & (
  | { action: () => Promise<ChangeResult>; formAction?: never; children?: never }
  | { action?: never; formAction: (form: FormData) => Promise<ChangeResult>; children: ReactNode }
)) {
  const hydrated = useSyncExternalStore(subscribeToHydration, () => true, () => false);

  async function confirmChange(_state: AccountFormState, form: FormData) {
    const result = await (formAction ? formAction(form) : action());
    if (result.destination) window.location.replace(result.destination);
    return result;
  }

  const goBack = <DialogClose asChild><Button type="button" variant="outline">Go back</Button></DialogClose>;
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" disabled={!hydrated} variant={destructive ? "ghost" : "outline"} className={destructive ? "min-h-touch text-destructive" : "min-h-touch"}>{label}</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{label}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter className={children ? "flex-col sm:flex-col" : "items-start"}>
          {!children && goBack}
          <MutationForm action={confirmChange} label={confirm} variant={destructive ? "destructive" : "default"}>
            {children}
          </MutationForm>
          {children && goBack}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
