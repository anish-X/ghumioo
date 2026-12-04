"use client";

import { useEffect, useRef, useState } from "react";

export function ProductSectionNav({ sections, label = "On this page" }: {
  sections: readonly { id: string; label: string }[];
  label?: string;
}) {
  const [active, setActive] = useState(sections[0]?.id);
  const nav = useRef<HTMLElement>(null);

  useEffect(() => {
    const targets = sections.map(({ id }) => ({ id, element: document.getElementById(id) }));
    let frame = 0;

    function update() {
      let current = sections[0]?.id;
      const threshold = (nav.current?.offsetHeight ?? 48) + 24;
      targets.forEach(({ id, element }) => {
        if (element && element.getBoundingClientRect().top <= threshold) current = id;
      });
      setActive(current);
    }

    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    }

    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    window.addEventListener("hashchange", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("hashchange", schedule);
    };
  }, [sections]);

  useEffect(() => {
    const link = nav.current?.querySelector<HTMLAnchorElement>('[aria-current="location"]');
    const track = link?.closest("ul");
    if (!link || !track) return;
    const item = link.getBoundingClientRect();
    const viewport = track.getBoundingClientRect();
    if (item.left < viewport.left || item.right > viewport.right) {
      track.scrollLeft += (item.left + item.right - viewport.left - viewport.right) / 2;
    }
  }, [active]);

  return (
    <nav ref={nav} data-slot="product-section-nav" aria-label={label}
      className="sticky top-0 z-(--layer-sticky) -mx-(--page-gutter) border-y bg-background px-(--page-gutter) sm:mx-0 sm:px-0">
      <ul className="flex items-center gap-x-4 overflow-x-auto px-px [scrollbar-width:none] sm:gap-x-6">
        {sections.map(({ id, label }) => (
          <li key={id} className="shrink-0">
            <a href={`#${id}`} aria-current={active === id ? "location" : undefined}
              className="focus-ring inline-flex min-h-touch items-center border-b-2 border-transparent text-meta font-semibold text-muted-foreground hover:text-primary focus-visible:outline-offset-[-3px] aria-[current=location]:border-primary aria-[current=location]:text-primary sm:text-label">
              {label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
