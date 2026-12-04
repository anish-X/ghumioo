"use client";

import Link from "next/link";
import { useEffect, useRef, type PointerEvent, type ReactElement } from "react";
import { usePathname } from "next/navigation";
import { ChevronDown, LayoutGrid, Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { categoryGroups, type CategoryGroup } from "@/config/categories";
import { marketplaceDestinationsHref, marketplaceHelp, marketplaceLinks } from "@/config/marketplace-navigation";
import { Container } from "@/components/layout/layout";
import { cn } from "@/lib/utils";
import { PreferenceMenu } from "./header-menus";
import { useResponsiveMenu } from "./use-responsive-menu";
import { CategoryIllustration } from "./category-illustration";

interface CategoryGroupsProps {
  groups?: readonly CategoryGroup[];
  onNavigate: () => void;
  className?: string;
}

function CategoryLinks({ groups = categoryGroups, onNavigate, className }: CategoryGroupsProps) {
  const pathname = usePathname();

  return (
    <div className={cn("gap-4", className)}>
      {groups.map(({ id, label, categories }) => (
        <div key={id} className="min-w-0 space-y-1">
          <p className="rounded-md bg-muted px-3 py-2 text-label font-semibold">{label}</p>
          <ul>
            {categories.map(({ id: categoryId, name, route }) => (
              <li key={categoryId}>
                <Link href={route} onNavigate={onNavigate} aria-current={pathname === route ? "page" : undefined} className="control-transition focus-ring flex min-h-touch items-center rounded-md px-3 py-2 text-label aria-[current=page]:bg-accent aria-[current=page]:font-semibold hover:bg-accent hover:text-link">
                  {name}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

export function CategoryMenu({ group, trigger }: { group?: CategoryGroup; trigger?: ReactElement }) {
  const [open, setOpen] = useResponsiveMenu();
  const label = group?.label ?? "All categories";
  const content = useRef<HTMLDivElement>(null);
  const hoverOpened = useRef(false);
  const hoverTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(hoverTimer.current), []);

  function onOpenChange(next: boolean) {
    clearTimeout(hoverTimer.current);
    if (next) hoverOpened.current = false;
    setOpen(next);
  }

  function onPointerEnter(event: PointerEvent) {
    if (!group || event.pointerType !== "mouse") return;
    clearTimeout(hoverTimer.current);
    if (open) return;
    hoverTimer.current = setTimeout(() => {
      hoverOpened.current = true;
      setOpen(true);
    }, 140);
  }

  function onPointerLeave(event: PointerEvent) {
    if (!group || event.pointerType !== "mouse") return;
    clearTimeout(hoverTimer.current);
    if (!hoverOpened.current) return;
    hoverTimer.current = setTimeout(() => {
      if (!content.current?.contains(document.activeElement)) {
        setOpen(false);
      }
    }, 180);
  }

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        {trigger ?? <Button type="button" variant={group ? "ghost" : "secondary"} size="sm" className="gap-2 whitespace-nowrap"
          onPointerEnter={onPointerEnter} onPointerLeave={onPointerLeave}
          onClick={(event) => {
            if (!open || !hoverOpened.current) return;
            event.preventDefault();
            hoverOpened.current = false;
            clearTimeout(hoverTimer.current);
            content.current?.querySelector("a")?.focus();
          }}>
          {!group && <LayoutGrid aria-hidden />}{label}<ChevronDown aria-hidden />
        </Button>}
      </PopoverTrigger>
      <PopoverContent ref={content} aria-label={label} align="start" sideOffset={8} collisionPadding={16}
        onPointerEnter={onPointerEnter} onPointerLeave={onPointerLeave}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          if (!hoverOpened.current) content.current?.querySelector("a")?.focus();
        }}
        onCloseAutoFocus={(event) => {
          if (!hoverOpened.current) return;
          event.preventDefault();
          hoverOpened.current = false;
        }}
        className={cn("max-h-[min(75dvh,var(--radix-popover-content-available-height))] overflow-auto overscroll-contain", group ? "w-64 p-2" : "w-220 max-w-[calc(100vw-2rem)] p-3 sm:p-4")}>
        <CategoryLinks groups={group ? [group] : categoryGroups}
          onNavigate={() => onOpenChange(false)} className={group ? "grid" : "grid grid-cols-2 lg:grid-cols-4"} />
      </PopoverContent>
    </Popover>
  );
}

export function CategoryDirectory({ trigger }: { trigger?: ReactElement }) {
  const [open, setOpen] = useResponsiveMenu();

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        {trigger ?? <Button type="button" variant="secondary" size="sm" className="gap-2 whitespace-nowrap">
          <LayoutGrid aria-hidden />All categories
        </Button>}
      </SheetTrigger>
      <SheetContent data-slot="homepage-category-directory" className="gap-0 overflow-hidden bg-muted data-[side=right]:w-[min(100%,39rem)]">
        <SheetHeader className="shrink-0 border-b bg-background px-4 py-4 sm:px-5">
          <SheetTitle>All categories</SheetTitle>
          <SheetDescription className="sr-only">Browse Ghumioo’s travel categories.</SheetDescription>
        </SheetHeader>
        <nav aria-label="All travel categories" className="min-h-0 space-y-2 overflow-y-auto overscroll-contain p-3 sm:p-4">
          {categoryGroups.map(({ id, label, categories }) => (
            <section key={id} aria-labelledby={`directory-${id}`} className="rounded-lg bg-background p-3">
              <h3 id={`directory-${id}`} className="mb-2 text-label font-semibold">{label}</h3>
              <ul className="grid grid-cols-3 gap-1 sm:grid-cols-5">
                {categories.map((category) => (
                  <li key={category.id}>
                    <Link href={category.route} onNavigate={() => setOpen(false)}
                      className="focus-ring flex h-full min-h-16 flex-col items-center justify-start gap-1 rounded-md px-1 py-2 text-center text-meta leading-4 font-medium hover:bg-accent">
                      <CategoryIllustration id={category.id} />
                      {category.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </nav>
      </SheetContent>
    </Sheet>
  );
}

export function CategoryNavigation() {
  const pathname = usePathname();

  return (
    <nav aria-label="Marketplace categories" className="hidden border-t lg:block">
      <Container data-slot="marketplace-category-row" className="flex min-h-14 flex-wrap items-center gap-x-1 gap-y-2 py-2 max-xl:[&>*]:px-3 xl:gap-x-2">
        {pathname === "/" ? <CategoryDirectory /> : <CategoryMenu />}
        <Button asChild size="sm" variant="ghost" data-slot="home-destinations-link" className="hidden">
          <Link href={marketplaceDestinationsHref}>Destinations</Link>
        </Button>
        {categoryGroups.map((group) => {
          const only = group.categories.length === 1 ? group.categories[0] : undefined;
          return only ? (
            <Button key={group.id} asChild size="sm" variant="ghost">
              <Link href={only.route} aria-current={pathname === only.route ? "page" : undefined}>{group.label}</Link>
            </Button>
          ) : <CategoryMenu key={group.id} group={group} />;
        })}
        <Button asChild size="sm" variant="ghost" className="ml-auto text-muted-foreground">
          <Link href={marketplaceLinks.quotations.href}>{marketplaceLinks.quotations.label}</Link>
        </Button>
        <Button asChild size="sm" variant="ghost" data-slot="home-supplier-link" className="hidden text-muted-foreground">
          <Link href={marketplaceLinks.partners.href}>{marketplaceLinks.partners.label}</Link>
        </Button>
      </Container>
    </nav>
  );
}

const mobileEntries = [
  marketplaceLinks.signIn, marketplaceLinks.register, marketplaceLinks.wishlist, marketplaceLinks.bookings,
  marketplaceLinks.quotations, marketplaceLinks.partners,
  marketplaceHelp, { href: marketplaceDestinationsHref, label: "Destinations" },
];

export function MobileNavigation() {
  const [open, setOpen] = useResponsiveMenu();
  const close = () => setOpen(false);

  return (
    <div className="lg:hidden">
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <Button type="button" variant="ghost" size="icon-sm" className="size-touch" aria-label="Open marketplace navigation">
            <Menu aria-hidden />
          </Button>
        </SheetTrigger>
        <SheetContent aria-label="Marketplace navigation" className="overflow-hidden lg:hidden">
          <SheetHeader className="shrink-0">
            <SheetTitle>Marketplace navigation</SheetTitle>
            <SheetDescription>Browse categories or open your traveller tools.</SheetDescription>
          </SheetHeader>
          <nav aria-label="Mobile marketplace" className="min-h-0 space-y-5 overflow-y-auto overscroll-contain px-5 pb-5 sm:px-6">
            <ul className="grid grid-cols-2 gap-2">
              {mobileEntries.map(({ href, label }) => (
                <li key={href}>
                  <Link href={href} onNavigate={close}
                    className="control-transition focus-ring flex min-h-touch items-center rounded-lg border px-3 py-2 text-label font-semibold hover:bg-accent">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
            <div className="flex items-center gap-3 border-y py-2">
              <PreferenceMenu kind="currency" />
              <PreferenceMenu kind="language" />
            </div>
            <CategoryLinks onNavigate={close} className="columns-2 gap-3 [&>div]:mb-3 [&>div]:break-inside-avoid" />
          </nav>
        </SheetContent>
      </Sheet>
    </div>
  );
}
