"use client";

import { useActionState, useId, useSyncExternalStore, type ComponentProps, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

const subscribeToHydration = () => () => {};

export interface AccountFormState {
  message: string;
  error?: boolean;
  code?: string;
  reverifyHref?: string;
}

export function MutationForm({ action, label, accessibleLabel, codeLabel = "Invitation code", children, variant = "outline", preserveValues = false }: {
  action: (state: AccountFormState, form: FormData) => Promise<AccountFormState>;
  label: string; accessibleLabel?: string; codeLabel?: string; children?: ReactNode; variant?: "outline" | "default" | "destructive";
  preserveValues?: boolean;
}) {
  const [state, submit, pending] = useActionState(action, { message: "" });
  // Private pages use no-referrer. Wait for React to dispatch the same-origin action.
  const hydrated = useSyncExternalStore(subscribeToHydration, () => true, () => false);
  return (
    <form action={submit} aria-busy={pending} className="space-y-3"
      onReset={preserveValues ? event => event.preventDefault() : undefined}>
      {children}
      <Button type="submit" aria-label={pending ? undefined : accessibleLabel} className="min-h-touch" variant={variant} disabled={pending || !hydrated}>{pending ? "Please wait…" : label}</Button>
      {state.message && <p role={state.error ? "alert" : "status"} className={`text-label ${state.error ? "text-destructive" : ""}`}>{state.message}</p>}
      {state.reverifyHref?.startsWith("/account/security") && (
        <p className="text-label">
          <a href={state.reverifyHref} className="focus-ring inline-flex min-h-touch items-center font-semibold text-link underline">
            Verify your authenticator
          </a>
        </p>
      )}
      {state.code && (
        <p className="space-y-1 text-label" role="status">
          <span className="block font-semibold">{codeLabel}</span>
          <code className="block break-all rounded-md border bg-muted px-3 py-2">{state.code}</code>
        </p>
      )}
    </form>
  );
}

export function AccountField({ label, ...props }: ComponentProps<typeof Input> & { label: string }) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-label font-semibold">{label}</label>
      <Input {...props} id={id} required />
    </div>
  );
}

export function AccountSelect({ name, label, options, defaultValue }: {
  name: string; label: string; options: readonly string[]; defaultValue?: string;
}) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-label font-semibold">{label}</label>
      <select id={id} name={name} defaultValue={defaultValue} className="form-control h-control w-full capitalize">
        {options.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
    </div>
  );
}
