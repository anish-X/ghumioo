"use client";

import { useRef, useState } from "react";
import { Camera, ChevronLeft, ChevronRight } from "lucide-react";
import { CardImage, type CardMedia } from "@/components/marketplace/card-image";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export function ProductGallery({ title, photos, variant }: {
  title: string;
  photos: readonly CardMedia[];
  variant?: "stay" | "vehicle";
}) {
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const thumbTrigger = useRef<HTMLButtonElement | null>(null);
  const lead = photos[0];
  const visible = photos.slice(0, 5);

  if (!lead) {
    return <section aria-label="Product gallery" data-slot="product-gallery" data-gallery-shape={variant}
      className="commerce-gallery relative isolate overflow-hidden rounded-xl bg-muted"><CardImage sizes="100vw" /></section>;
  }

  const photo = photos[active] ?? lead;
  const leadSizes = variant
    ? "(min-width: 1280px) 850px, (min-width: 1024px) 70vw, calc(100vw - 32px)"
    : visible.length === 1
      ? "(min-width: 1280px) 1160px, calc(100vw - 32px)"
      : "(min-width: 1280px) 800px, (min-width: 640px) 67vw, calc(100vw - 32px)";

  return (
    <section aria-label="Product gallery" data-slot="product-gallery" data-photo-count={visible.length} data-gallery-shape={variant}
      className="commerce-gallery relative isolate grid overflow-hidden rounded-xl bg-muted">
      <div className="commerce-gallery-lead relative min-h-0">
        <CardImage fit={variant === "vehicle" ? "contain" : undefined} media={{ ...lead, loading: "eager" }} sizes={leadSizes} />
      </div>
      {visible.slice(1).map((image, index) => (
        <button key={index} type="button" aria-label={`View photo ${index + 2}: ${image.alt}`}
          className="commerce-gallery-tile relative hidden min-h-0 overflow-hidden focus-visible:z-10 focus-visible:outline-offset-[-3px] sm:block"
          onClick={(event) => { thumbTrigger.current = event.currentTarget; setActive(index + 1); setOpen(true); }}>
          <CardImage fit={variant === "vehicle" ? "contain" : undefined} media={{ ...image, alt: "" }} sizes="(min-width: 1024px) 380px, 34vw" />
        </button>
      ))}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button type="button" variant="outline" size="sm" className="absolute right-3 bottom-3 h-touch"
            onClick={() => { thumbTrigger.current = null; setActive(0); }}>
            <Camera aria-hidden />{photos.length > 1 ? "View photos" : "View photo"}
            {photos.length > 1 && <span aria-hidden className="text-meta text-muted-foreground">{photos.length}</span>}
          </Button>
        </DialogTrigger>
        <GalleryDialog title={title} photo={photo} active={active} count={photos.length} setActive={setActive}
          onCloseAutoFocus={(event) => {
            if (!thumbTrigger.current) return;
            event.preventDefault();
            thumbTrigger.current.focus();
          }} />
      </Dialog>
    </section>
  );
}

function GalleryDialog({ title, photo, active, count, setActive, onCloseAutoFocus }: {
  title: string;
  photo: CardMedia;
  active: number;
  count: number;
  setActive: (value: number) => void;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  return (
    <DialogContent className="block max-w-4xl space-y-4 overscroll-contain wrap-anywhere" onCloseAutoFocus={onCloseAutoFocus}>
      <DialogHeader>
        <DialogTitle>{title} gallery</DialogTitle>
        <DialogDescription aria-live="polite">Photo {active + 1} of {count}. {photo.alt}</DialogDescription>
      </DialogHeader>
      <div className="relative aspect-video max-h-[50dvh] overflow-hidden rounded-md bg-muted">
        <CardImage media={{ ...photo, loading: "eager" }} fit="contain" sizes="(min-width: 768px) 850px, 100vw" />
      </div>
      {count > 1 && (
        <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-between">
          <Button type="button" variant="outline" className="min-h-touch whitespace-normal px-2"
            onClick={() => setActive((active - 1 + count) % count)}>
            <ChevronLeft aria-hidden />Previous photo
          </Button>
          <Button type="button" variant="outline" className="min-h-touch whitespace-normal px-2"
            onClick={() => setActive((active + 1) % count)}>
            Next photo<ChevronRight aria-hidden />
          </Button>
        </div>
      )}
    </DialogContent>
  );
}
