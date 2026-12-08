"use client";

import { useActionState, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { LockKeyhole } from "lucide-react";
import { CheckoutAmountsList } from "./summary";
import { Button } from "@/components/ui/button";
import { checkoutMoney, paymentOptionName, type CheckoutOption } from "@/features/checkout/contract";
import type { CheckoutFormState } from "@/server/checkout/actions";

type Service = { id:string; label:string; total:string; options:CheckoutOption[]; content:ReactNode };
const subscribeToHydration = () => () => {};

export function CheckoutForm({services,action}:{
  services:Service[];
  action:(state:CheckoutFormState,form:FormData)=>Promise<CheckoutFormState>;
}) {
  const [state,submit,pending] = useActionState(action,{message:""});
  const hydrated = useSyncExternalStore(subscribeToHydration,() => true,() => false);
  const [included,setIncluded] = useState(() => services.map(service => service.id));
  const [policies,setPolicies] = useState<Record<string,string>>({});
  const feedback = useRef<HTMLParagraphElement>(null);
  const selected = services.filter(service => included.includes(service.id));
  const optionFor = (service:Service) => service.options.find(option => option.id === policies[service.id]) ?? service.options[0]!;
  const amounts = selected.reduce((sum,service) => {
    const option = optionFor(service);
    return {total:sum.total+BigInt(service.total),required:sum.required+BigInt(option.required),balance:sum.balance+BigInt(option.balance)};
  },{total:BigInt(0),required:BigInt(0),balance:BigInt(0)});

  useEffect(() => {
    if (state.message) feedback.current?.focus();
  },[state]);

  return <form action={submit} aria-busy={pending} className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(15rem,0.61fr)]">
    <fieldset className="min-w-0 space-y-3" disabled={pending}>
      <legend className="mb-2 text-section-title font-title">Select services</legend>
      {services.map((service) => {
        const checked = included.includes(service.id);
        const option = optionFor(service);
        return <section key={service.id} className="min-w-0 rounded-xl border bg-card p-4 sm:p-5">
          <label className="flex min-h-11 items-center gap-3 text-card-title font-title">
            <input className="focus-ring size-5 shrink-0 accent-primary" type="checkbox" name="service" value={service.id} checked={checked}
              onChange={({target}) => setIncluded(current => target.checked ? [...current,service.id] : current.filter(id => id!==service.id))} />
            {service.label}
          </label>
          {service.content}
          {checked && <fieldset className="mt-4 min-w-0 space-y-2 border-t pt-3">
            <legend className="sr-only">Payment option for {service.label}</legend>
            <p aria-hidden="true" className="text-label font-semibold">Payment option</p>
            {service.options.map(policy => <label key={policy.id}
              className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border p-2.5 has-checked:border-primary has-checked:bg-primary/5">
              <input className="focus-ring size-4 shrink-0 accent-primary" type="radio" name={`payment-${service.id}`}
                value={policy.id} checked={option.id===policy.id} onChange={() => setPolicies(current => ({...current,[service.id]:policy.id}))} />
              <span className="text-label">{paymentOptionName(policy)}</span>
              <span className="ml-auto text-label font-semibold tabular-nums">{checkoutMoney(policy.required)}</span>
            </label>)}
            <p className="text-label text-muted-foreground">Remaining balance {checkoutMoney(option.balance)} · Demo policy version {option.version}</p>
          </fieldset>}
        </section>;
      })}
    </fieldset>
    <section aria-labelledby="checkout-summary" className="min-w-0 space-y-4 rounded-xl border bg-card p-4 sm:p-5 lg:sticky lg:top-5">
      <div>
        <h2 id="checkout-summary" className="text-card-title font-title">Order summary</h2>
        <p className="text-label text-muted-foreground">{selected.length} {selected.length === 1 ? "service" : "services"} selected</p>
      </div>
      <div aria-live="polite" aria-atomic="true">
        <CheckoutAmountsList total={String(amounts.total)} required={String(amounts.required)} balance={String(amounts.balance)} emphasis />
      </div>
      <div className="space-y-2 border-t pt-3 text-label">
        <p className="font-semibold">Payment methods unavailable</p>
        <p className="text-muted-foreground">Save an order with Ghumioo using synthetic terms. No money is collected and availability can still change.</p>
      </div>
      {state.message && <p tabIndex={-1} ref={feedback} role="alert" className="text-label text-destructive">{state.message}</p>}
      {state.existing && <Link href={state.existing} prefetch={false} className="focus-ring inline-flex min-h-11 items-center text-label font-semibold text-link">Open existing order</Link>}
      <Button type="submit" className="min-h-touch w-full whitespace-normal" disabled={!hydrated || !selected.length || pending}>
        {pending ? "Saving order…" : "Save payment order"}
      </Button>
      <p className="flex items-start gap-2 text-label text-muted-foreground">
        <LockKeyhole aria-hidden className="mt-0.5 size-4 shrink-0 text-link" />
        Contact details stay private. Saving this order does not reserve or book a service.
      </p>
    </section>
  </form>;
}
