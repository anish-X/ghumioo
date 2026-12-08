"use client";

import { useSyncExternalStore } from "react";
import { MutationForm, type AccountFormState } from "@/components/accounts/mutation-form";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";

const subscribeToHydration = () => () => {};

export function ConfirmRequestChange({ label, description, confirm, action, destructive }: {
  label: string; description: string; confirm: string;
  action: () => Promise<AccountFormState & { destination?: string }>; destructive?: boolean;
}) {
  const hydrated = useSyncExternalStore(subscribeToHydration, () => true, () => false);

  async function confirmChange() {
    const result = await action();
    if (result.destination) window.location.replace(result.destination);
    return result;
  }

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
        <DialogFooter className="items-start">
          <DialogClose asChild><Button type="button" variant="outline">Go back</Button></DialogClose>
          <MutationForm action={confirmChange} label={confirm} variant={destructive ? "destructive" : "default"} />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
