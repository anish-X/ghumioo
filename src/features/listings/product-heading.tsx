import type { ReactNode } from "react";

export function ProductHeading({ title, location }: { title: string; location: ReactNode }) {
  return (
    <div>
      <h1 className="text-title font-bold tracking-tight wrap-anywhere sm:text-[2.25rem] sm:leading-tight">{title}</h1>
      {location}
    </div>
  );
}
