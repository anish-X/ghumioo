"use client";

import Link from "next/link";
import { useEffect, useId, useRef, type PointerEvent, type ReactElement } from "react";
import { usePathname } from "next/navigation";
import { ChevronDown, LayoutGrid, Menu } from "lucide-react";
import { useSignedIn, useSignOut } from "@/components/accounts/session-controls";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { categoryGroups, type CategoryGroup } from "@/config/categories";
import { marketplaceDestinations, marketplaceHelp, marketplaceLinks } from "@/config/marketplace-navigation";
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

function CategoryMenu({ group, active }: { group: CategoryGroup; active: boolean }) {
  const [open, setOpen] = useResponsiveMenu();
  const { label } = group;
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
    if (event.pointerType !== "mouse") return;
    clearTimeout(hoverTimer.current);
    if (open) return;
    hoverTimer.current = setTimeout(() => {
      hoverOpened.current = true;
      setOpen(true);
    }, 140);
  }

  function onPointerLeave(event: PointerEvent) {
    if (event.pointerType !== "mouse") return;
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
        <Button type="button" variant="ghost" size="sm" className={cn("marketplace-nav-item", active && "bg-accent")}
          onPointerEnter={onPointerEnter} onPointerLeave={onPointerLeave}
          onClick={(event) => {
            if (!open || !hoverOpened.current) return;
            event.preventDefault();
            hoverOpened.current = false;
            clearTimeout(hoverTimer.current);
            content.current?.querySelector("a")?.focus();
          }}>
          {label}<ChevronDown aria-hidden />
        </Button>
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
        className="max-h-[min(75dvh,var(--radix-popover-content-available-height))] w-64 overflow-auto overscroll-contain p-2">
        <CategoryLinks groups={[group]} onNavigate={() => onOpenChange(false)} className="grid" />
      </PopoverContent>
    </Popover>
  );
}

export function CategoryDirectory({ trigger }: { trigger?: ReactElement }) {
  const [open, setOpen] = useResponsiveMenu();
  const directoryId = useId();
  const pathname = usePathname();

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        {trigger ?? <Button type="button" variant="secondary" size="sm" className="marketplace-nav-item">
          <LayoutGrid aria-hidden />All categories
        </Button>}
      </SheetTrigger>
      <SheetContent data-slot="marketplace-category-directory" className="gap-0 overflow-hidden bg-muted data-[side=right]:w-[min(100%,39rem)]">
        <SheetHeader className="shrink-0 border-b bg-background px-4 py-4 sm:px-5">
          <SheetTitle>All categories</SheetTitle>
          <SheetDescription className="sr-only">Browse Ghumioo’s travel categories.</SheetDescription>
        </SheetHeader>
        <nav aria-label="All travel categories" className="min-h-0 space-y-2 overflow-y-auto overscroll-contain p-3 sm:p-4">
          {categoryGroups.map(({ id, label, categories }) => (
            <section key={id} aria-labelledby={`${directoryId}-${id}`} className="rounded-lg bg-background p-3">
              <h3 id={`${directoryId}-${id}`} className="mb-2 text-label font-semibold">{label}</h3>
              <ul className="grid grid-cols-3 gap-1 sm:grid-cols-5">
                {categories.map((category) => (
                  <li key={category.id}>
                    <Link href={category.route} onNavigate={() => setOpen(false)} aria-current={pathname === category.route ? "page" : undefined}
                      className="focus-ring flex h-full min-h-16 flex-col items-center justify-start gap-1 rounded-md px-1 py-2 text-center text-meta leading-4 font-medium aria-[current=page]:bg-accent hover:bg-accent">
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
    <nav aria-label="Marketplace categories" data-slot="marketplace-category-navigation" className="hidden border-t lg:block">
      <Container data-slot="marketplace-category-row" className="flex min-h-(--marketplace-category-height) items-center gap-0.5 py-1 min-[90rem]:gap-1">
        <CategoryDirectory />
        <Button asChild size="sm" variant="ghost" className="marketplace-nav-item">
          <Link href={marketplaceDestinations.href}>{marketplaceDestinations.label}</Link>
        </Button>
        {categoryGroups.map((group) => {
          const only = group.categories.length === 1 ? group.categories[0] : undefined;
          return only ? (
            <Button key={group.id} asChild size="sm" variant="ghost" className="marketplace-nav-item">
              <Link href={only.route} aria-current={pathname === only.route ? "page" : undefined}
                className="aria-[current=page]:bg-accent">{group.label}</Link>
            </Button>
          ) : <CategoryMenu key={group.id} group={group}
            active={group.categories.some(({ route }) => pathname === route || pathname.startsWith(`${route}/`))} />;
        })}
        <Button asChild size="sm" variant="ghost" className="marketplace-nav-item ml-auto text-muted-foreground">
          <Link href={marketplaceLinks.quotations.href}>{marketplaceLinks.quotations.label}</Link>
        </Button>
        <Button asChild size="sm" variant="ghost" className="marketplace-nav-item text-muted-foreground">
          <Link href={marketplaceLinks.partners.href}>{marketplaceLinks.partners.label}</Link>
        </Button>
      </Container>
    </nav>
  );
}

const mobileEntries = [
  marketplaceLinks.wishlist, marketplaceLinks.bookings,
  marketplaceLinks.quotations, marketplaceLinks.partners, marketplaceHelp,
];

export function MobileNavigation() {
  const [open, setOpen] = useResponsiveMenu();
  const pathname = usePathname();
  const signedIn = useSignedIn();
  const { pending, error, signOut } = useSignOut();
  const accountEntries = signedIn ? [marketplaceLinks.profile] : [marketplaceLinks.signIn, marketplaceLinks.register];
  const entries = [marketplaceDestinations, ...accountEntries, ...mobileEntries];
  const close = () => setOpen(false);

  return (
    <div data-slot="marketplace-menu-trigger" className="lg:hidden">
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <Button type="button" variant="ghost" size="icon-sm" className="size-touch" aria-label="Open marketplace navigation">
            <Menu aria-hidden />
          </Button>
        </SheetTrigger>
        <SheetContent aria-label="Marketplace navigation" data-slot="marketplace-menu-content" className="overflow-hidden lg:hidden">
          <SheetHeader className="shrink-0">
            <SheetTitle>Marketplace navigation</SheetTitle>
            <SheetDescription>Browse categories or open your traveller tools.</SheetDescription>
          </SheetHeader>
          <nav aria-label="Marketplace destinations and tools" className="min-h-0 space-y-5 overflow-y-auto overscroll-contain px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-6">
            <ul className="grid grid-cols-2 gap-2">
              {entries.map(({ href, label }) => (
                <li key={href}>
                  <Link href={href} onNavigate={close} aria-current={pathname === href ? "page" : undefined}
                    className="control-transition focus-ring flex min-h-touch min-w-0 items-center rounded-lg border px-3 py-2 text-label font-semibold hover:bg-accent aria-[current=page]:border-link aria-[current=page]:bg-accent">
                    <span className="wrap-anywhere">
                    {label}
                    </span>
                  </Link>
                </li>
              ))}
              {signedIn && <li><Button type="button" variant="outline" className="min-h-touch w-full" disabled={pending} onClick={signOut}>
                {pending ? "Signing out…" : "Sign out"}
              </Button></li>}
            </ul>
            {error && <p role="alert" className="text-label text-destructive">{error}</p>}
            <div className="flex flex-wrap items-center gap-3 border-y py-2 [&>button]:min-h-touch">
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
