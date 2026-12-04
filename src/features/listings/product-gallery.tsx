"use client";

import { useState } from "react";
import { Camera, ChevronLeft, ChevronRight } from "lucide-react";
import { CardImage, type CardMedia } from "@/components/marketplace/card-image";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export function ProductGallery({ title, photos, variant }: { title: string; photos: readonly CardMedia[]; variant?: "attraction" | "experience" | "stay" | "rental" }) {
  const [active, setActive] = useState(0);
  const multi = photos.length > 1;
  const photo = photos[active];
  function step(delta: number) {
    setActive((index) => (index + delta + photos.length) % photos.length);
  }

  return (
    <section aria-label="Product gallery" className={multi ? "grid gap-2 md:grid-cols-[minmax(0,1fr)_9rem]" : ""}>
      <Dialog>
        <div className={cn("relative isolate aspect-[16/9] overflow-hidden rounded-xl bg-muted",
          variant === "attraction" && "sm:aspect-(--attraction-gallery-aspect)",
          variant === "experience" && "sm:aspect-[3.35]",
          variant === "stay" && "sm:aspect-[3.25]",
          variant === "rental" && "sm:aspect-[2.2]",
          !variant && "sm:aspect-[2.5]")}>
          <CardImage media={photo && { ...photo, loading: "eager" }} fit={variant === "rental" ? "contain" : undefined} sizes="(min-width: 1280px) 1060px, 100vw" />
          <DialogTrigger asChild>
            <Button type="button" variant="outline" size="sm" className={cn("absolute right-3 bottom-3", variant === "attraction" && "h-touch")}>
              <Camera aria-hidden />{multi ? "View photos" : "View photo"}
            </Button>
          </DialogTrigger>
        </div>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>{title} gallery</DialogTitle>
            <DialogDescription aria-live="polite">Photo {active + 1} of {photos.length}. {photo?.alt}</DialogDescription>
          </DialogHeader>
          <div className="relative aspect-video overflow-hidden rounded-md bg-muted">
            <CardImage media={photo && { ...photo, loading: "eager" }} fit="contain" sizes="(min-width: 768px) 850px, 100vw" />
          </div>
          {multi && (
            <div className="flex justify-between gap-2">
              <Button type="button" variant="outline" onClick={() => step(-1)}><ChevronLeft aria-hidden />Previous photo</Button>
              <Button type="button" variant="outline" onClick={() => step(1)}>Next photo<ChevronRight aria-hidden /></Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
      {multi && (
        <ul className="flex flex-wrap gap-2 md:flex-col" aria-label="Photo thumbnails">
          {photos.map((image, index) => (
            <li key={image.alt}>
              <button type="button" aria-label={`Show photo ${index + 1}: ${image.alt}`} aria-pressed={index === active}
                className="focus-ring relative block h-13 w-20 overflow-hidden rounded-md border-2 border-transparent aria-pressed:border-primary md:h-23 md:w-full"
                onClick={() => setActive(index)}>
                <CardImage media={{ ...image, alt: "", loading: "eager" }} sizes="144px" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
