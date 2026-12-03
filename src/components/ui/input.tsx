import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

type InputProps = ComponentProps<"input"> & {
  density?: "standard" | "search";
};

function Input({ className, type, density = "standard", ...props }: InputProps) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "form-control w-full file:mr-3 file:border-0 file:bg-transparent file:text-label file:font-semibold file:text-foreground",
        density === "search" ? "h-search" : "h-control",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
