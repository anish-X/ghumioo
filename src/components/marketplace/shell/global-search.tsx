"use client";

import { Suspense, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { ArrowUpRight, Search } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  findMarketplaceResults, marketplaceQueryLimit, marketplaceSearchLabels, normalizeMarketplaceQuery,
  type MarketplaceSearchListing, type MarketplaceSearchResult,
} from "@/config/marketplace-navigation";
import { cn } from "@/lib/utils";

export function MarketplaceHeaderSearch({ listings }: { listings: readonly MarketplaceSearchListing[] }) {
  const isResults = usePathname() === "/search";
  const search = <GlobalSearch listings={listings} />;

  return isResults
    ? <Suspense fallback={search}><CurrentResultsSearch listings={listings} /></Suspense>
    : search;
}

function CurrentResultsSearch({ listings }: { listings: readonly MarketplaceSearchListing[] }) {
  const term = normalizeMarketplaceQuery(useSearchParams().get("q") ?? "");
  return <GlobalSearch key={term} initialQuery={term} listings={listings} />;
}

export function GlobalSearch({ variant = "header", listings, initialQuery = "" }: {
  variant?: "header" | "hero";
  initialQuery?: string;
  listings: readonly MarketplaceSearchListing[];
}) {
  const hero = variant === "hero";
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const headingId = useId();
  const feedbackId = useId();
  const [query, setQuery] = useState(initialQuery);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const term = normalizeMarketplaceQuery(query);
  const options = findMarketplaceResults(term, listings).slice(0, 6);
  const selected = open ? options[active] : undefined;
  const selectedId = selected ? `${listId}-${selected.kind}-${selected.id}` : undefined;

  useEffect(() => {
    if (selectedId) document.getElementById(selectedId)?.scrollIntoView({ block: "nearest" });
  }, [selectedId]);

  function close() {
    setOpen(false);
    setActive(-1);
  }

  function goTo(result: MarketplaceSearchResult) {
    close();
    setQuery(result.name);
    router.push(result.route);
  }

  function move(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;

    if (event.key === "Escape" && open) {
      event.preventDefault();
      close();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      if (options.length === 0) return;

      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((before) => before < 0
        ? (step === 1 ? 0 : options.length - 1)
        : (before + step + options.length) % options.length);
    }
  }

  return (
    <form action="/search" role="search" aria-label={hero ? "Homepage search" : "Marketplace search"}
      data-slot={hero ? "homepage-search" : "marketplace-search"}
      className={hero ? "relative w-full max-w-(--homepage-search-width)" : "min-w-0 flex-1 lg:relative lg:max-w-(--marketplace-search-width)"}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) close(); }}
      onSubmit={(event) => {
        event.preventDefault();
        if (selected) {
          goTo(selected);
        } else if (term) {
          close();
          router.push(`/search?${new URLSearchParams({ q: term })}`);
        } else {
          setOpen(true);
          input.current?.focus();
        }
      }}>
      <div className={cn("relative", hero && "flex min-h-13 items-center gap-1 rounded-lg bg-background p-1.5 sm:min-h-14")}>
        <Input
          ref={input}
          aria-label={hero ? "Search Nepal" : "Search Ghumioo"}
          type="text"
          name="q"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-activedescendant={selectedId}
          aria-describedby={open && !options.length ? feedbackId : undefined}
          enterKeyHint="search"
          autoComplete="off"
          maxLength={marketplaceQueryLimit}
          placeholder={hero ? "Search Nepal" : "Search"}
          value={query}
          className={cn(
            "rounded-pill border-transparent pr-3 pl-11 hover:border-input focus-visible:border-ring",
            hero ? "flex-1 rounded-md bg-background" : "h-touch bg-muted max-sm:pr-2 max-sm:pl-9",
          )}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onChange={(event) => { setQuery(event.target.value); setActive(-1); setOpen(true); }}
          onKeyDown={move}
        />
        {hero ? (
          <>
            <Search className="pointer-events-none absolute left-4 size-4 text-muted-foreground" aria-hidden />
            <Button type="submit" data-slot="homepage-search-submit" className="h-touch shrink-0 px-4 sm:min-w-28">Search</Button>
          </>
        ) : (
          <button type="submit" aria-label="Submit search"
            className="control-transition focus-ring absolute inset-y-0 left-0 grid w-touch place-items-center rounded-pill text-muted-foreground hover:text-link">
            <Search className="size-4" aria-hidden />
          </button>
        )}
      </div>
      {open && (
        <div className={cn(
          "popup-surface absolute top-full mt-2 max-h-[min(60dvh,22rem)] overflow-auto overscroll-contain p-2",
          hero ? "inset-x-0" : "inset-x-4 sm:inset-x-6 lg:inset-x-0",
        )}>
          <p id={headingId} className="px-3 py-2 text-meta font-semibold text-muted-foreground">
            {term ? "Search suggestions" : "Suggested categories"}
          </p>
          <ul id={listId} role="listbox" aria-labelledby={headingId}>
            {options.map((result, index) => (
              <li key={`${result.kind}-${result.id}`} role="presentation">
                <Link id={`${listId}-${result.kind}-${result.id}`} href={result.route} role="option" tabIndex={-1}
                  aria-selected={index === active}
                  className={cn("flex min-h-touch items-center justify-between gap-3 rounded-md px-3 py-2 text-label font-medium hover:bg-accent", index === active && "bg-accent")}
                  onMouseDown={(event) => event.preventDefault()}
                  onNavigate={() => { close(); setQuery(result.name); }}>
                  <span className="min-w-0 wrap-anywhere">{result.name}</span>
                  <span className="ml-auto flex shrink-0 items-center gap-2 text-meta text-muted-foreground">
                    <span>{marketplaceSearchLabels[result.kind]}</span>
                    <ArrowUpRight className="size-4 shrink-0" aria-hidden />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {!options.length && (
            <p id={feedbackId} role="status" className="px-3 py-2 text-label text-muted-foreground">
              No matching destinations, listings or categories.
            </p>
          )}
        </div>
      )}
    </form>
  );
}
