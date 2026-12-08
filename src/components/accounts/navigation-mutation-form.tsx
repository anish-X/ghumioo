"use client";

import { MutationForm, type AccountFormState } from "./mutation-form";

export function NavigationMutationForm({ action, label, variant }: {
  action: () => Promise<AccountFormState & { destination?: string }>;
  label: string;
  variant?: "outline" | "default";
}) {
  async function submit() {
    const result = await action();
    if (result.destination) window.location.replace(result.destination);
    return result;
  }

  return <MutationForm action={submit} label={label} variant={variant} />;
}
