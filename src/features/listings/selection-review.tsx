"use client";

import { useRef, useState, type MouseEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatNpr } from "@/lib/money";

export function useSelectionReview() {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);

  return {
    open,
    setOpen,
    show(event: MouseEvent<HTMLButtonElement>) {
      opener.current = event.currentTarget;
      setOpen(true);
    },
    restoreFocus(event: Event) {
      if (!opener.current?.getClientRects().length) return;
      event.preventDefault();
      opener.current.focus();
    },
  };
}

export function SelectionReview({ review, ready, title, disclosure, back = "Back to selection", children }: {
  review: ReturnType<typeof useSelectionReview>;
  ready: boolean;
  title: string;
  disclosure: string;
  back?: string;
  children: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);

  return (
    <Dialog open={ready && review.open} onOpenChange={review.setOpen}>
      {ready && (
        <DialogContent data-slot="selection-review" className="gap-4 overscroll-contain wrap-anywhere"
          overlayClassName="bg-[rgb(33_33_33_/_0.48)]"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            heading.current?.focus({ preventScroll: true });
          }}
          onCloseAutoFocus={review.restoreFocus}>
          <DialogHeader>
            <DialogTitle ref={heading} tabIndex={-1}>{title}</DialogTitle>
          </DialogHeader>
          {children}
          <DialogDescription>{disclosure}</DialogDescription>
          <DialogClose asChild>
            <Button type="button" variant="outline" className="min-h-touch justify-self-start whitespace-normal">{back}</Button>
          </DialogClose>
        </DialogContent>
      )}
    </Dialog>
  );
}

export function ReviewFields({ fields }: { fields: readonly (readonly [string, ReactNode, boolean?])[] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-3 gap-y-3 text-label max-[340px]:grid-cols-1">
      {fields.map(([name, value, fullWidth], index) => value && (
        <div key={name} className={index === 0 || fullWidth ? "col-span-full" : "min-w-0"}>
          <dt className="text-muted-foreground">{name}</dt>
          <dd className={index === 0 ? "text-card-title font-semibold" : "font-medium"}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ReviewTotal({ amount, label = "Example total", breakdown }: {
  amount: number;
  label?: string;
  breakdown?: ReactNode;
}) {
  return (
    <div className="space-y-2 border-y py-3">
      {breakdown}
      <dl className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <dt className="text-label font-semibold">{label}</dt>
        <dd data-slot="review-total" className="text-section font-semibold tabular-nums">{formatNpr(amount)}</dd>
      </dl>
    </div>
  );
}
