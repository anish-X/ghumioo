import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function ProductHeading({ title, location, variant }: { title: string; location: ReactNode; variant?: "attraction" }) {
  return (
    <div className={variant === "attraction" ? undefined : "space-y-2"}>
      <h1 className={cn("text-title font-bold tracking-tight", variant === "attraction" && "sm:text-[2.25rem] sm:leading-tight")}>{title}</h1>
      {location}
    </div>
  );
}
