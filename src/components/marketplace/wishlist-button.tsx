"use client";

import { Heart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface WishlistButtonProps {
  title: string;
  saved: boolean;
  onSavedChange: (saved: boolean) => void;
  disabled?: boolean;
}

export function WishlistButton({ title, saved, onSavedChange, disabled }: WishlistButtonProps) {
  return (
    <Button type="button" variant="outline" size="icon-sm" aria-label={`Save ${title}`}
      aria-pressed={saved} disabled={disabled} onClick={() => onSavedChange(!saved)}
      className="rounded-pill border-border bg-background">
      <Heart className={cn(saved && "fill-current text-primary")} aria-hidden />
    </Button>
  );
}
