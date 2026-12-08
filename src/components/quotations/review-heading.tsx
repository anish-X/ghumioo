"use client";

import { useEffect, useRef } from "react";

export function QuotationHeading({ review }: { review: boolean }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (review) heading.current?.focus(); }, [review]);
  return <h1 ref={heading} tabIndex={review ? -1 : undefined} className="focus-ring wrap-anywhere text-title font-bold tracking-tight">
    {review ? "Review quotation" : "Quotation"}
  </h1>;
}
