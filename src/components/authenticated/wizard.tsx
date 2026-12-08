"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Check, CircleAlert, Cloud, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

export type WizardFeedback = { text: string; error?: boolean };

export function useWizardFocus(step: number, dirty: boolean, feedback?: WizardFeedback) {
  const heading = useRef<HTMLHeadingElement>(null);
  const error = useRef<HTMLParagraphElement>(null);
  const previous = useRef(step);

  useEffect(() => {
    if (step !== previous.current) heading.current?.focus();
    previous.current = step;
  }, [step]);
  useEffect(() => {
    if (feedback?.error) error.current?.focus();
  }, [feedback]);
  useEffect(() => {
    if (!dirty) return;
    function beforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    function leave(event: MouseEvent) {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") as HTMLAnchorElement | null : null;
      if (!link || link.download || (link.target && link.target !== "_self")) return;
      const target = new URL(link.href);
      if (target.pathname === location.pathname && target.search === location.search && target.origin === location.origin) return;
      if (!window.confirm("Leave this page? Changes since your last save will be lost.")) {
        event.preventDefault();
        event.stopPropagation();
      }
    }
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", leave, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", leave, true);
    };
  }, [dirty]);

  return { heading, error };
}

export function WizardProgress({ steps, current, completed, move, pending }: {
  steps: readonly string[]; current: number; completed: readonly boolean[]; move: (step: number) => void; pending: boolean;
}) {
  return <nav aria-label="Wizard progress" className="min-w-0 rounded-xl border bg-muted/50 p-2.5 sm:px-3">
    <p className="mb-1 text-xs font-semibold text-muted-foreground">Step {current + 1} of {steps.length}<span className="sr-only">, {steps[current]}</span></p>
    <ol className="grid grid-cols-5 gap-1 md:gap-2">
      {steps.map((label, index) => {
        const active = current === index;
        const done = !active && completed[index];
        const circle = <span aria-hidden="true" className={`grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold ${active ? "bg-foreground text-background" : done ? "bg-success-surface text-success" : "bg-background text-muted-foreground ring-1 ring-border"}`}>
          {done ? <Check aria-hidden className="size-3.5" /> : index + 1}
        </span>;
        return <li key={label} aria-current={active ? "step" : undefined} className="min-w-0">
          <button type="button" disabled={pending || (!done && index > current) || active} onClick={() => move(index)}
            className={`focus-ring flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-transparent px-1.5 text-left md:justify-start ${active ? "border-border bg-background font-semibold text-foreground" : "text-muted-foreground enabled:hover:bg-background"}`}>
            {circle}<span className="sr-only wrap-anywhere text-xs leading-tight md:not-sr-only">{label}</span>
            <span className="sr-only">{active ? ", current step" : done ? ", completed" : ", incomplete"}</span>
          </button>
        </li>;
      })}
    </ol>
  </nav>;
}

export function WizardActions({ step, final, pending, dirty, feedback, errorRef, back, secondary, primaryAvailable = true }: {
  step: number; final: boolean; pending: boolean; dirty: boolean; feedback?: WizardFeedback;
  errorRef: React.Ref<HTMLParagraphElement>; back: () => void; secondary?: ReactNode; primaryAvailable?: boolean;
}) {
  const state = pending ? "Saving…" : feedback?.error ? "Draft needs attention" : dirty ? "Unsaved changes" : "Draft saved.";
  const Icon = pending ? LoaderCircle : feedback?.error ? CircleAlert : dirty ? Cloud : Check;
  return <>
    {feedback?.error && <p ref={errorRef} tabIndex={-1} role="alert" className="focus-ring rounded-lg bg-destructive-surface p-3 text-label text-destructive">{feedback.text}</p>}
    <div className="space-y-1 border-t pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {step > 0 ? <Button variant="ghost" size="sm" type="button" className="min-h-11" disabled={pending} onClick={back}><ArrowLeft aria-hidden /> Back</Button> : <span />}
        <div className="ml-auto flex flex-wrap justify-end gap-2">
          {primaryAvailable && <Button type="submit" name="intent" value={final ? "save" : "continue"} size="sm" className="min-h-11" disabled={pending}>
            {final ? "Save draft" : <>Save and continue <ArrowRight aria-hidden /></>}
          </Button>}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <p role="status" className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Icon className="size-4" aria-hidden />{state}
        </p>
        {final ? secondary : <Button type="submit" name="intent" value="save" size="sm" variant="link"
          className="min-h-11 px-2" disabled={pending}>Save draft</Button>}
      </div>
    </div>
  </>;
}
