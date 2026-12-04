"use client";

import { useState } from "react";
import Image, { type ImageProps } from "next/image";
import { ImageFallback } from "@/components/states/states";

export interface CardMedia {
  src: ImageProps["src"];
  alt: string;
  loading?: ImageProps["loading"];
}

interface CardImageProps {
  media?: CardMedia;
  sizes: string;
  fit?: "cover" | "contain";
  compactFallback?: boolean;
}

function LoadableImage({ media, sizes, fit, compactFallback }: Omit<CardImageProps, "media"> & { media: CardMedia }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <ImageFallback compact={compactFallback} />;

  return (
    <Image src={media.src} alt={media.alt} fill sizes={sizes} loading={media.loading}
      className={fit === "contain" ? "object-contain" : "object-cover"}
      onError={() => setFailed(true)} />
  );
}

export function CardImage({ media, ...props }: CardImageProps) {
  if (!media?.src) return <ImageFallback compact={props.compactFallback} />;
  const source = typeof media.src === "string"
    ? media.src
    : "default" in media.src ? media.src.default.src : media.src.src;

  return <LoadableImage key={source} media={media} {...props} />;
}
